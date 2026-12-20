import React, { useEffect, useState } from 'react';
import {
  Check,
  Fingerprint,
  FolderArchive,
  Lock,
  Mic,
  Play,
  AudioWaveform,
  X,
} from 'lucide-react';
import type { JournalEntry } from '../types';
import { formatDurationHuman } from '../lib/dateUtils';

interface LandingViewProps {
  entries: JournalEntry[];
  onLaunchApp: () => void;
  onOpenRecaps: () => void;
}

const PREVIEW_COPY = {
  en: '“Aaj ka din kaafi shaant tha. Wrapped up the prototype review before five, then walked by the lake with Arjun.”',
  hi: '“आज का दिन काफ़ी शांत था। पाँच बजे से पहले प्रोटोटाइप रिव्यू पूरा किया और अर्जुन के साथ झील किनारे टहला।”',
};

export function LandingView({ entries, onLaunchApp, onOpenRecaps }: LandingViewProps) {
  const [previewLang, setPreviewLang] = useState<'en' | 'hi'>('en');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [currency, setCurrency] = useState<'usd' | 'inr'>('usd');
  const [payMethod, setPayMethod] = useState<'card' | 'upi' | 'apple'>('card');
  const [email, setEmail] = useState('');
  const [checkoutDone, setCheckoutDone] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const totalSec = entries.reduce((sum, e) => sum + e.duration, 0);
  const priceLabel = currency === 'usd' ? '$49' : '₹3,999';

  useEffect(() => {
    if (!checkoutOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCheckoutOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checkoutOpen]);

  const openCheckout = () => {
    setCheckoutDone(false);
    setCheckoutOpen(true);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Editorial Masthead */}
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-8">
          <button
            type="button"
            onClick={onLaunchApp}
            className="flex items-center gap-2 cursor-pointer hover:opacity-85 transition-opacity"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" stroke="#8c7e71" strokeWidth="1.5" />
              <circle cx="12" cy="12" r="3" fill="#e09a4e" />
            </svg>
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Katha
            </span>
            <span className="text-[12px] text-[var(--text-secondary)]">कथा</span>
          </button>

          <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-8 text-[13px] text-[var(--text-secondary)]">
            <a href="#how-it-works" className="hover:text-[var(--text-primary)] transition-colors">
              How it works
            </a>
            <a href="#privacy" className="hover:text-[var(--text-primary)] transition-colors">
              Privacy
            </a>
            <a href="#pricing" className="hover:text-[var(--text-primary)] transition-colors">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onLaunchApp}
              className="hidden sm:inline-flex h-9 items-center px-3 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              Open journal
            </button>
            <button
              type="button"
              onClick={onLaunchApp}
              className="inline-flex h-9 items-center justify-center rounded-[8px] bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              Launch Katha
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-[1120px] grid-cols-1 items-center gap-12 px-5 py-14 sm:px-8 md:grid-cols-12 md:py-20">
          <div className="flex flex-col gap-5 md:col-span-7 view-enter">
            <p className="font-mono-num text-[12px] text-[var(--accent)]">
              Local-first voice journal · Web, Desktop &amp; Mobile
            </p>

            <h1 className="font-display text-[38px] sm:text-[52px] font-medium leading-[1.08] tracking-[-0.02em] text-[var(--text-primary)] text-balance">
              Speak your day in two minutes. Keep every word yours.
            </h1>

            <p className="max-w-[56ch] text-[15.5px] sm:text-[16px] leading-[1.65] text-[var(--text-secondary)]">
              Katha turns one quiet evening voice note into a private, searchable life archive. Switch naturally between English, Hindi, and Hinglish — stored on your own device with zero cloud lock-in.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onLaunchApp}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-[var(--record)] px-5 text-[13.5px] font-medium text-[#14100d] hover:bg-[var(--record-hover)] active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
              >
                <Mic className="h-4 w-4" strokeWidth={1.75} />
                <span>Start journaling free</span>
              </button>

              <button
                type="button"
                onClick={onOpenRecaps}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-5 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)] active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
              >
                <Play className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} fill="currentColor" />
                <span>Hear highlight recap</span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-5 border-t border-[var(--border-hairline)] pt-6 sm:grid-cols-3">
              <div>
                <p className="font-mono-num text-[12px] text-[var(--text-primary)]">en-IN / hi-IN</p>
                <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">Switch mid-sentence</p>
              </div>
              <div>
                <p className="font-mono-num text-[12px] text-[var(--text-primary)]">100% IndexedDB</p>
                <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">Offline-first custody</p>
              </div>
              <div>
                <p className="font-mono-num text-[12px] text-[var(--text-primary)]">.vesper.enc</p>
                <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">AES-256-GCM &amp; biometrics</p>
              </div>
            </div>
          </div>

          {/* Right studio preview card */}
          <div className="md:col-span-5 view-enter">
            <div className="overflow-hidden rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-card)]">
              {!heroImgFailed ? (
                <img
                  src="/hero-mic.jpg"
                  alt="Matte-black condenser microphone on dark walnut desk lit by warm amber lamp"
                  onError={() => setHeroImgFailed(true)}
                  className="h-52 w-full border-b border-[var(--border-hairline)] object-cover"
                />
              ) : (
                <div className="flex h-44 w-full items-center justify-center gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-6">
                  {[22, 42, 68, 36, 78, 54, 88, 44, 62, 30, 74, 48, 28, 56, 34].map((h, idx) => (
                    <span
                      key={idx}
                      className="w-1.5 rounded-full katha-wave-bar"
                      style={{
                        height: `${h}%`,
                        backgroundColor: idx % 3 === 0 ? '#e09a4e' : 'rgba(181,168,155,0.28)',
                        animationDelay: `${idx * 90}ms`,
                      }}
                    />
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-4 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rec-live-dot h-2 w-2 rounded-full bg-[var(--record)]" />
                    <span className="font-mono-num text-[12px] text-[var(--text-primary)]">
                      Dec 19 · 02:18
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-0.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewLang('en')}
                      className={`rounded-[4px] px-2 py-1 text-[11.5px] transition-colors cursor-pointer ${
                        previewLang === 'en'
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Hinglish
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewLang('hi')}
                      className={`rounded-[4px] px-2 py-1 text-[11.5px] transition-colors cursor-pointer ${
                        previewLang === 'hi'
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      हिन्दी
                    </button>
                  </div>
                </div>

                <p className="min-h-[66px] text-[14px] leading-[1.6] text-[var(--text-primary)]">
                  {PREVIEW_COPY[previewLang]}
                </p>

                <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border-hairline)] pt-3.5 text-[12px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[var(--mood-grounded)]" />
                    Grounded
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[var(--mood-grateful)]" />
                    People · Arjun
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[var(--mood-energized)]" />
                    Work
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)] py-16 sm:py-20"
        >
          <div className="mx-auto flex max-w-[1120px] flex-col gap-12 px-5 sm:px-8">
            <div className="grid grid-cols-1 items-end gap-6 md:grid-cols-12">
              <div className="md:col-span-8">
                <h2 className="font-display text-[30px] sm:text-[34px] font-medium leading-[1.16] tracking-[-0.015em] text-[var(--text-primary)]">
                  Built so voice notes never become an audio graveyard
                </h2>
                <p className="mt-3 max-w-[60ch] text-[14.5px] leading-[1.65] text-[var(--text-secondary)]">
                  Most voice memo apps leave you with hundreds of unnamed files. Katha turns one daily recording into a calm, structured archive you can read and listen back to.
                </p>
              </div>
              <div className="md:col-span-4 md:text-right">
                <span className="font-mono-num text-[12px] text-[var(--text-secondary)]">
                  No folders · No manual tagging
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-[var(--border-hairline)] pt-8 md:grid-cols-3">
              <div>
                <p className="font-mono-num text-[12px] text-[var(--accent)]">I. Speak naturally</p>
                <h3 className="mt-2 text-[17px] font-semibold text-[var(--text-primary)]">
                  English, Hindi, or Hinglish
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[var(--text-secondary)]">
                  Switch languages mid-sentence anytime. Automatic silence trimming and an 85 Hz high-pass filter clean your audio locally.
                </p>
              </div>
              <div>
                <p className="font-mono-num text-[12px] text-[var(--accent)]">
                  II. Structured automatically
                </p>
                <h3 className="mt-2 text-[17px] font-semibold text-[var(--text-primary)]">
                  8 life areas &amp; 6 moods
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[var(--text-secondary)]">
                  Moments are sorted into Work, People, Health, Home, Mind, Learning, Plans, and Rest — tagged as Happened, Plan, or Reflection.
                </p>
              </div>
              <div>
                <p className="font-mono-num text-[12px] text-[var(--accent)]">III. Hear your month</p>
                <h3 className="mt-2 text-[17px] font-semibold text-[var(--text-primary)]">
                  Audio highlight reels
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[var(--text-secondary)]">
                  Stitch your clearest spoken moments from each month or year into a single downloadable WAV reel alongside your mood arc.
                </p>
              </div>
            </div>

            {/* Interactive reel strip linking straight into Recaps */}
            <button
              type="button"
              onClick={onOpenRecaps}
              className="flex w-full flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5 text-left hover:border-[var(--border-strong)]/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                  <AudioWaveform className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                    December 2026 Audio Reel
                  </p>
                  <p className="text-[12.5px] text-[var(--text-secondary)]">
                    {entries.length} archived notes · {formatDurationHuman(totalSec)} captured locally
                  </p>
                </div>
              </div>
              <span className="font-mono-num text-[12px] text-[var(--text-secondary)]">
                Open Recaps →
              </span>
            </button>
          </div>
        </section>

        {/* Privacy & custody */}
        <section
          id="privacy"
          className="mx-auto grid max-w-[1120px] grid-cols-1 items-start gap-10 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-20"
        >
          <div className="md:col-span-5">
            <h2 className="font-display text-[30px] sm:text-[34px] font-medium leading-[1.16] tracking-[-0.015em] text-[var(--text-primary)]">
              Your voice never leaves your device unless you ask it to
            </h2>
            <p className="mt-3 text-[14.5px] leading-[1.65] text-[var(--text-secondary)]">
              A voice journal holds your most candid thoughts. Katha runs offline in local IndexedDB and gives you cryptographic custody over every recording.
            </p>
          </div>

          <div className="md:col-span-7 divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
            <div className="flex items-start justify-between gap-6 py-5">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  AES-256-GCM encrypted vault
                </h3>
                <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
                  Export passphrase-protected encrypted backups or push/pull directly to your own WebDAV endpoint.
                </p>
              </div>
              <Lock className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
            </div>
            <div className="flex items-start justify-between gap-6 py-5">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Biometric &amp; tab-switch auto-lock
                </h3>
                <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
                  Locks behind a salted SHA-256 PIN or Face ID / Touch ID / Windows Hello whenever you step away.
                </p>
              </div>
              <Fingerprint className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
            </div>
            <div className="flex items-start justify-between gap-6 py-5">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Open .zip &amp; Markdown export
                </h3>
                <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
                  Download every raw recording and plain Markdown transcript anytime — never held hostage.
                </p>
              </div>
              <FolderArchive className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section
          id="pricing"
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)] py-16 sm:py-20"
        >
          <div className="mx-auto flex max-w-[1120px] flex-col gap-8 px-5 sm:px-8">
            <div className="max-w-[58ch]">
              <h2 className="font-display text-[30px] sm:text-[34px] font-medium leading-[1.16] tracking-[-0.015em] text-[var(--text-primary)]">
                Simple pricing, no subscription trap
              </h2>
              <p className="mt-2.5 text-[14.5px] text-[var(--text-secondary)]">
                Use the local-first web journal free forever, or preview the one-time Pro pass for native sync and local Whisper packaging.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <article className="flex flex-col justify-between gap-8 rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-6 sm:p-8">
                <div>
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="font-display text-[24px] font-medium text-[var(--text-primary)]">
                      Local Core
                    </h3>
                    <span className="font-display text-[24px] font-medium tabular-nums text-[var(--text-primary)]">
                      $0
                    </span>
                  </div>
                  <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                    Everything you need to journal privately in this browser, forever free.
                  </p>
                  <ul className="mt-5 space-y-2.5 border-t border-[var(--border-hairline)] pt-5 text-[13.5px] text-[var(--text-secondary)]">
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-[var(--mood-grounded)]" strokeWidth={1.75} />
                      <span>Unlimited daily voice notes &amp; multi-part merging</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-[var(--mood-grounded)]" strokeWidth={1.75} />
                      <span>Live English, Hindi &amp; Hinglish transcription</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-[var(--mood-grounded)]" strokeWidth={1.75} />
                      <span>8 life areas, Calendar, Ask My Journal, and .zip / encrypted backup</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onLaunchApp}
                  className="h-11 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                >
                  Launch Web App Free
                </button>
              </article>

              <article className="flex flex-col justify-between gap-8 rounded-[16px] border border-[var(--accent)] bg-[var(--bg-raised)] p-6 sm:p-8">
                <div>
                  <div className="flex items-baseline justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-[24px] font-medium text-[var(--text-primary)]">
                        Katha Pro
                      </h3>
                      <span className="rounded-[5px] bg-[var(--accent)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-ink)]">
                        One-time pass
                      </span>
                    </div>
                    <span className="font-display text-[24px] font-medium tabular-nums text-[var(--text-primary)]">
                      $49
                    </span>
                  </div>
                  <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                    Pay once for packaged desktop and mobile builds — zero recurring monthly fees.
                  </p>
                  <ul className="mt-5 space-y-2.5 border-t border-[var(--border-hairline)] pt-5 text-[13.5px] text-[var(--text-primary)]/90">
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
                      <span>Packaged iOS, Android &amp; Desktop apps with encrypted sync</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
                      <span>Bundled offline Whisper model for mixed Hindi + English</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
                      <span>Priority updates &amp; custom audio highlight reel themes</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={openCheckout}
                  className="h-11 w-full rounded-[8px] bg-[var(--accent)] text-[13.5px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer transition-colors"
                >
                  Buy Katha Pro — $49 once
                </button>
              </article>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-8">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-5 text-[12.5px] text-[var(--text-secondary)] sm:px-8">
          <span>Katha (कथा) Voice Journal · Local-first by design</span>
          <div className="flex items-center gap-6">
            <a href="#how-it-works" className="hover:text-[var(--text-primary)]">
              How it works
            </a>
            <a href="#privacy" className="hover:text-[var(--text-primary)]">
              Security
            </a>
            <a href="#pricing" className="hover:text-[var(--text-primary)]">
              Pricing
            </a>
          </div>
        </div>
      </footer>

      {/* Checkout preview modal */}
      {checkoutOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCheckoutOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Katha Pro checkout"
            className="w-full max-w-[460px] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <p className="font-mono-num text-[11.5px] text-[var(--accent)]">
                  One-time pass · Zero subscriptions
                </p>
                <h2 className="mt-1 font-display text-[24px] font-medium text-[var(--text-primary)]">
                  Katha Pro License
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Close checkout"
                className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            {!checkoutDone ? (
              <div className="mt-5 flex flex-col gap-4">
                <div className="flex items-center justify-between rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
                  <div className="inline-flex gap-1 rounded-[6px] bg-[var(--bg-raised)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setCurrency('usd')}
                      className={`rounded-[5px] px-2.5 py-1 text-[12px] cursor-pointer ${
                        currency === 'usd'
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Global ($49)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrency('inr')}
                      className={`rounded-[5px] px-2.5 py-1 text-[12px] cursor-pointer ${
                        currency === 'inr'
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      India (₹3,999)
                    </button>
                  </div>
                  <span className="pr-2 font-display text-[22px] font-medium tabular-nums text-[var(--text-primary)]">
                    {priceLabel}
                  </span>
                </div>

                <div>
                  <span className="text-[12px] text-[var(--text-secondary)]">Payment method</span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {[
                      { id: 'card', label: 'Card' },
                      { id: 'upi', label: 'UPI (India)' },
                      { id: 'apple', label: 'Apple Pay' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPayMethod(opt.id as 'card' | 'upi' | 'apple')}
                        className={`h-9 rounded-[8px] border text-[12px] cursor-pointer transition-colors ${
                          payMethod === opt.id
                            ? 'border-[var(--accent)] bg-[var(--bg-raised)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block">
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    Send offline license key to
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="mt-1.5 h-10 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setCheckoutDone(true)}
                  className="mt-1 h-11 w-full rounded-[8px] bg-[var(--accent)] text-[13.5px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer transition-colors"
                >
                  Preview checkout — {priceLabel}
                </button>
                <p className="text-center font-mono-num text-[11px] text-[var(--text-muted)]">
                  UI preview only — no real payment is processed
                </p>
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center gap-4 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--mood-grounded)] bg-[var(--bg-canvas)] text-[var(--mood-grounded)]">
                  <Check className="h-6 w-6" strokeWidth={1.75} />
                </span>
                <div>
                  <p className="font-mono-num text-[12px] text-[var(--accent)]">
                    PREVIEW-ONLY · NO CHARGE
                  </p>
                  <h3 className="mt-1 font-display text-[22px] font-medium text-[var(--text-primary)]">
                    Checkout preview complete
                  </h3>
                  <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
                    All local-first journaling, bilingual transcription, encrypted vault, and highlight reel features are already unlocked inside the web app.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutOpen(false);
                    onLaunchApp();
                  }}
                  className="h-11 w-full rounded-[8px] bg-[var(--accent)] text-[13.5px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  Launch Katha
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
