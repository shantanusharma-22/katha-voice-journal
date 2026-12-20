import { extractPeaksFromBlob } from './audioRecorder';

function encodeWavMono16(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 32768 : clamped * 32767, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function resampleToMono(buffer: AudioBuffer, targetRate: number): Float32Array {
  const length = buffer.length;
  const channels = buffer.numberOfChannels;
  const mono = new Float32Array(length);
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / channels;
    }
  }
  if (buffer.sampleRate === targetRate) return mono;

  const ratio = buffer.sampleRate / targetRate;
  const outLength = Math.max(1, Math.round(length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(length - 1, i0 + 1);
    const frac = srcIdx - i0;
    out[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return out;
}

/**
 * Merges an existing audio Blob and a newly recorded Blob into one seamless
 * 16kHz mono WAV with a gentle 0.4s breath pause between segments.
 */
export async function appendAudioBlobs(
  existingBlob: Blob,
  nextBlob: Blob,
  fallbackPeaks: number[],
  existingDuration: number,
  nextDuration: number,
): Promise<{ blob: Blob; mimeType: string; duration: number; peaks: number[]; merged: boolean }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    return {
      blob: nextBlob,
      mimeType: nextBlob.type || 'audio/webm',
      duration: existingDuration + nextDuration,
      peaks: fallbackPeaks,
      merged: false,
    };
  }

  const targetRate = 16000;
  const ctx = new AudioCtx();
  try {
    const [bufA, bufB] = await Promise.all([
      existingBlob.arrayBuffer().then((ab) => ctx.decodeAudioData(ab.slice(0))),
      nextBlob.arrayBuffer().then((ab) => ctx.decodeAudioData(ab.slice(0))),
    ]);

    const partA = resampleToMono(bufA, targetRate);
    const partB = resampleToMono(bufB, targetRate);
    const gapSamples = Math.round(targetRate * 0.4);
    const combined = new Float32Array(partA.length + gapSamples + partB.length);
    combined.set(partA, 0);
    combined.set(partB, partA.length + gapSamples);

    const wavBlob = encodeWavMono16(combined, targetRate);
    const duration = Math.max(1, combined.length / targetRate);
    const peaks = await extractPeaksFromBlob(wavBlob, 72);

    return {
      blob: wavBlob,
      mimeType: 'audio/wav',
      duration,
      peaks,
      merged: true,
    };
  } catch {
    // Never silently delete the earlier segment if audio merging fails
    return {
      blob: existingBlob,
      mimeType: existingBlob.type || 'audio/webm',
      duration: existingDuration,
      peaks: fallbackPeaks,
      merged: false,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}
