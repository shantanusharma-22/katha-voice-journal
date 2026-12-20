export interface AudioRecordingResult {
  blob: Blob;
  mimeType: string;
  duration: number;
  peaks: number[];
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctx ? new Ctx() : null;
}

export function resampleToMono(buffer: AudioBuffer, targetRate: number): Float32Array {
  const { length, numberOfChannels: chs, sampleRate } = buffer;
  const mono = new Float32Array(length);
  for (let ch = 0; ch < chs; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) mono[i] += data[i] / chs;
  }
  if (sampleRate === targetRate) return mono;
  const ratio = sampleRate / targetRate;
  const out = new Float32Array(Math.max(1, Math.round(length / ratio)));
  for (let i = 0; i < out.length; i++) {
    const src = i * ratio;
    const i0 = Math.floor(src);
    const i1 = Math.min(length - 1, i0 + 1);
    out[i] = mono[i0] + (mono[i1] - mono[i0]) * (src - i0);
  }
  return out;
}

export function encodeWavMono16(samples: Float32Array, sampleRate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (off: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const c = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, c < 0 ? c * 32768 : c * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export const isAudioRecordingSupported = () =>
  typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

export function fallbackPeaks(barCount = 72, seed = 7): number[] {
  let s = seed;
  return Array.from({ length: barCount }, (_, i) => {
    s = (s * 16807) % 2147483647;
    const env = Math.sin((i / barCount) * Math.PI) * 0.65 + 0.35;
    return Number(Math.max(0.1, Math.min(0.95, ((s - 1) / 2147483646) * env)).toFixed(3));
  });
}

export async function extractPeaksFromBlob(blob: Blob, barCount = 72): Promise<number[]> {
  const ctx = getAudioContext();
  if (!ctx) return fallbackPeaks(barCount);
  try {
    const ch = (await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0))).getChannelData(0);
    const block = Math.max(1, Math.floor(ch.length / barCount));
    const raw = Array.from({ length: barCount }, (_, i) => {
      const start = i * block;
      const end = Math.min(ch.length, start + block);
      let sq = 0;
      for (let j = start; j < end; j++) sq += ch[j] * ch[j];
      return Math.sqrt(sq / Math.max(1, end - start));
    });
    const max = Math.max(...raw, 0.01);
    return raw.map((v) => Math.max(0.08, Math.min(1, Number((v / max).toFixed(3)))));
  } catch {
    return fallbackPeaks(barCount);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export class VoiceRecorderController {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private mimeType = '';
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private data: Uint8Array<ArrayBuffer> | null = null;
  private startedAt = 0;
  private elapsed = 0;
  private paused = false;
  private levels: number[] = [];
  private timer: number | null = null;

  async start(): Promise<void> {
    this.cleanup();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.stream = stream;
    const ctx = getAudioContext();
    if (ctx) {
      this.audioCtx = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      ctx.createMediaStreamSource(stream).connect(analyser);
      this.analyser = analyser;
      this.data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    this.mimeType = typeof MediaRecorder !== 'undefined' ? (MIME_CANDIDATES.find((c) => MediaRecorder.isTypeSupported(c)) ?? '') : '';
    const recorder = this.mimeType ? new MediaRecorder(stream, { mimeType: this.mimeType }) : new MediaRecorder(stream);
    this.chunks = [];
    this.levels = [];
    recorder.ondataavailable = (ev) => { if (ev.data.size > 0) this.chunks.push(ev.data); };
    this.recorder = recorder;
    this.startedAt = performance.now();
    this.elapsed = 0;
    this.paused = false;
    recorder.start(250);
    this.timer = window.setInterval(() => { if (!this.paused) this.levels.push(this.getLevel()); }, 120);
  }

  pause(): void {
    if (!this.recorder || this.paused || this.recorder.state !== 'recording') return;
    this.elapsed += (performance.now() - this.startedAt) / 1000;
    this.paused = true;
    this.recorder.pause();
  }

  resume(): void {
    if (!this.recorder || !this.paused || this.recorder.state !== 'paused') return;
    this.startedAt = performance.now();
    this.paused = false;
    this.recorder.resume();
  }

  getElapsedSeconds(): number {
    return this.recorder ? this.elapsed + (this.paused ? 0 : (performance.now() - this.startedAt) / 1000) : 0;
  }

  getLevel(): number {
    if (!this.analyser || !this.data || this.paused) return 0;
    this.analyser.getByteTimeDomainData(this.data);
    let sq = 0;
    for (let i = 0; i < this.data.length; i++) { const n = (this.data[i] - 128) / 128; sq += n * n; }
    return Math.min(1, Math.sqrt(sq / this.data.length) * 3.4);
  }

  getBars(barCount = 48): number[] {
    if (!this.analyser || !this.data || this.paused) return new Array(barCount).fill(0.06);
    this.analyser.getByteFrequencyData(this.data);
    const step = Math.max(1, Math.floor((this.data.length * 0.65) / barCount));
    return Array.from({ length: barCount }, (_, i) => {
      let acc = 0;
      for (let j = 0; j < step; j++) acc += this.data![i * step + j] || 0;
      const w = 0.72 + 0.28 * Math.sin((i / Math.max(1, barCount - 1)) * Math.PI);
      return Math.max(0.06, Math.min(1, (acc / step / 255) * 1.45 * w));
    });
  }

  async stop(): Promise<AudioRecordingResult> {
    const rec = this.recorder;
    if (!rec) throw new Error('No active recording');
    const duration = Math.max(1, this.getElapsedSeconds());
    const mime = rec.mimeType || this.mimeType || 'audio/webm';
    const sampled = [...this.levels];
    const blob = await new Promise<Blob>((resolve, reject) => {
      rec.onstop = () => resolve(new Blob(this.chunks, { type: mime }));
      rec.onerror = () => reject(new Error('Recording stopped unexpectedly'));
      rec.state !== 'inactive' ? rec.stop() : resolve(new Blob(this.chunks, { type: mime }));
    });
    this.cleanup();
    let peaks = await extractPeaksFromBlob(blob, 72);
    if (peaks.every((p) => p <= 0.12) && sampled.length >= 6) {
      const maxS = Math.max(...sampled, 0.05);
      peaks = Array.from({ length: 72 }, (_, i) =>
        Math.max(0.08, Math.min(1, Number((sampled[Math.min(sampled.length - 1, Math.floor((i * sampled.length) / 72))] / maxS).toFixed(3)))),
      );
    }
    return { blob, mimeType: blob.type || mime, duration, peaks };
  }

  cancel(): void {
    try { if (this.recorder && this.recorder.state !== 'inactive') { this.recorder.onstop = null; this.recorder.stop(); } } catch { /* ignore */ }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.timer !== null) { window.clearInterval(this.timer); this.timer = null; }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.audioCtx?.close().catch(() => {});
    this.stream = this.audioCtx = this.analyser = this.data = this.recorder = null;
    this.chunks = [];
    this.paused = false;
  }
}
