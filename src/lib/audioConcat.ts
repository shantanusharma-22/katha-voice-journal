import { encodeWavMono16, extractPeaksFromBlob, getAudioContext, resampleToMono } from './audioRecorder';

/** Merges two audio blobs into one 16 kHz mono WAV with a 0.4s breath gap; preserves existingBlob on failure. */
export async function appendAudioBlobs(
  existingBlob: Blob,
  nextBlob: Blob,
  fallbackPeaks: number[],
  existingDuration: number,
  nextDuration: number,
): Promise<{ blob: Blob; mimeType: string; duration: number; peaks: number[]; merged: boolean }> {
  const ctx = getAudioContext();
  if (!ctx) return { blob: nextBlob, mimeType: nextBlob.type || 'audio/webm', duration: existingDuration + nextDuration, peaks: fallbackPeaks, merged: false };
  try {
    const rate = 16000;
    const [a, b] = await Promise.all([existingBlob, nextBlob].map((bl) => bl.arrayBuffer().then((ab) => ctx.decodeAudioData(ab.slice(0)))));
    const partA = resampleToMono(a, rate);
    const partB = resampleToMono(b, rate);
    const combined = new Float32Array(partA.length + Math.round(rate * 0.4) + partB.length);
    combined.set(partA, 0);
    combined.set(partB, partA.length + Math.round(rate * 0.4));
    const blob = encodeWavMono16(combined, rate);
    return { blob, mimeType: 'audio/wav', duration: Math.max(1, combined.length / rate), peaks: await extractPeaksFromBlob(blob, 72), merged: true };
  } catch {
    return { blob: existingBlob, mimeType: existingBlob.type || 'audio/webm', duration: existingDuration, peaks: fallbackPeaks, merged: false };
  } finally {
    await ctx.close().catch(() => { });
  }
}
