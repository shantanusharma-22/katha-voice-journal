import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Minimal .env loader (zero external dependencies)
function loadDotEnv() {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY_BYTES = 32 * 1024 * 1024;
const MAX_PROMPT_CHARS = 250_000;
const UPSTREAM_TIMEOUT_MS = 60_000;

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
]);

function activeProvider() {
  if (process.env.LOCAL_WHISPER_URL) return 'local-whisper';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'none';
}

function isAllowedOrigin(origin) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin || '');
}

function isAllowedHostHeader(hostHeader) {
  if (!hostHeader) return false;
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(hostHeader);
}

function validateWhisperUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('LOCAL_WHISPER_URL must use http:// or https://');
  }
  return parsed.toString().replace(/\/$/, '');
}

function sanitizeAudioMime(mimeType) {
  const base = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIMES.has(base) ? base : 'audio/webm';
}

function setSecurityAndCors(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  const origin = req.headers.origin || '';
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, status, data) {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function makeHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let total = 0;
    const chunks = [];
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        fail(makeHttpError(413, 'Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      try {
        settled = true;
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(makeHttpError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', () => fail(makeHttpError(400, 'Request stream error')));
  });
}

async function transcribeViaProvider(audioBase64, mimeType) {
  const provider = activeProvider();
  const cleanMime = sanitizeAudioMime(mimeType);
  const ext = cleanMime.includes('wav') ? 'wav' : cleanMime.includes('mp4') || cleanMime.includes('m4a') ? 'm4a' : cleanMime.includes('ogg') ? 'ogg' : 'webm';
  const prompt =
    'Transcribe this voice journal recording verbatim. The speaker mixes English and Hindi (Hinglish). Keep every word in its original language without translating (English in Latin script, Hindi in Devanagari or natural Hinglish). Return only the transcript text.';

  if (provider === 'local-whisper') {
    const baseUrl = validateWhisperUrl(process.env.LOCAL_WHISPER_URL);
    const buffer = Buffer.from(audioBase64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: cleanMime }), `note.${ext}`);
    form.append('model', process.env.LOCAL_WHISPER_MODEL || 'whisper-large-v3-turbo');
    form.append('prompt', 'Speaker mixes English and Hindi (Hinglish). Keep both languages verbatim.');
    const res = await fetch(`${baseUrl}/v1/audio/transcriptions`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) throw makeHttpError(502, `Local Whisper returned ${res.status}`);
    const data = await res.json();
    return { text: String(data.text || '').trim(), provider };
  }

  if (provider === 'gemini') {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inlineData: { mimeType: cleanMime, data: audioBase64 } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) throw makeHttpError(502, `Gemini returned ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return { text: String(text).trim(), provider };
  }

  if (provider === 'openai') {
    const buffer = Buffer.from(audioBase64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: cleanMime }), `note.${ext}`);
    form.append('model', process.env.OPENAI_WHISPER_MODEL || 'whisper-1');
    form.append(
      'prompt',
      'This recording mixes English and Hindi (Hinglish). Transcribe both languages verbatim without translating.',
    );
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) throw makeHttpError(502, `OpenAI Whisper returned ${res.status}`);
    const data = await res.json();
    return { text: String(data.text || '').trim(), provider };
  }

  throw makeHttpError(
    503,
    'No provider configured in .env. Set LOCAL_WHISPER_URL, GEMINI_API_KEY, or OPENAI_API_KEY.',
  );
}

async function recapViaProvider(prompt) {
  const provider = activeProvider();
  if (provider === 'gemini') {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) throw makeHttpError(502, `Gemini returned ${res.status}`);
    const data = await res.json();
    return { text: data?.candidates?.[0]?.content?.parts?.[0]?.text || '', provider: 'gemini' };
  }
  if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Return valid JSON only.' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) throw makeHttpError(502, `OpenAI returned ${res.status}`);
    const data = await res.json();
    return { text: data?.choices?.[0]?.message?.content || '', provider: 'openai' };
  }
  throw makeHttpError(503, 'Recap generation requires GEMINI_API_KEY or OPENAI_API_KEY in .env');
}

const server = http.createServer(async (req, res) => {
  setSecurityAndCors(req, res);

  // Defend against DNS rebinding attacks targeting localhost services
  if (!isAllowedHostHeader(req.headers.host)) {
    sendJson(res, 403, { error: 'Forbidden host header' });
    return;
  }

  // Block cross-origin requests from non-loopback websites
  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    sendJson(res, 403, { error: 'Forbidden origin' });
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', `http://${req.headers.host}`).pathname;
  } catch {
    sendJson(res, 400, { error: 'Invalid request URL' });
    return;
  }

  try {
    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, { ok: true, provider: activeProvider() });
      return;
    }

    if (req.method === 'POST') {
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        sendJson(res, 415, { error: 'Expected Content-Type: application/json' });
        return;
      }
    }

    if (req.method === 'POST' && pathname === '/transcribe') {
      const body = await readJsonBody(req);
      if (
        !body ||
        typeof body.audioBase64 !== 'string' ||
        body.audioBase64.length === 0 ||
        !/^[A-Za-z0-9+/=\s]+$/.test(body.audioBase64)
      ) {
        sendJson(res, 400, { error: 'Missing or invalid audioBase64' });
        return;
      }
      const cleanBase64 = body.audioBase64.replace(/\s+/g, '');
      const result = await transcribeViaProvider(cleanBase64, body.mimeType);
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && pathname === '/recap') {
      const body = await readJsonBody(req);
      if (!body || typeof body.prompt !== 'string' || !body.prompt.trim()) {
        sendJson(res, 400, { error: 'Missing prompt' });
        return;
      }
      if (body.prompt.length > MAX_PROMPT_CHARS) {
        sendJson(res, 413, { error: 'Prompt exceeds size limit' });
        return;
      }
      const result = await recapViaProvider(body.prompt);
      sendJson(res, 200, result);
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    const status = err && typeof err.status === 'number' ? err.status : 500;
    const message =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Upstream transcription request timed out'
        : err instanceof Error
          ? err.message
          : 'Server error';
    sendJson(res, status, { error: message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Katha transcription proxy listening on http://${HOST}:${PORT}`);
  console.log(`Configured provider: ${activeProvider()}`);
});
