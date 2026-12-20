import type { JournalEntry } from '../types';
import { getAudioBlob } from './storage';

// Standard IEEE 802.3 CRC-32 table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipWriteFile {
  name: string;
  data: Uint8Array;
}

/** Creates a standards-compliant PKZIP archive (STORE method, UTF-8 names). */
export function buildZipArchive(files: ZipWriteFile[]): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array<ArrayBuffer>[] = [];
  const centralParts: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const data = file.data;
    const sum = crc32(data);
    const size = data.length;

    // Local file header (30 bytes + name)
    const lfhBuf = new ArrayBuffer(30 + nameBytes.length);
    const lfh = new DataView(lfhBuf);
    lfh.setUint32(0, 0x04034b50, true);
    lfh.setUint16(4, 20, true); // version needed
    lfh.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lfh.setUint16(8, 0, true); // STORE
    lfh.setUint16(10, 0, true);
    lfh.setUint16(12, 0x5641, true);
    lfh.setUint32(14, sum, true);
    lfh.setUint32(18, size, true);
    lfh.setUint32(22, size, true);
    lfh.setUint16(26, nameBytes.length, true);
    lfh.setUint16(28, 0, true);
    new Uint8Array(lfhBuf).set(nameBytes, 30);

    const dataCopy = new Uint8Array(new ArrayBuffer(data.length));
    dataCopy.set(data);
    localParts.push(new Uint8Array(lfhBuf), dataCopy);

    // Central directory header (46 bytes + name)
    const cdhBuf = new ArrayBuffer(46 + nameBytes.length);
    const cdh = new DataView(cdhBuf);
    cdh.setUint32(0, 0x02014b50, true);
    cdh.setUint16(4, 20, true);
    cdh.setUint16(6, 20, true);
    cdh.setUint16(8, 0x0800, true);
    cdh.setUint16(10, 0, true);
    cdh.setUint16(12, 0, true);
    cdh.setUint16(14, 0x5641, true);
    cdh.setUint32(16, sum, true);
    cdh.setUint32(20, size, true);
    cdh.setUint32(24, size, true);
    cdh.setUint16(28, nameBytes.length, true);
    cdh.setUint16(30, 0, true);
    cdh.setUint16(32, 0, true);
    cdh.setUint16(34, 0, true);
    cdh.setUint16(36, 0, true);
    cdh.setUint32(38, 0, true);
    cdh.setUint32(42, offset, true);
    new Uint8Array(cdhBuf).set(nameBytes, 46);
    centralParts.push(new Uint8Array(cdhBuf));

    offset += 30 + nameBytes.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocdBuf = new ArrayBuffer(22);
  const eocd = new DataView(eocdBuf);
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(4, 0, true);
  eocd.setUint16(6, 0, true);
  eocd.setUint16(8, files.length, true);
  eocd.setUint16(10, files.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);
  eocd.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocdBuf)], {
    type: 'application/zip',
  });
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser cannot inflate compressed zip entries');
  }
  const copy = new Uint8Array(new ArrayBuffer(compressed.length));
  copy.set(compressed);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

/** Reads STORE (0) and DEFLATE (8) entries from a standard PKZIP archive. */
export async function readZipArchive(arrayBuffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const dec = new TextDecoder();

  // Locate End of Central Directory (EOCD) signature scanning backwards
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid zip archive');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const out = new Map<string, Uint8Array>();

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);

    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50) continue;
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      out.set(name, rawSlice);
    } else if (method === 8) {
      out.set(name, await inflateRaw(rawSlice));
    }
  }
  return out;
}

function extFromMime(mimeType: string): string {
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  if (mimeType.includes('ogg')) return 'ogg';
  return 'webm';
}

function mimeFromExt(ext: string): string {
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'm4a' || ext === 'mp4') return 'audio/mp4';
  if (ext === 'ogg') return 'audio/ogg';
  return 'audio/webm';
}

export async function exportFullZipBackup(entries: JournalEntry[]): Promise<{
  entryCount: number;
  audioCount: number;
}> {
  const enc = new TextEncoder();
  const files: ZipWriteFile[] = [];
  const audioManifest: Record<string, { file: string; mimeType: string }> = {};
  let audioCount = 0;

  for (const entry of entries) {
    if (!entry.hasAudio) continue;
    const blob = await getAudioBlob(entry.date);
    if (!blob) continue;
    const mime = blob.type || entry.mimeType || 'audio/webm';
    const file = `audio/${entry.date}.${extFromMime(mime)}`;
    files.push({ name: file, data: new Uint8Array(await blob.arrayBuffer()) });
    audioManifest[entry.date] = { file, mimeType: mime };
    audioCount += 1;
  }

  const journalJson = JSON.stringify(
    {
      app: 'Vesper',
      version: 1,
      exportedAt: new Date().toISOString(),
      entries,
      audioFiles: audioManifest,
    },
    null,
    2,
  );
  files.unshift({ name: 'journal.json', data: enc.encode(journalJson) });

  const zipBlob = buildZipArchive(files);
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vesper-backup-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { entryCount: entries.length, audioCount };
}

export async function importFullZipBackup(
  file: Blob,
): Promise<{ entries: JournalEntry[]; audioMap: Map<string, Blob> }> {
  const files = await readZipArchive(await file.arrayBuffer());
  const journalBytes = files.get('journal.json');
  if (!journalBytes) {
    throw new Error('Zip archive is missing journal.json');
  }
  const parsed = JSON.parse(new TextDecoder().decode(journalBytes)) as {
    entries?: JournalEntry[];
    audioFiles?: Record<string, { file: string; mimeType: string }>;
  };
  if (!Array.isArray(parsed.entries)) {
    throw new Error('journal.json does not contain entries');
  }

  const audioMap = new Map<string, Blob>();
  for (const [name, data] of files.entries()) {
    const m = name.match(/^audio\/(\d{4}-\d{2}-\d{2})\.([a-z0-9]+)$/i);
    if (!m) continue;
    const dateKey = m[1];
    const ext = m[2].toLowerCase();
    const mime = parsed.audioFiles?.[dateKey]?.mimeType || mimeFromExt(ext);
    const copy = new Uint8Array(new ArrayBuffer(data.length));
    copy.set(data);
    audioMap.set(dateKey, new Blob([copy], { type: mime }));
  }

  const entries = parsed.entries.map((entry) => ({
    ...entry,
    hasAudio: audioMap.has(entry.date) || Boolean(entry.hasAudio),
  }));
  return { entries, audioMap };
}
