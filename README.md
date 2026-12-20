# Katha (कथा)

A local-first, voice-only daily journaling app for **Web & Android** (plus an editorial product landing page), built with React, TypeScript, Vite, Tailwind CSS, and Capacitor. Speak your day in English, Hindi (Devanagari), or Hinglish — turn one quiet voice note into a private, searchable, auto-categorized life archive with calendar browsing, encrypted backups, and playable audio highlight reels.

## Download (`v2.1.0`)

- **Android APK (Android 8.0+ / API 26+):** [katha-voice-journal-v2.1.0.apk](https://github.com/shantanusharma-22/katha-voice-journal/releases/download/v2.1.0/katha-voice-journal-v2.1.0.apk)
- **Production Web Bundle (`.zip`):** [katha-voice-journal-v2.1.0-web.zip](https://github.com/shantanusharma-22/katha-voice-journal/releases/download/v2.1.0/katha-voice-journal-v2.1.0-web.zip)
- **All Releases:** https://github.com/shantanusharma-22/katha-voice-journal/releases

> **Installing the Android APK:** Download `katha-voice-journal-v2.1.0.apk` on your phone, tap it, and enable **Install unknown apps** when prompted. The APK is signed with a debug keystore for easy sideloading; use a private release keystore via GitHub Secrets before publishing to Google Play.

## Quick start (Web)

Double-click `start-vesper.cmd` on Windows, or run in a terminal:

```bash
npm install
npm run dev
```

- **Journal app:** `http://localhost:5173/` (opens directly to **Today**)
- **Editorial landing page:** `http://localhost:5173/#landing` (also linked from the **Katha कथा** brand mark and **Overview** in the sidebar)

Use **Google Chrome** or **Microsoft Edge** for live Web Speech API transcription and `MediaRecorder` playback.

## Build, check & Android sync

```bash
npm run typecheck      # TypeScript check
npm run check:proxy    # Syntax check for local transcription proxy
npm run build          # Production build into dist/
npm run preview        # Serve dist/ locally (required to test sw.js)
npm run android:sync   # Build dist/ and sync into the Capacitor android/ project
```

Every Git tag matching `v*` triggers `.github/workflows/android-apk.yml` (Node 24 + JDK 21 + Android SDK) to build and attach both `katha-voice-journal-<tag>.apk` and `katha-voice-journal-<tag>-web.zip` to the GitHub Release automatically.

## Deploy to Vercel

Katha ships a `vercel.json` (Vite framework, `dist/` output, SPA rewrites) plus security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, strict `Referrer-Policy`, `Permissions-Policy` limited to `microphone=(self)`), and `Cache-Control` rules that never cache `/sw.js` and pin `/assets/*` for a year. Connect the repo in Vercel — every push deploys the web build. Note: the local transcription proxy (`npm run server`) is a Node process outside the browser and is not part of the static deploy; the app works fully without it.

## Optional local mixed-language transcription proxy

Chrome's built-in Web Speech engine expects one locale per session (`en-IN` for English/Hinglish Latin text or `hi-IN` for Devanagari Hindi). For seamless mid-sentence English + Hindi/Hinglish code-switching (and to keep API keys out of the browser):

1. Copy `.env.example` to `.env` and configure one provider:
   - `LOCAL_WHISPER_URL` — fully offline Faster-Whisper / `whisper.cpp` server
   - `GEMINI_API_KEY` — Google Gemini audio transcription + recaps
   - `OPENAI_API_KEY` — OpenAI Whisper + recaps
2. Start the proxy (`127.0.0.1:8787`):
   ```bash
   npm run server
   ```
3. In **Settings → Optional AI recap provider**, select **Local proxy** and click **Test proxy**.

## Key features

- **Voice-first daily capture:** Prominent circular record/stop button (`R`), live `AnalyserNode` waveform meter, pause/resume/discard, rotating English/Hinglish evening prompts, and **Add to note** seamless WAV segment merging (preserves earlier audio safely if decoding fails).
- **English, Hindi & Hinglish:** One-tap `en-IN` / `hi-IN` switch (works mid-recording), Unicode-safe Devanagari matching, `।` sentence splitting, Hindi/Hinglish stopwords, and bilingual search aliases.
- **Auto-categorization:** Sorts entries and individual sentences across 8 life areas (`Work & career`, `People & relationships`, `Health & movement`, `Home & errands`, `Mind & reflection`, `Learning & craft`, `Plans & finances`, `Rest & leisure`) and tags each moment as **Happened**, **Plan**, or **Reflection**.
- **Calendar, Search & Ask my journal:** `Mon–Sun` month grid with inline durations and `Category | Mood` dot coloring, 14-day cadence strip, **Worth revisiting** memory resurfacing, `Ctrl+K` hands-free voice search, and **Ask** Q&A (available in both `Ctrl+K` and Recaps) with clickable date citations.
- **Recaps & highlight reels:** Monthly and year-end summaries with interactive Mood arc chart, recurring themes, **People mentioned**, **Plans & intentions**, offline read-aloud (`Listen`), Markdown export, and stitched downloadable WAV highlight reels.
- **Android & PWA support:** Capacitor 8 Android app (`app.katha.journal`) with microphone/notification permissions, dark charcoal-ink launch theme, vector launcher icon, standalone web manifest, offline shell service worker (`katha-shell-v2`), and configurable evening reminder notifications.
- **Audio cleanup pipeline:** 85 Hz high-pass filter, adaptive silence trimming (compresses pauses over `0.65s` down to `0.26s` breath gaps), and peak loudness normalization (auto-clean toggle in Settings plus one-click **Clean audio** on saved notes).
- **Editorial landing page (`#landing`):** Warm charcoal-ink Katha design system (**Newsreader**, **Plus Jakarta Sans**, **Noto Sans Devanagari**, **JetBrains Mono**), studio mic hero image, interactive Hinglish/हिन्दी preview card, privacy custody overview, and Local Core vs Pro preview modal.

## Automatic Google Drive backup (`appDataFolder`)

Katha can automatically back up audio and transcripts to your own Google Drive hidden `appDataFolder` (`drive.appdata` scope only — Katha cannot read your other Drive files), with optional client-side **AES-256-GCM** encryption enabled by default. OAuth tokens and encryption passphrases stay in memory only and are never saved to `localStorage`.

1. Open Google Cloud Console → enable **Google Drive API**.
2. Create an **OAuth Client ID (Web application)**, leave **Use this client for an AI-powered agent** unchecked, and add your app origin(s) under **Authorized JavaScript origins**. For Vercel, register the **stable project alias** `https://katha-voice-journal.vercel.app` (it never changes; the per-deploy hashed URLs like `katha-voice-journal-<hash>-…` do, and a registered hash stops matching after the next deploy — that mismatch is exactly the `Error 400: origin_mismatch`). Add `http://localhost:5173` for local dev. The in-app Settings screen shows the exact live origin to copy.
3. Under **Google Auth Platform → Audience → Test users**, add your Google email (required while publishing status is **Testing** to avoid `Error 403: access_denied`).
4. In **Settings → Google Drive automatic backup**, paste the Client ID, enter an 8+ character encryption passphrase (if keeping encryption on), click **Connect Google Drive**, and turn on the auto-backup switch.

Changes auto-backup after a 4-second debounce while the session is active, and clearing entries down to zero will not overwrite your cloud backup. Google Identity Services is preloaded at startup and the OAuth popup opens synchronously with the **Connect Google Drive** click (keeping it inside the browser's user-activation window so popup blockers don't drop it). Popups work on **Web / PWA**; native sign-in inside the Android APK requires a separate Android OAuth Client ID and native plugin later.

## Security & data custody

- **Local-first storage:** Recordings and metadata persist in browser/WebView IndexedDB (`vesper-voice-journal` DB name kept for seamless compatibility with earlier saves). Android sets `allowBackup="false"` and `usesCleartextTraffic="false"`.
- **Hard privacy lock:** Optional 4–6 digit PIN (salted **PBKDF2-SHA256**, 150,000 iterations, constant-time compare, exponential cooldown after 5 wrong tries) plus WebAuthn platform biometrics and 5-minute background auto-lock. While locked, all journal DOM, audio, modals, shortcuts, and reminders are unmounted.
- **Encrypted & open backups:** Full `.zip` audio export/import (bounds-checked, traversal-safe, zip-bomb capped, **CRC-32 verified**), **AES-256-GCM** encrypted `.vesper.enc` vault (`PBKDF2-SHA256` with enforced `100k–2M` iteration bounds, 8+ char passphrase) with optional `https://` WebDAV sync, and validated JSON/Markdown import/export.
- **Hardened local proxy:** Validates loopback `Host` header (DNS-rebinding defense), enforces loopback `Origin` and `Content-Type: application/json` on `POST` (CSRF defense), sets `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`, caps request/prompt sizes, allowlists audio MIME types, and enforces 60s upstream timeouts.

> Keeping direct Gemini/OpenAI keys in browser `localStorage` exposes them to scripts on the same origin; use `npm run server` with `.env` to keep keys out of the browser.

## Keyboard shortcuts

`1` Today · `2` Calendar · `3` Recaps · `Ctrl+K` Search / Ask · `R` Record / Stop on Today
