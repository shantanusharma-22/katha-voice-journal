# Vesper

A local-first, voice-only daily journaling app built with React, TypeScript, Vite, and Tailwind CSS. Record one daily voice note (with multi-part **Add to note** merging), transcribe English, Hindi (Devanagari), and Hinglish to searchable text, auto-categorize what happened by life area, browse entries on a calendar, and review monthly and year-end recaps.

## Run locally

Double-click `start-vesper.cmd` on Windows, or run from a terminal:

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` in **Google Chrome** or **Microsoft Edge** for live Web Speech transcription and `MediaRecorder` playback.

## Build & preview

```bash
npm run typecheck
npm run build
npm run preview
```

## Optional local mixed-language transcription proxy

Chrome's built-in Web Speech engine expects one locale at a time (`en-IN` for English/Hinglish or `hi-IN` for Devanagari Hindi). For seamless mid-sentence English + Hindi/Hinglish transcription (and to keep API keys out of the browser):

1. Copy `.env.example` to `.env` and set one of `LOCAL_WHISPER_URL`, `GEMINI_API_KEY`, or `OPENAI_API_KEY`.
2. Start the proxy:
   ```bash
   npm run server
   ```
3. In **Settings → Optional AI recap provider**, select **Local proxy** and click **Test proxy**.

## Features

- **Voice-first daily capture:** Prominent circular record/stop button (`R`), live frequency waveform, pause/resume/discard, rotating English/Hinglish evening prompts, and **Add to note** WAV segment merging.
- **English, Hindi & Hinglish:** One-tap `en-IN` / `hi-IN` toggle (works mid-recording), Unicode-safe Devanagari matching, `।` sentence splitting, Hindi/Hinglish stopwords, and bilingual search aliases.
- **Auto-categorization:** Sorts entries and individual sentences into 8 life categories (`Work & career`, `People & relationships`, `Health & movement`, `Home & errands`, `Mind & reflection`, `Learning & craft`, `Plans & finances`, `Rest & leisure`) and tags each moment as **Happened**, **Plan**, or **Reflection**.
- **Calendar & voice Q&A:** `Mon–Sun` month grid colored by Category or Mood, 14-day cadence strip, **Worth revisiting** memory resurfacing, `Ctrl+K` hands-free voice search, and **Ask my journal** with clickable date citations.
- **Monthly & year-end recaps:** Narrative summaries, interactive Mood arc chart, recurring themes, **People mentioned**, **Plans & intentions**, offline read-aloud (`Listen`), Markdown export, and **audio highlight montage** (`vesper-reel-<period>.wav`).
- **Backups, sync & privacy:** Local IndexedDB storage, full audio `.zip` export/import, JSON/Markdown export/import, **AES-256-GCM** encrypted `.vesper.enc` vault + optional WebDAV/HTTP push/pull, salted SHA-256 PIN + WebAuthn biometric lock, and 85 Hz high-pass / adaptive silence-trimming / loudness normalization audio cleanup.
- **PWA & nightly reminders:** Standalone web manifest, offline shell service worker (`public/sw.js` in production builds), and configurable evening reminders.

## Keyboard shortcuts

`1` Today · `2` Calendar · `3` Recaps · `Ctrl+K` Search / Ask · `R` Record / Stop on Today
