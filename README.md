# Katha (कथा)

A local-first, voice-only daily journaling app and editorial product web built with React, TypeScript, Vite, and Tailwind CSS. Speak your day in English, Hindi (Devanagari), or Hinglish — turn one quiet voice note into a private, searchable, auto-categorized life archive with calendar browsing, encrypted backups, and playable audio highlight reels.

- **App:** `http://localhost:5173/` (opens directly to **Today**)
- **Product Landing Page:** `http://localhost:5173/#landing` (also linked from the **Katha कथा** brand mark and **Overview** in the sidebar)
- **Repository:** https://github.com/shantanusharma-22/vesper-voice-journal

## Quick start

Double-click `start-vesper.cmd` on Windows, or run in a terminal:

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` in **Google Chrome** or **Microsoft Edge** for live Web Speech API transcription and `MediaRecorder` playback.

## Build, check & preview

```bash
npm run typecheck
npm run build
npm run preview
```

## Optional local mixed-language transcription proxy

Chrome's built-in Web Speech engine expects one locale per session (`en-IN` for English/Hinglish Latin text or `hi-IN` for Devanagari Hindi). For seamless mid-sentence English + Hindi/Hinglish code-switching (and to keep API keys out of the browser):

1. Copy `.env.example` to `.env` and configure one provider:
   - `LOCAL_WHISPER_URL` (fully offline Faster-Whisper / `whisper.cpp` server)
   - `GEMINI_API_KEY` (Google Gemini audio transcription + recaps)
   - `OPENAI_API_KEY` (OpenAI Whisper + recaps)
2. Start the proxy (`127.0.0.1:8787`):
   ```bash
   npm run server
   ```
3. In **Settings → Optional AI recap provider**, select **Local proxy** and click **Test proxy**.

## Key features (`v2.0.0`)

- **Voice-first daily capture:** Prominent circular record/stop button (`R`), live `AnalyserNode` waveform meter, pause/resume/discard, rotating English/Hinglish evening prompts, and **Add to note** seamless WAV segment merging.
- **English, Hindi & Hinglish:** One-tap `en-IN` / `hi-IN` switch (works mid-recording), Unicode-safe Devanagari matching, `।` sentence splitting, Hindi/Hinglish stopwords, and bilingual search aliases.
- **Auto-categorization:** Sorts entries and individual sentences across 8 life areas (`Work & career`, `People & relationships`, `Health & movement`, `Home & errands`, `Mind & reflection`, `Learning & craft`, `Plans & finances`, `Rest & leisure`) and tags each moment as **Happened**, **Plan**, or **Reflection**.
- **Calendar, voice search & Ask my journal:** `Mon–Sun` month grid with inline durations and `Category | Mood` dot coloring, 14-day cadence strip, **Worth revisiting** memory resurfacing, `Ctrl+K` hands-free voice search, and **Ask** Q&A with clickable date citations.
- **Recaps & highlight reels:** Monthly and year-end summaries with interactive Mood arc chart, recurring themes, **People mentioned**, **Plans & intentions**, offline read-aloud (`Listen`), Markdown export, and stitched downloadable audio reels (`vesper-reel-<period>.wav`).
- **Local-first custody & privacy:** IndexedDB storage (database name kept as `vesper-voice-journal` for seamless compatibility with earlier saves), full audio `.zip` export/import, JSON/Markdown export/import, **AES-256-GCM** encrypted vault + optional WebDAV/HTTP push/pull, salted SHA-256 PIN + WebAuthn biometric lock, and 85 Hz high-pass / silence-trimming / loudness normalization audio cleanup.
- **PWA & nightly reminders:** Standalone web manifest, offline shell service worker (`public/sw.js` in production builds), and configurable evening reminder notifications.
- **Editorial landing page (`#landing`):** Warm charcoal-ink Katha design system (**Newsreader**, **Plus Jakarta Sans**, **Noto Sans Devanagari**, **JetBrains Mono**), studio condenser-mic hero photo, interactive Hinglish/हिन्दी preview card, privacy custody overview, and Local Core vs Pro preview modal.

## Keyboard shortcuts

`1` Today · `2` Calendar · `3` Recaps · `Ctrl+K` Search / Ask · `R` Record / Stop on Today
