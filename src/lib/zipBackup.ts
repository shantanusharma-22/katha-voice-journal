import type { JournalEntry } from '../types';
import { normalizeImportedEntries } from './export';
import { downloadBlob, extFromMime, mimeFromExt, sanitizeAudioMime } from './security';
import { getAudioBlob } from './storage';

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;
const MAX_ENTRIES = 2_000;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const isSafeZipPath = (name: string) =>
  Boolean(name) && !/^([/\\]|[A-Za-z]:)/.test(name) && !name.includes('\0') && name.split(/[\\/]/).every((s) => s !== '..');

export function buildZipArchive(files: Array<{ name: string; data: Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const local: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const { name, data } of files) {
    const nb = enc.encode(name), sum = crc32(data), size = data.length;
    const lfh = new Uint8Array(new ArrayBuffer(30 + nb.length));
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(12, 0x5641, true); lv.setUint32(14, sum, true); lv.setUint32(18, size, true);
    lv.setUint32(22, size, true); lv.setUint16(26, nb.length, true); lfh.set(nb, 30);

    const copy = new Uint8Array(new ArrayBuffer(size));
    copy.set(data);
    local.push(lfh, copy);

    const cdh = new Uint8Array(new ArrayBuffer(46 + nb.length));
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(14, 0x5641, true); cv.setUint32(16, sum, true);
    cv.setUint32(20, size, true); cv.setUint32(24, size, true); cv.setUint16(28, nb.length, true);
    cv.setUint32(42, offset, true); cdh.set(nb, 46);
    central.push(cdh);
    offset += lfh.length + size;
  }

  const eocd = new Uint8Array(new ArrayBuffer(22));
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, central.reduce((s, p) => s + p.length, 0), true); ev.setUint32(16, offset, true);
  return new Blob([...local, ...central, eocd], { type: 'application/zip' });
}

async function inflateRawWithLimit(compressed: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Browser cannot inflate compressed zip entries');
  const copy = new Uint8Array(new ArrayBuffer(compressed.length));
  copy.set(compressed);
  const reader = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if ((total += value.byteLength) > maxBytes) { await reader.cancel().catch(() => {}); throw new Error('Zip entry exceeds safe uncompressed size limit'); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.byteLength; }
  return out;
}

export async function readZipArchive(arrayBuffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(arrayBuffer);
  const v = new DataView(arrayBuffer);
  const dec = new TextDecoder();
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd === -1) throw new Error('Invalid zip archive');
  const count = v.getUint16(eocd + 10, true);
  if (count > MAX_ENTRIES) throw new Error('Zip archive contains too many entries');

  let cd = v.getUint32(eocd + 16, true), total = 0;
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (cd + 46 > bytes.length) throw new Error('Corrupted zip directory');
    if (v.getUint32(cd, true) !== 0x02014b50) break;
    const method = v.getUint16(cd + 10, true), crc = v.getUint32(cd + 16, true);
    const compSize = v.getUint32(cd + 20, true), uncompSize = v.getUint32(cd + 24, true);
    const nameLen = v.getUint16(cd + 28, true), extraLen = v.getUint16(cd + 30, true);
    const commentLen = v.getUint16(cd + 32, true), localOff = v.getUint32(cd + 42, true);
    if (cd + 46 + nameLen > bytes.length) throw new Error('Corrupted zip filename');
    const name = dec.decode(bytes.subarray(cd + 46, cd + 46 + nameLen));
    cd += 46 + nameLen + extraLen + commentLen;
    if (!isSafeZipPath(name) || name.endsWith('/')) continue;
    if (uncompSize > MAX_FILE_BYTES) throw new Error(`Zip entry ${name} exceeds safe size limit`);
    if (localOff + 30 > bytes.length) throw new Error('Corrupted zip header offset');
    if (v.getUint32(localOff, true) !== 0x04034b50) continue;
    const start = localOff + 30 + v.getUint16(localOff + 26, true) + v.getUint16(localOff + 28, true);
    if (start + compSize > bytes.length) throw new Error(`Zip entry ${name} is truncated`);
    const slice = bytes.subarray(start, start + compSize);
    const data = method === 0 ? slice : method === 8 ? await inflateRawWithLimit(slice, MAX_FILE_BYTES) : null;
    if (!data) continue;
    if (data.byteLength > MAX_FILE_BYTES) throw new Error(`Zip entry ${name} exceeds safe size limit`);
    if ((total += data.byteLength) > MAX_TOTAL_BYTES) throw new Error('Zip archive exceeds total extraction safety limit');
    if (crc32(data) !== crc) throw new Error(`Checksum mismatch for zip entry ${name}`);
    out.set(name, data);
  }
  return out;
}

export async function exportFullZipBackup(entries: JournalEntry[]): Promise<{ entryCount: number; audioCount: number }> {
  const files: Array<{ name: string; data: Uint8Array }> = [];
  const audioFiles: Record<string, { file: string; mimeType: string }> = {};
  for (const e of entries) {
    if (!e.hasAudio) continue;
    const blob = await getAudioBlob(e.date);
    if (!blob) continue;
    const mimeType = sanitizeAudioMime(blob.type || e.mimeType);
    const file = `audio/${e.date}.${extFromMime(mimeType)}`;
    files.push({ name: file, data: new Uint8Array(await blob.arrayBuffer()) });
    audioFiles[e.date] = { file, mimeType };
  }
  const json = JSON.stringify({ app: 'Katha', version: 1, exportedAt: new Date().toISOString(), entries, audioFiles }, null, 2);
  files.unshift({ name: 'journal.json', data: new TextEncoder().encode(json) });
  downloadBlob(buildZipArchive(files), `katha-backup-${new Date().toISOString().slice(0, 10)}.zip`, 1500);
  return { entryCount: entries.length, audioCount: Object.keys(audioFiles).length };
}

export async function importFullZipBackup(file: Blob): Promise<{ entries: JournalEntry[]; audioMap: Map<string, Blob> }> {
  const files = await readZipArchive(await file.arrayBuffer());
  const journalBytes = files.get('journal.json');
  if (!journalBytes) throw new Error('Zip archive is missing journal.json');
  const parsed = JSON.parse(new TextDecoder().decode(journalBytes)) as {
    entries?: unknown[];
    audioFiles?: Record<string, { file: string; mimeType: string }>;
  };
  if (!Array.isArray(parsed.entries)) throw new Error('journal.json does not contain entries');
  const audioMap = new Map<string, Blob>();
  for (const [name, data] of files) {
    const m = name.match(/^audio\/(\d{4}-\d{2}-\d{2})\.([a-z0-9]+)$/i);
    if (!m) continue;
    const copy = new Uint8Array(new ArrayBuffer(data.length));
    copy.set(data);
    audioMap.set(m[1], new Blob([copy], { type: sanitizeAudioMime(parsed.audioFiles?.[m[1]]?.mimeType || mimeFromExt(m[2].toLowerCase())) }));
  }
  const entries = normalizeImportedEntries(parsed.entries, (d) => audioMap.has(d));
  if (!entries.length) throw new Error('No valid entries found in zip archive');
  return { entries, audioMap };
}
