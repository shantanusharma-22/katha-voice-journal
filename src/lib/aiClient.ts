import type { AppSettings, JournalEntry, RecapScope, RecapSummary } from '../types';
import { formatLongDate } from './dateUtils';
import { MOODS } from './moods';
import { generateLocalRecap } from './recapEngine';
import { validateEndpointUrl } from './security';

interface AiRecapPayload {
  headline: string;
  narrative: string[];
  closingPrompt: string;
  momentReasons?: Record<string, string>;
}

function buildRecapPrompt(entries: JournalEntry[], scope: RecapScope, title: string): string {
  const lines = entries.map((e) => {
    const moodLabel = MOODS[e.mood].label;
    return `[${e.date} | ${formatLongDate(e.date)} | Mood: ${moodLabel}]\n${e.transcript}`;
  });

  return [
    `You are writing a calm, observant, grounded ${scope === 'year' ? 'year-end' : 'monthly'} recap for a private daily voice journal.`,
    `Period: ${title} (${entries.length} entries).`,
    `Write strictly from the transcripts below (which may be in English, Hindi, or mixed Hinglish). Do not invent events, names, or feelings.`,
    `Write the recap in natural, clear English (keep Hindi names or meaningful phrases intact when quoting or referring to them).`,
    `Keep the voice quiet, direct, and human—no hype words, no exclamation marks, no therapy clichés.`,
    `Respond with valid JSON only, matching this shape:`,
    `{`,
    `  "headline": "Short calm summary headline under 12 words, no period",`,
    `  "narrative": ["Paragraph 1 (2-3 sentences covering cadence, moods, arc)", "Paragraph 2 (2-3 sentences covering key moments and recurring themes)"],`,
    `  "closingPrompt": "One gentle reflection question under 22 words"`,
    `}`,
    ``,
    `Transcripts:`,
    lines.join('\n\n'),
  ].join('\n');
}

function parseJsonResponse(text: string): AiRecapPayload | null {
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    const parsed = JSON.parse(cleaned) as Partial<AiRecapPayload>;
    if (typeof parsed.headline === 'string' && Array.isArray(parsed.narrative)) {
      return {
        headline: parsed.headline.trim(),
        narrative: parsed.narrative.map((p) => String(p).trim()).filter(Boolean),
        closingPrompt:
          typeof parsed.closingPrompt === 'string' ? parsed.closingPrompt.trim() : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function isAiProviderReady(settings: AppSettings): boolean {
  if (settings.aiProvider === 'proxy') {
    return Boolean((settings.proxyUrl || '').trim());
  }
  return settings.aiProvider !== 'none' && Boolean(settings.apiKey.trim());
}

export async function checkProxyHealth(
  proxyUrl: string,
): Promise<{ ok: boolean; provider: string }> {
  const safeBase = validateEndpointUrl(proxyUrl || 'http://127.0.0.1:8787', 'Proxy URL').replace(
    /\/$/,
    '',
  );
  const res = await fetch(`${safeBase}/health`, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`Proxy returned ${res.status}`);
  return (await res.json()) as { ok: boolean; provider: string };
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Generates a recap using the configured local proxy or cloud provider.
 * Always falls back transparently to on-device analysis when unconfigured or offline.
 */
export async function generateRecap(
  allEntries: JournalEntry[],
  scope: RecapScope,
  periodKey: string,
  settings: AppSettings,
): Promise<{ recap: RecapSummary; error?: string }> {
  const base = generateLocalRecap(allEntries, scope, periodKey);
  if (base.entryCount === 0 || !isAiProviderReady(settings)) {
    return { recap: base };
  }

  const periodEntries = allEntries
    .filter((e) => e.date.startsWith(`${periodKey}-`))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const prompt = buildRecapPrompt(periodEntries, scope, base.title);

  try {
    if (settings.aiProvider === 'proxy') {
      const proxyBase = validateEndpointUrl(
        settings.proxyUrl || 'http://127.0.0.1:8787',
        'Proxy URL',
      ).replace(/\/$/, '');
      const res = await fetch(`${proxyBase}/recap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
        signal: AbortSignal.timeout(60_000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Proxy returned ${res.status}`);
      const parsed = parseJsonResponse(String(data.text || ''));
      if (!parsed) throw new Error('Proxy returned unexpected output');
      const src = data.provider === 'openai' ? 'openai' : 'gemini';
      return {
        recap: {
          ...base,
          source: src,
          generatedAt: Date.now(),
          headline: parsed.headline || base.headline,
          narrative: parsed.narrative.length ? parsed.narrative : base.narrative,
          closingPrompt: parsed.closingPrompt || base.closingPrompt,
        },
      };
    }

    if (settings.aiProvider === 'gemini') {
      const model = settings.aiModel.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        throw new Error(`Gemini API returned ${res.status}`);
      }
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const parsed = parseJsonResponse(rawText);
      if (!parsed) throw new Error('Gemini returned unexpected output');
      return {
        recap: {
          ...base,
          source: 'gemini',
          generatedAt: Date.now(),
          headline: parsed.headline || base.headline,
          narrative: parsed.narrative.length ? parsed.narrative : base.narrative,
          closingPrompt: parsed.closingPrompt || base.closingPrompt,
        },
      };
    }

    if (settings.aiProvider === 'openai') {
      const model = settings.aiModel.trim() || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Return valid JSON only.' },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        throw new Error(`OpenAI API returned ${res.status}`);
      }
      const data = await res.json();
      const rawText = data?.choices?.[0]?.message?.content ?? '';
      const parsed = parseJsonResponse(rawText);
      if (!parsed) throw new Error('OpenAI returned unexpected output');
      return {
        recap: {
          ...base,
          source: 'openai',
          generatedAt: Date.now(),
          headline: parsed.headline || base.headline,
          narrative: parsed.narrative.length ? parsed.narrative : base.narrative,
          closingPrompt: parsed.closingPrompt || base.closingPrompt,
        },
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach AI provider';
    return { recap: base, error: `${msg}. Showing on-device recap instead.` };
  }

  return { recap: base };
}

/** Optional proxy or cloud transcription for saved audio blobs (Whisper / Gemini). */
export async function transcribeAudioWithCloud(
  blob: Blob,
  mimeType: string,
  settings: AppSettings,
): Promise<string> {
  if (!isAiProviderReady(settings)) {
    throw new Error('Configure the local proxy or add an API key in Settings to transcribe audio');
  }

  if (settings.aiProvider === 'proxy') {
    const proxyBase = validateEndpointUrl(
      settings.proxyUrl || 'http://127.0.0.1:8787',
      'Proxy URL',
    ).replace(/\/$/, '');
    const audioBase64 = await blobToBase64(blob);
    const res = await fetch(`${proxyBase}/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, mimeType }),
      signal: AbortSignal.timeout(60_000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Proxy returned ${res.status}`);
    return String(data.text ?? '').trim();
  }

  if (settings.aiProvider === 'openai') {
    const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('wav') ? 'wav' : 'webm';
    const form = new FormData();
    form.append('file', blob, `note.${ext}`);
    form.append('model', 'whisper-1');
    form.append(
      'prompt',
      'This recording may mix English and Hindi (Hinglish). Transcribe every spoken word accurately without translating.',
    );
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.apiKey.trim()}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Whisper API returned ${res.status}`);
    const data = await res.json();
    return String(data.text ?? '').trim();
  }

  if (settings.aiProvider === 'gemini') {
    const model = settings.aiModel.trim() || 'gemini-2.5-flash';
    const base64 = await blobToBase64(blob);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: 'Transcribe this personal voice journal entry verbatim. The speaker may speak English, Hindi, or code-mix both (Hinglish). Keep every word in the original language (write English words in Latin script and Hindi in Devanagari or natural Hinglish). Do not translate. Return only the transcript text.',
              },
              { inlineData: { mimeType: mimeType.split(';')[0] || 'audio/webm', data: base64 } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Gemini API returned ${res.status}`);
    const data = await res.json();
    return String(data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '').trim();
  }

  throw new Error('Unsupported provider');
}
