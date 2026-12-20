import type { AppSettings, JournalEntry, RecapScope, RecapSummary } from '../types';
import { formatLongDate } from './dateUtils';
import { MOODS } from './moods';
import { generateLocalRecap } from './recapEngine';
import { bytesToBase64, extFromMime, validateEndpointUrl } from './security';

interface AiRecapPayload { headline: string; narrative: string[]; closingPrompt: string }

const geminiUrl = (model: string, key: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(key.trim())}`;
const proxyBase = (url: string) => validateEndpointUrl(url || 'http://127.0.0.1:8787', 'Proxy URL').replace(/\/$/, '');

async function postJson(url: string, body: unknown, label: string, headers: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string })?.error || `${label} returned ${res.status}`);
  return data;
}

function buildRecapPrompt(entries: JournalEntry[], scope: RecapScope, title: string): string {
  const notes = entries.map((e) => `[${e.date} | ${formatLongDate(e.date)} | Mood: ${MOODS[e.mood].label}]\n${e.transcript}`).join('\n\n');
  return `You are writing a calm, grounded ${scope === 'year' ? 'year-end' : 'monthly'} recap for a private daily voice journal.\nPeriod: ${title} (${entries.length} entries).\nWrite strictly from the transcripts (English, Hindi, or Hinglish) in clear English without inventing events.\nNo hype, exclamation marks, or therapy clichés. Respond with JSON only:\n{"headline":"under 12 words, no period","narrative":["2-3 sentence arc","2-3 sentence moments/themes"],"closingPrompt":"gentle question under 22 words"}\n\nTranscripts:\n${notes}`;
}

function parseAiRecap(text: string): AiRecapPayload | null {
  try {
    const p = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()) as Partial<AiRecapPayload>;
    if (typeof p.headline !== 'string' || !Array.isArray(p.narrative)) return null;
    return {
      headline: p.headline.trim(),
      narrative: p.narrative.map((s) => String(s).trim()).filter(Boolean),
      closingPrompt: typeof p.closingPrompt === 'string' ? p.closingPrompt.trim() : '',
    };
  } catch { return null; }
}

export const isAiProviderReady = (s: AppSettings) =>
  s.aiProvider === 'proxy' ? Boolean(s.proxyUrl?.trim()) : s.aiProvider !== 'none' && Boolean(s.apiKey.trim());

export async function checkProxyHealth(url: string): Promise<{ ok: boolean; provider: string }> {
  const res = await fetch(`${proxyBase(url)}/health`, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`Proxy returned ${res.status}`);
  return res.json();
}

export async function generateRecap(allEntries: JournalEntry[], scope: RecapScope, periodKey: string, settings: AppSettings): Promise<{ recap: RecapSummary; error?: string }> {
  const base = generateLocalRecap(allEntries, scope, periodKey);
  if (!base.entryCount || !isAiProviderReady(settings)) return { recap: base };
  const prompt = buildRecapPrompt(allEntries.filter((e) => e.date.startsWith(`${periodKey}-`)).sort((a, b) => (a.date < b.date ? -1 : 1)), scope, base.title);

  try {
    let rawText = '', source: RecapSummary['source'] = 'gemini';
    if (settings.aiProvider === 'proxy') {
      const d = await postJson(`${proxyBase(settings.proxyUrl)}/recap`, { prompt }, 'Proxy');
      rawText = String(d.text || '');
      source = d.provider === 'openai' ? 'openai' : 'gemini';
    } else if (settings.aiProvider === 'gemini') {
      const d = await postJson(geminiUrl(settings.aiModel.trim(), settings.apiKey), { contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.4, responseMimeType: 'application/json' } }, 'Gemini API');
      rawText = d?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else if (settings.aiProvider === 'openai') {
      const d = await postJson('https://api.openai.com/v1/chat/completions', { model: settings.aiModel.trim() || 'gpt-4o-mini', temperature: 0.4, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: 'Return valid JSON only.' }, { role: 'user', content: prompt }] }, 'OpenAI API', { Authorization: `Bearer ${settings.apiKey.trim()}` });
      rawText = d?.choices?.[0]?.message?.content ?? '';
      source = 'openai';
    }
    const parsed = parseAiRecap(rawText);
    if (!parsed) throw new Error(`${source} returned unexpected output`);
    return { recap: { ...base, source, generatedAt: Date.now(), headline: parsed.headline || base.headline, narrative: parsed.narrative.length ? parsed.narrative : base.narrative, closingPrompt: parsed.closingPrompt || base.closingPrompt } };
  } catch (err) {
    return { recap: base, error: `${err instanceof Error ? err.message : 'Unable to reach AI provider'}. Showing on-device recap instead.` };
  }
}

export async function transcribeAudioWithCloud(blob: Blob, mimeType: string, settings: AppSettings): Promise<string> {
  if (!isAiProviderReady(settings)) throw new Error('Configure the local proxy or add an API key in Settings to transcribe audio');
  if (settings.aiProvider === 'proxy') {
    const audioBase64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
    const d = await postJson(`${proxyBase(settings.proxyUrl)}/transcribe`, { audioBase64, mimeType }, 'Proxy');
    return String(d.text ?? '').trim();
  }
  if (settings.aiProvider === 'openai') {
    const form = new FormData();
    form.append('file', blob, `note.${extFromMime(mimeType)}`);
    form.append('model', 'whisper-1');
    form.append('prompt', 'This recording may mix English and Hindi (Hinglish). Transcribe every spoken word accurately without translating.');
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${settings.apiKey.trim()}` }, body: form, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`Whisper API returned ${res.status}`);
    return String((await res.json()).text ?? '').trim();
  }
  if (settings.aiProvider === 'gemini') {
    const data = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
    const d = await postJson(geminiUrl(settings.aiModel.trim(), settings.apiKey), {
      contents: [{ parts: [{ text: 'Transcribe verbatim preserving English and Hindi/Hinglish without translating. Return only the transcript text.' }, { inlineData: { mimeType: mimeType.split(';')[0] || 'audio/webm', data } }] }],
    }, 'Gemini API');
    return String(d?.candidates?.[0]?.content?.parts?.[0]?.text ?? '').trim();
  }
  throw new Error('Unsupported provider');
}
