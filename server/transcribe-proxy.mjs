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

function activeProvider() {
  if (process.env.LOCAL_WHISPER_URL) return 'local-whisper';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'none';
}

function setCors(req, res) {
  const origin = req.headers.origin || '';
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

async function transcribeViaProvider(audioBase64, mimeType) {
  const provider = activeProvider();
  const cleanMime = String(mimeType || 'audio/webm').split(';')[0];
  const ext = cleanMime.includes('wav') ? 'wav' : cleanMime.includes('mp4') ? 'm4a' : 'webm';
  const prompt =
    'Transcribe this voice journal recording verbatim. The speaker mixes English and Hindi (Hinglish). Keep every word in its original language without translating (English in Latin script, Hindi in Devanagari or natural Hinglish). Return only the transcript text.';

  if (provider === 'local-whisper') {
    const baseUrl = process.env.LOCAL_WHISPER_URL.replace(/\/$/, '');
    const buffer = Buffer.from(audioBase64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: cleanMime }), `note.${ext}`);
    form.append('model', process.env.LOCAL_WHISPER_MODEL || 'whisper-large-v3-turbo');
    form.append('prompt', 'Speaker mixes English and Hindi (Hinglish). Keep both languages verbatim.');
    const res = await fetch(`${baseUrl}/v1/audio/transcriptions`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) throw new Error(`Local Whisper returned ${res.status}`);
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
    });
    if (!res.ok) throw new Error(`Gemini returned ${res.status}`);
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
    });
    if (!res.ok) throw new Error(`OpenAI Whisper returned ${res.status}`);
    const data = await res.json();
    return { text: String(data.text || '').trim(), provider };
  }

  throw new Error(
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
    });
    if (!res.ok) throw new Error(`Gemini returned ${res.status}`);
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
    });
    if (!res.ok) throw new Error(`OpenAI returned ${res.status}`);
    const data = await res.json();
    return { text: data?.choices?.[0]?.message?.content || '', provider: 'openai' };
  }
  throw new Error('Recap generation requires GEMINI_API_KEY or OPENAI_API_KEY in .env');
}

const server = http.createServer(async (req, res) => {
  setCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (req.method === 'GET' && req.url === '/health') {
      sendJson(res, 200, { ok: true, provider: activeProvider() });
      return;
    }
    if (req.method === 'POST' && req.url === '/transcribe') {
      const body = await readJsonBody(req);
      if (!body.audioBase64) {
        sendJson(res, 400, { error: 'Missing audioBase64' });
        return;
      }
      const result = await transcribeViaProvider(body.audioBase64, body.mimeType);
      sendJson(res, 200, result);
      return;
    }
    if (req.method === 'POST' && req.url === '/recap') {
      const body = await readJsonBody(req);
      if (!body.prompt) {
        sendJson(res, 400, { error: 'Missing prompt' });
        return;
      }
      const result = await recapViaProvider(String(body.prompt));
      sendJson(res, 200, result);
      return;
    }
    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : 'Server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Vesper transcription proxy listening on http://${HOST}:${PORT}`);
  console.log(`Configured provider: ${activeProvider()}`);
});
