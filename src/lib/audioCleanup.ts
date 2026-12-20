import { extractPeaksFromBlob } from './audioRecorder';

export interface CleanupStats {
  samples: Float32Array;
  sampleRate: number;
  originalDuration: number;
  cleanedDuration: number;
  trimmedSeconds: number;
  gainApplied: number;
}

/**
 * Pure PCM cleanup pipeline (testable in Node):
 * 1) 85 Hz 1-pole high-pass filter to remove room hum / fan rumble / mic bumps
 * 2) Adaptive silence trimming (compresses silences > 0.65s down to 0.26s)
 * 3) Gentle peak loudness normalization toward -1.5 dBFS (max 4x gain)
 */
export function processPcmCleanup(
  input: Float32Array,
  sampleRate: number,
): CleanupStats {
  const originalDuration = input.length / sampleRate;
  if (input.length === 0) {
    return {
      samples: input,
      sampleRate,
      originalDuration: 0,
      cleanedDuration: 0,
      trimmedSeconds: 0,
      gainApplied: 1,
    };
  }

  // 1. High-pass filter (~85 Hz)
  const rc = 1 / (2 * Math.PI * 85);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  const hp = new Float32Array(input.length);
  hp[0] = input[0];
  for (let i = 1; i < input.length; i++) {
    hp[i] = alpha * (hp[i - 1] + input[i] - input[i - 1]);
  }

  // 2. Frame-based adaptive silence trimming (20ms frames)
  const frameSize = Math.max(1, Math.round(sampleRate * 0.02));
  const numFrames = Math.ceil(hp.length / frameSize);
  const frameRms = new Float32Array(numFrames);
  let maxRms = 0;
  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(hp.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) sumSq += hp[i] * hp[i];
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    frameRms[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  // Dynamic noise threshold: 6% of peak RMS, clamped between 0.004 and 0.035
  const threshold = Math.max(0.004, Math.min(0.035, maxRms * 0.06));
  const minSilentFrames = Math.round(0.65 / 0.02); // > 0.65s triggers trim
  const keepFrames = Math.round(0.26 / 0.02); // leave natural 0.26s breath pause

  const keepRanges: Array<[number, number]> = [];
  let f = 0;
  while (f < numFrames) {
    if (frameRms[f] < threshold) {
      let end = f;
      while (end < numFrames && frameRms[end] < threshold) end++;
      const span = end - f;
      if (span > minSilentFrames) {
        // Keep brief lead/trail if interior silence, otherwise drop excess
        const isEdge = f === 0 || end === numFrames;
        const keep = isEdge ? Math.min(span, Math.floor(keepFrames / 2)) : keepFrames;
        if (keep > 0) {
          keepRanges.push([f * frameSize, Math.min(hp.length, (f + keep) * frameSize)]);
        }
      } else {
        keepRanges.push([f * frameSize, Math.min(hp.length, end * frameSize)]);
      }
      f = end;
    } else {
      let end = f;
      while (end < numFrames && frameRms[end] >= threshold) end++;
      keepRanges.push([f * frameSize, Math.min(hp.length, end * frameSize)]);
      f = end;
    }
  }

  const totalOut = keepRanges.reduce((sum, [s, e]) => sum + (e - s), 0);
  const trimmed = new Float32Array(Math.max(1, totalOut));
  let writePos = 0;
  const fadeSamples = Math.min(Math.round(sampleRate * 0.008), 160);
  for (let r = 0; r < keepRanges.length; r++) {
    const [start, end] = keepRanges[r];
    const len = end - start;
    for (let i = 0; i < len; i++) {
      let sample = hp[start + i];
      if (r > 0 && i < fadeSamples) sample *= i / fadeSamples;
      if (r < keepRanges.length - 1 && i >= len - fadeSamples) {
        sample *= (len - 1 - i) / fadeSamples;
      }
      trimmed[writePos++] = sample;
    }
  }

  // 3. Peak loudness normalization to -1.5 dBFS (~0.84), capped at 4x gain
  let peak = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const abs = Math.abs(trimmed[i]);
    if (abs > peak) peak = abs;
  }
  const targetPeak = 0.84;
  const gainApplied = peak > 0.01 ? Math.min(4, targetPeak / peak) : 1;
  if (Math.abs(gainApplied - 1) > 0.05) {
    for (let i = 0; i < trimmed.length; i++) {
      trimmed[i] = Math.max(-1, Math.min(1, trimmed[i] * gainApplied));
    }
  }

  const cleanedDuration = trimmed.length / sampleRate;
  return {
    samples: trimmed,
    sampleRate,
    originalDuration,
    cleanedDuration,
    trimmedSeconds: Math.max(0, Number((originalDuration - cleanedDuration).toFixed(1))),
    gainApplied: Number(gainApplied.toFixed(2)),
  };
}

function encodeWavMono16(samples: Float32Array, sampleRate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const c = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, c < 0 ? c * 32768 : c * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/** Cleans an audio Blob in the browser (high-pass + silence trim + normalize). */
export async function cleanAudioBlob(blob: Blob): Promise<{
  blob: Blob;
  mimeType: string;
  duration: number;
  peaks: number[];
  trimmedSeconds: number;
  gainApplied: number;
}> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Audio cleanup is unavailable in this browser');
  }
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
    const mono = new Float32Array(decoded.length);
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < decoded.length; i++) mono[i] += data[i] / decoded.numberOfChannels;
    }

    // Downsample gently to 16 kHz to keep WAV storage compact
    const targetRate = Math.min(16000, decoded.sampleRate);
    let working = mono;
    if (decoded.sampleRate > targetRate) {
      const ratio = decoded.sampleRate / targetRate;
      const out = new Float32Array(Math.max(1, Math.round(mono.length / ratio)));
      for (let i = 0; i < out.length; i++) {
        out[i] = mono[Math.min(mono.length - 1, Math.floor(i * ratio))];
      }
      working = out;
    }

    const stats = processPcmCleanup(working, targetRate);
    const wav = encodeWavMono16(stats.samples, targetRate);
    const peaks = await extractPeaksFromBlob(wav, 72);
    return {
      blob: wav,
      mimeType: 'audio/wav',
      duration: Math.max(1, stats.cleanedDuration),
      peaks,
      trimmedSeconds: stats.trimmedSeconds,
      gainApplied: stats.gainApplied,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}
