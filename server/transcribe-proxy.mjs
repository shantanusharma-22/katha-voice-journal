import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(rootDir, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    const eq = t && !t.startsWith('#') ? t.indexOf('=') : -1;
    if (eq > 0) {
      const k = t.slice(0, eq).trim();
      if (k && !(k in process.env)) process.env[k] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
}

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 32 * 1024 * 1024;
const MAX_PROMPT = 250_000;
const TIMEOUT_MS = 60_000;
const AUDIO_MIMES = new Set(['audio/webm', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/ogg', 'audio/mpeg', 'audio/mp3']);

const activeProvider = () => process.env.LOCAL_WHISPER_URL ? 'local-whisper' : process.env.GEMINI_API_KEY ? 'gemini' : process.env.OPENAI_API_KEY ? 'openai' : 'none';
const isLocalOrigin = (o) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o || '');
const isLocalHost = (h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h || '');
const cleanMime = (m) => { const b = String(m || 'audio/webm').split(';')[0].trim().toLowerCase(); return AUDIO_MIMES.has(b) ? b : 'audio/webm'; };
const httpErr = (status, msg) => Object.assign(new Error(msg), { status });
const geminiUrl = () => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;

function sendJson(res, status, data) {
  if (!res.headersSent) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let done = false, total = 0;
    const chunks = [];
    const fail = (e) => { if (!done) { done = true; reject(e); } };
    req.on('data', (c) => {
      if (done) return;
      if ((total += c.length) > MAX_BODY) { fail(httpErr(413, 'Payload too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(httpErr(400, 'Invalid JSON body')); }
    });
    req.on('error', () => fail(httpErr(400, 'Request stream error')));
  });
}

async function fetchJson(url, init, label) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw httpErr(502, `${label} returned ${res.status}`);
  return res.json();
}

async function transcribe(b64, mimeType) {
  const provider = activeProvider();
  const mime = cleanMime(mimeType);
  const ext = mime.includes('wav') ? 'wav' : /mp4|m4a/.test(mime) ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
  const prompt = 'Transcribe verbatim preserving English and Hindi/Hinglish without translating. Return only the transcript text.';
  if (provider === 'local-whisper' || provider === 'openai') {
    const isLocal = provider === 'local-whisper';
    const base = isLocal ? new URL(process.env.LOCAL_WHISPER_URL) : null;
    if (base && base.protocol !== 'http:' && base.protocol !== 'https:') throw new Error('LOCAL_WHISPER_URL must use http:// or https://');
    const url = isLocal ? `${base.toString().replace(/\/$/, '')}/v1/audio/transcriptions` : 'https://api.openai.com/v1/audio/transcriptions';
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(b64, 'base64')], { type: mime }), `note.${ext}`);
    form.append('model', isLocal ? (process.env.LOCAL_WHISPER_MODEL || 'whisper-large-v3-turbo') : (process.env.OPENAI_WHISPER_MODEL || 'whisper-1'));
    form.append('prompt', 'Speaker mixes English and Hindi (Hinglish). Keep both languages verbatim.');
    const headers = isLocal ? undefined : { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` };
    const data = await fetchJson(url, { method: 'POST', headers, body: form }, isLocal ? 'Local Whisper' : 'OpenAI Whisper');
    return { text: String(data.text || '').trim(), provider };
  }
  if (provider === 'gemini') {
    const data = await fetchJson(geminiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: b64 } }] }] }),
    }, 'Gemini');
    return { text: String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim(), provider };
  }
  throw httpErr(503, 'No provider configured in .env. Set LOCAL_WHISPER_URL, GEMINI_API_KEY, or OPENAI_API_KEY.');
}

async function recap(prompt) {
  const provider = activeProvider();
  if (provider === 'gemini') {
    const d = await fetchJson(geminiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.4, responseMimeType: 'application/json' } }),
    }, 'Gemini');
    return { text: d?.candidates?.[0]?.content?.parts?.[0]?.text || '', provider };
  }
  if (provider === 'openai') {
    const d = await fetchJson('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: 'Return valid JSON only.' }, { role: 'user', content: prompt }],
      }),
    }, 'OpenAI');
    return { text: d?.choices?.[0]?.message?.content || '', provider };
  }
  throw httpErr(503, 'Recap generation requires GEMINI_API_KEY or OPENAI_API_KEY in .env');
}

http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');
  const origin = req.headers.origin;
  if (origin && isLocalOrigin(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (!isLocalHost(req.headers.host)) return sendJson(res, 403, { error: 'Forbidden host header' });
  if (origin && !isLocalOrigin(origin)) return sendJson(res, 403, { error: 'Forbidden origin' });
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  let pathname = '/';
  try { pathname = new URL(req.url || '/', `http://${req.headers.host}`).pathname; } catch { return sendJson(res, 400, { error: 'Invalid request URL' }); }

  try {
    if (req.method === 'GET' && pathname === '/health') return sendJson(res, 200, { ok: true, provider: activeProvider() });
    if (req.method === 'POST' && !String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
      return sendJson(res, 415, { error: 'Expected Content-Type: application/json' });
    }
    if (req.method === 'POST' && pathname === '/transcribe') {
      const body = await readJson(req);
      if (!body || typeof body.audioBase64 !== 'string' || !body.audioBase64 || !/^[A-Za-z0-9+/=\s]+$/.test(body.audioBase64)) {
        return sendJson(res, 400, { error: 'Missing or invalid audioBase64' });
      }
      return sendJson(res, 200, await transcribe(body.audioBase64.replace(/\s+/g, ''), body.mimeType));
    }
    if (req.method === 'POST' && pathname === '/recap') {
      const body = await readJson(req);
      if (!body || typeof body.prompt !== 'string' || !body.prompt.trim()) return sendJson(res, 400, { error: 'Missing prompt' });
      if (body.prompt.length > MAX_PROMPT) return sendJson(res, 413, { error: 'Prompt exceeds size limit' });
      return sendJson(res, 200, await recap(body.prompt));
    }
    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    const status = err && typeof err.status === 'number' ? err.status : 500;
    const msg = err instanceof Error && err.name === 'TimeoutError' ? 'Upstream transcription request timed out' : err instanceof Error ? err.message : 'Server error';
    sendJson(res, status, { error: msg });
  }
}).listen(PORT, HOST, () => console.log(`Katha proxy: http://${HOST}:${PORT} (${activeProvider()})`));
