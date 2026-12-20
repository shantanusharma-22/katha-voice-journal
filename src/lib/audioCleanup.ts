import { encodeWavMono16, extractPeaksFromBlob, getAudioContext, resampleToMono } from './audioRecorder';

export interface CleanupStats {
  samples: Float32Array;
  sampleRate: number;
  originalDuration: number;
  cleanedDuration: number;
  trimmedSeconds: number;
  gainApplied: number;
}

/** 85 Hz high-pass filter, adaptive silence trim (>0.65s → 0.26s), and -1.5 dBFS peak normalization (≤4x). */
export function processPcmCleanup(input: Float32Array, sampleRate: number): CleanupStats {
  const originalDuration = input.length / sampleRate;
  if (!input.length) {
    return { samples: input, sampleRate, originalDuration: 0, cleanedDuration: 0, trimmedSeconds: 0, gainApplied: 1 };
  }

  const rc = 1 / (2 * Math.PI * 85);
  const alpha = rc / (rc + 1 / sampleRate);
  const hp = new Float32Array(input.length);
  hp[0] = input[0];
  for (let i = 1; i < input.length; i++) hp[i] = alpha * (hp[i - 1] + input[i] - input[i - 1]);

  const frameSize = Math.max(1, Math.round(sampleRate * 0.02));
  const numFrames = Math.ceil(hp.length / frameSize);
  const rms = new Float32Array(numFrames);
  let maxRms = 0;
  for (let f = 0; f < numFrames; f++) {
    const s = f * frameSize, e = Math.min(hp.length, s + frameSize);
    let sq = 0;
    for (let i = s; i < e; i++) sq += hp[i] * hp[i];
    if ((rms[f] = Math.sqrt(sq / Math.max(1, e - s))) > maxRms) maxRms = rms[f];
  }

  const threshold = Math.max(0.004, Math.min(0.035, maxRms * 0.06));
  const minSilent = Math.round(0.65 / 0.02);
  const keepFrames = Math.round(0.26 / 0.02);
  const ranges: Array<[number, number]> = [];
  for (let f = 0; f < numFrames; ) {
    const silent = rms[f] < threshold;
    let end = f;
    while (end < numFrames && (rms[end] < threshold) === silent) end++;
    const keep = silent && end - f > minSilent
      ? (f === 0 || end === numFrames ? Math.min(end - f, Math.floor(keepFrames / 2)) : keepFrames)
      : end - f;
    if (keep > 0) ranges.push([f * frameSize, Math.min(hp.length, (f + keep) * frameSize)]);
    f = end;
  }

  const trimmed = new Float32Array(Math.max(1, ranges.reduce((sum, [s, e]) => sum + (e - s), 0)));
  const fade = Math.min(Math.round(sampleRate * 0.008), 160);
  let pos = 0;
  ranges.forEach(([s, e], r) => {
    const len = e - s;
    for (let i = 0; i < len; i++) {
      let v = hp[s + i];
      if (r > 0 && i < fade) v *= i / fade;
      if (r < ranges.length - 1 && i >= len - fade) v *= (len - 1 - i) / fade;
      trimmed[pos++] = v;
    }
  });

  let peak = 0;
  for (let i = 0; i < trimmed.length; i++) peak = Math.max(peak, Math.abs(trimmed[i]));
  const gain = peak > 0.01 ? Math.min(4, 0.84 / peak) : 1;
  if (Math.abs(gain - 1) > 0.05) {
    for (let i = 0; i < trimmed.length; i++) trimmed[i] = Math.max(-1, Math.min(1, trimmed[i] * gain));
  }

  const cleanedDuration = trimmed.length / sampleRate;
  return {
    samples: trimmed,
    sampleRate,
    originalDuration,
    cleanedDuration,
    trimmedSeconds: Math.max(0, Number((originalDuration - cleanedDuration).toFixed(1))),
    gainApplied: Number(gain.toFixed(2)),
  };
}

export async function cleanAudioBlob(blob: Blob) {
  const ctx = getAudioContext();
  if (!ctx) throw new Error('Audio cleanup is unavailable in this browser');
  try {
    const decoded = await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
    const rate = Math.min(16000, decoded.sampleRate);
    const stats = processPcmCleanup(resampleToMono(decoded, rate), rate);
    const wav = encodeWavMono16(stats.samples, rate);
    return {
      blob: wav,
      mimeType: 'audio/wav',
      duration: Math.max(1, stats.cleanedDuration),
      peaks: await extractPeaksFromBlob(wav, 72),
      trimmedSeconds: stats.trimmedSeconds,
      gainApplied: stats.gainApplied,
    };
  } finally {
    await ctx.close().catch(() => { });
  }
}
