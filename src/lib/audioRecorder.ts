export interface AudioRecordingResult {
  blob: Blob;
  mimeType: string;
  duration: number;
  peaks: number[];
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return '';
}

export function isAudioRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

/** Downsamples an audio Blob into normalized amplitude peaks for waveform scrubbing. */
export async function extractPeaksFromBlob(blob: Blob, barCount = 72): Promise<number[]> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return fallbackPeaks(barCount);
    const ctx = new AudioCtx();
    try {
      const arrayBuffer = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const channel = decoded.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(channel.length / barCount));
      const raw: number[] = [];
      for (let i = 0; i < barCount; i++) {
        const start = i * blockSize;
        let sumSq = 0;
        const end = Math.min(channel.length, start + blockSize);
        for (let j = start; j < end; j++) {
          const sample = channel[j];
          sumSq += sample * sample;
        }
        raw.push(Math.sqrt(sumSq / Math.max(1, end - start)));
      }
      const maxVal = Math.max(...raw, 0.01);
      return raw.map((v) => Math.max(0.08, Math.min(1, Number((v / maxVal).toFixed(3)))));
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return fallbackPeaks(barCount);
  }
}

export function fallbackPeaks(barCount = 72, seed = 7): number[] {
  const out: number[] = [];
  let s = seed;
  for (let i = 0; i < barCount; i++) {
    s = (s * 16807) % 2147483647;
    const rand = (s - 1) / 2147483646;
    const envelope = Math.sin((i / barCount) * Math.PI) * 0.65 + 0.35;
    out.push(Number(Math.max(0.1, Math.min(0.95, rand * envelope)).toFixed(3)));
  }
  return out;
}

export class VoiceRecorderController {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private mimeType = '';
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private dataArray: Uint8Array<ArrayBuffer> | null = null;
  private startedAt = 0;
  private elapsedBeforePause = 0;
  private paused = false;
  private sampledLevels: number[] = [];
  private levelTimer: number | null = null;

  async start(): Promise<void> {
    this.cleanup();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.stream = stream;

    // Set up Web Audio analyser for live waveform metering
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      this.analyser = analyser;
      this.dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }

    this.mimeType = pickMimeType();
    const recorder = this.mimeType
      ? new MediaRecorder(stream, { mimeType: this.mimeType })
      : new MediaRecorder(stream);

    this.chunks = [];
    this.sampledLevels = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    this.recorder = recorder;
    this.startedAt = performance.now();
    this.elapsedBeforePause = 0;
    this.paused = false;
    recorder.start(250);

    // Sample RMS level regularly so even short clips have accurate peak history
    this.levelTimer = window.setInterval(() => {
      if (!this.paused) {
        this.sampledLevels.push(this.getLevel());
      }
    }, 120);
  }

  pause(): void {
    if (!this.recorder || this.paused || this.recorder.state !== 'recording') return;
    this.elapsedBeforePause += (performance.now() - this.startedAt) / 1000;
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
    if (!this.recorder) return 0;
    if (this.paused) return this.elapsedBeforePause;
    return this.elapsedBeforePause + (performance.now() - this.startedAt) / 1000;
  }

  /** Returns normalized 0..1 microphone loudness. */
  getLevel(): number {
    if (!this.analyser || !this.dataArray || this.paused) return 0;
    this.analyser.getByteTimeDomainData(this.dataArray);
    let sumSq = 0;
    for (let i = 0; i < this.dataArray.length; i++) {
      const normalized = (this.dataArray[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = Math.sqrt(sumSq / this.dataArray.length);
    return Math.min(1, rms * 3.4);
  }

  /** Returns N frequency/envelope bars (0.06..1) for live visualizer rendering. */
  getBars(barCount = 48): number[] {
    if (!this.analyser || !this.dataArray || this.paused) {
      return new Array(barCount).fill(0.06);
    }
    this.analyser.getByteFrequencyData(this.dataArray);
    const out: number[] = [];
    const usable = Math.floor(this.dataArray.length * 0.65);
    const step = Math.max(1, Math.floor(usable / barCount));
    for (let i = 0; i < barCount; i++) {
      let acc = 0;
      const start = i * step;
      for (let j = 0; j < step; j++) {
        acc += this.dataArray[start + j] || 0;
      }
      const avg = acc / step / 255;
      // Slightly shape so voice midrange reads nicely across the whole tape meter
      const weight = 0.72 + 0.28 * Math.sin((i / Math.max(1, barCount - 1)) * Math.PI);
      out.push(Math.max(0.06, Math.min(1, avg * 1.45 * weight)));
    }
    return out;
  }

  async stop(): Promise<AudioRecordingResult> {
    const recorder = this.recorder;
    if (!recorder) {
      throw new Error('No active recording');
    }
    const finalDuration = Math.max(1, this.getElapsedSeconds());
    const finalMime = recorder.mimeType || this.mimeType || 'audio/webm';
    const sampled = [...this.sampledLevels];

    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        try {
          resolve(new Blob(this.chunks, { type: finalMime }));
        } catch (err) {
          reject(err);
        }
      };
      recorder.onerror = () => reject(new Error('Recording stopped unexpectedly'));
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        resolve(new Blob(this.chunks, { type: finalMime }));
      }
    });

    this.cleanup();

    let peaks = await extractPeaksFromBlob(blob, 72);
    if (peaks.every((p) => p <= 0.12) && sampled.length >= 6) {
      const bucket = sampled.length / 72;
      const maxS = Math.max(...sampled, 0.05);
      peaks = Array.from({ length: 72 }, (_, i) => {
        const idx = Math.min(sampled.length - 1, Math.floor(i * bucket));
        return Math.max(0.08, Math.min(1, Number((sampled[idx] / maxS).toFixed(3))));
      });
    }

    return {
      blob,
      mimeType: blob.type || finalMime,
      duration: finalDuration,
      peaks,
    };
  }

  cancel(): void {
    try {
      if (this.recorder && this.recorder.state !== 'inactive') {
        this.recorder.onstop = null;
        this.recorder.stop();
      }
    } catch {
      // ignore
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.levelTimer !== null) {
      window.clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.dataArray = null;
    this.recorder = null;
    this.chunks = [];
    this.paused = false;
  }
}
