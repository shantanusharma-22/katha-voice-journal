import React, { useEffect, useState } from 'react';
import { AudioWaveform, Check, Fingerprint, FolderArchive, Lock, Mic, Play, X } from 'lucide-react';
import type { JournalEntry } from '../types';
import { formatDurationHuman } from '../lib/dateUtils';

const PREVIEW = {
  en: '“Aaj ka din kaafi shaant tha. Wrapped up the prototype review before five, then walked by the lake with Arjun.”',
  hi: '“आज का दिन काफ़ी शांत था। पाँच बजे से पहले प्रोटोटाइप रिव्यू पूरा किया और अर्जुन के साथ झील किनारे टहला।”',
};
const STEPS = [
  ['I. Speak naturally', 'English, Hindi, or Hinglish', 'Switch languages mid-sentence anytime. Automatic silence trimming and an 85 Hz high-pass filter clean your audio locally.'],
  ['II. Structured automatically', '8 life areas & 6 moods', 'Moments are sorted into Work, People, Health, Home, Mind, Learning, Plans, and Rest — tagged as Happened, Plan, or Reflection.'],
  ['III. Hear your month', 'Audio highlight reels', 'Stitch your clearest spoken moments from each month or year into a single downloadable WAV reel alongside your mood arc.'],
];
const SECURITY = [
  ['AES-256-GCM encrypted vault', 'Export passphrase-protected encrypted backups or push/pull directly to your own WebDAV endpoint.', Lock],
  ['Biometric & tab-switch auto-lock', 'Locks behind a salted PBKDF2-SHA256 PIN or Face ID / Touch ID / Windows Hello whenever you step away.', Fingerprint],
  ['Open .zip & Markdown export', 'Download every raw recording and plain Markdown transcript anytime — never held hostage.', FolderArchive],
] as const;

export function LandingView({ entries, onLaunchApp, onOpenRecaps }: { entries: JournalEntry[]; onLaunchApp: () => void; onOpenRecaps: () => void }) {
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [checkout, setCheckout] = useState(false);
  const [currency, setCurrency] = useState<'usd' | 'inr'>('usd');
  const [payMethod, setPayMethod] = useState<'card' | 'upi' | 'apple'>('card');
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [imgErr, setImgErr] = useState(false);

  const totalSec = entries.reduce((sum, e) => sum + e.duration, 0);
  const price = currency === 'usd' ? '$49' : '₹3,999';

  useEffect(() => {
    if (!checkout) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCheckout(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checkout]);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-8">
          <button type="button" onClick={onLaunchApp} className="flex items-center gap-2 hover:opacity-85 cursor-pointer">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="#8c7e71" strokeWidth="1.5" /><circle cx="12" cy="12" r="3" fill="#e09a4e" /></svg>
            <span className="text-[15px] font-semibold tracking-[-0.01em]">Katha</span>
            <span className="text-[12px] text-[var(--text-secondary)]">कथा</span>
          </button>
          <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-8 text-[13px] text-[var(--text-secondary)]">
            <a href="#how-it-works" className="hover:text-[var(--text-primary)]">How it works</a>
            <a href="#privacy" className="hover:text-[var(--text-primary)]">Privacy</a>
            <a href="#pricing" className="hover:text-[var(--text-primary)]">Pricing</a>
          </nav>
          <div className="flex shrink-0 items-center gap-2.5">
            <button type="button" onClick={onLaunchApp} className="hidden sm:inline-flex h-9 items-center px-3 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Open journal</button>
            <button type="button" onClick={onLaunchApp} className="inline-flex h-9 items-center rounded-[8px] bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer">Launch Katha</button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-[1120px] grid-cols-1 items-center gap-12 px-5 py-14 sm:px-8 md:grid-cols-12 md:py-20">
          <div className="view-enter flex flex-col gap-5 md:col-span-7">
            <p className="font-mono-num text-[12px] text-[var(--accent)]">Local-first voice journal · Web, Desktop & Mobile</p>
            <h1 className="font-display text-[38px] sm:text-[52px] font-medium leading-[1.08] tracking-[-0.02em] text-balance">Speak your day in two minutes. Keep every word yours.</h1>
            <p className="max-w-[56ch] text-[15.5px] sm:text-[16px] leading-[1.65] text-[var(--text-secondary)]">Katha turns one quiet evening voice note into a private, searchable life archive. Switch naturally between English, Hindi, and Hinglish — stored on your own device with zero cloud lock-in.</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button type="button" onClick={onLaunchApp} className="inline-flex h-11 items-center gap-2 rounded-[8px] bg-[var(--record)] px-5 text-[13.5px] font-medium text-[#14100d] hover:bg-[var(--record-hover)] active:scale-[0.98] cursor-pointer"><Mic className="h-4 w-4" strokeWidth={1.75} /><span>Start journaling free</span></button>
              <button type="button" onClick={onOpenRecaps} className="inline-flex h-11 items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-5 text-[13.5px] font-medium hover:bg-[var(--bg-raised)] active:scale-[0.98] cursor-pointer"><Play className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} fill="currentColor" /><span>Hear highlight recap</span></button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-5 border-t border-[var(--border-hairline)] pt-6 sm:grid-cols-3">
              {[['en-IN / hi-IN', 'Switch mid-sentence'], ['100% IndexedDB', 'Offline-first custody'], ['.vesper.enc', 'AES-256-GCM & biometrics']].map(([k, v]) => (
                <div key={k}><p className="font-mono-num text-[12px]">{k}</p><p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">{v}</p></div>
              ))}
            </div>
          </div>

          <div className="view-enter md:col-span-5">
            <div className="overflow-hidden rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-card)]">
              {!imgErr ? (
                <img src="/hero-mic.jpg" alt="Matte-black condenser microphone on dark walnut desk lit by warm amber lamp" onError={() => setImgErr(true)} className="h-52 w-full border-b border-[var(--border-hairline)] object-cover" />
              ) : (
                <div className="flex h-44 w-full items-center justify-center gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-6">
                  {[22, 42, 68, 36, 78, 54, 88, 44, 62, 30, 74, 48, 28, 56, 34].map((h, i) => (
                    <span key={i} className="katha-wave-bar w-1.5 rounded-full" style={{ height: `${h}%`, backgroundColor: i % 3 === 0 ? '#e09a4e' : 'rgba(181,168,155,0.28)', animationDelay: `${i * 90}ms` }} />
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-4 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><span className="rec-live-dot h-2 w-2 rounded-full bg-[var(--record)]" /><span className="font-mono-num text-[12px]">Dec 19 · 02:18</span></div>
                  <div className="inline-flex gap-0.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
                    {([['en', 'Hinglish'], ['hi', 'हिन्दी']] as const).map(([code, lbl]) => (
                      <button key={code} type="button" onClick={() => setLang(code)} className={`rounded-[4px] px-2 py-1 text-[11.5px] cursor-pointer ${lang === code ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>{lbl}</button>
                    ))}
                  </div>
                </div>
                <p className="min-h-[66px] text-[14px] leading-[1.6]">{PREVIEW[lang]}</p>
                <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border-hairline)] pt-3.5 text-[12px] text-[var(--text-secondary)]">
                  {[['var(--mood-grounded)', 'Grounded'], ['var(--mood-grateful)', 'People · Arjun'], ['var(--mood-energized)', 'Work']].map(([c, t]) => (
                    <span key={t} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: c }} />{t}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)] py-16 sm:py-20">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-12 px-5 sm:px-8">
            <div className="grid grid-cols-1 items-end gap-6 md:grid-cols-12">
              <div className="md:col-span-8">
                <h2 className="font-display text-[30px] sm:text-[34px] font-medium leading-[1.16] tracking-[-0.015em]">Built so voice notes never become an audio graveyard</h2>
                <p className="mt-3 max-w-[60ch] text-[14.5px] leading-[1.65] text-[var(--text-secondary)]">Most voice memo apps leave you with hundreds of unnamed files. Katha turns one daily recording into a calm, structured archive you can read and listen back to.</p>
              </div>
              <span className="font-mono-num text-[12px] text-[var(--text-secondary)] md:col-span-4 md:text-right">No folders · No manual tagging</span>
            </div>
            <div className="grid grid-cols-1 gap-8 border-t border-[var(--border-hairline)] pt-8 md:grid-cols-3">
              {STEPS.map(([k, title, desc]) => (
                <div key={k}><p className="font-mono-num text-[12px] text-[var(--accent)]">{k}</p><h3 className="mt-2 text-[17px] font-semibold">{title}</h3><p className="mt-2 text-[14px] leading-[1.6] text-[var(--text-secondary)]">{desc}</p></div>
              ))}
            </div>
            <button type="button" onClick={onOpenRecaps} className="flex w-full flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5 text-left hover:border-[var(--border-strong)]/60 cursor-pointer">
              <div className="flex min-w-0 items-center gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]"><AudioWaveform className="h-5 w-5" strokeWidth={1.75} /></span>
                <div className="min-w-0"><p className="truncate text-[15px] font-semibold">December 2026 Audio Reel</p><p className="text-[12.5px] text-[var(--text-secondary)]">{entries.length} archived notes · {formatDurationHuman(totalSec)} captured locally</p></div>
              </div>
              <span className="font-mono-num text-[12px] text-[var(--text-secondary)]">Open Recaps →</span>
            </button>
          </div>
        </section>

        <section id="privacy" className="mx-auto grid max-w-[1120px] grid-cols-1 items-start gap-10 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-20">
          <div className="md:col-span-5">
            <h2 className="font-display text-[30px] sm:text-[34px] font-medium leading-[1.16] tracking-[-0.015em]">Your voice never leaves your device unless you ask it to</h2>
            <p className="mt-3 text-[14.5px] leading-[1.65] text-[var(--text-secondary)]">A voice journal holds your most candid thoughts. Katha runs offline in local IndexedDB and gives you cryptographic custody over every recording.</p>
          </div>
          <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)] md:col-span-7">
            {SECURITY.map(([title, desc, Icon]) => (
              <div key={title} className="flex items-start justify-between gap-6 py-5">
                <div><h3 className="text-[15px] font-semibold">{title}</h3><p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">{desc}</p></div>
                <Icon className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)] py-16 sm:py-20">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-8 px-5 sm:px-8">
            <div className="max-w-[58ch]">
              <h2 className="font-display text-[30px] sm:text-[34px] font-medium leading-[1.16] tracking-[-0.015em]">Simple pricing, no subscription trap</h2>
              <p className="mt-2.5 text-[14.5px] text-[var(--text-secondary)]">Use the local-first web journal free forever, or preview the one-time Pro pass for native sync and local Whisper packaging.</p>
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <article className="flex flex-col justify-between gap-8 rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-6 sm:p-8">
                <div>
                  <div className="flex items-baseline justify-between gap-4"><h3 className="font-display text-[24px] font-medium">Local Core</h3><span className="font-display text-[24px] font-medium tabular-nums">$0</span></div>
                  <p className="mt-2 text-[14px] text-[var(--text-secondary)]">Everything you need to journal privately in this browser, forever free.</p>
                  <ul className="mt-5 space-y-2.5 border-t border-[var(--border-hairline)] pt-5 text-[13.5px] text-[var(--text-secondary)]">
                    {['Unlimited daily voice notes & multi-part merging', 'Live English, Hindi & Hinglish transcription', '8 life areas, Calendar, Ask My Journal, and .zip / encrypted backup'].map((t) => (
                      <li key={t} className="flex items-center gap-2.5"><Check className="h-4 w-4 shrink-0 text-[var(--mood-grounded)]" strokeWidth={1.75} /><span>{t}</span></li>
                    ))}
                  </ul>
                </div>
                <button type="button" onClick={onLaunchApp} className="h-11 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[13.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer">Launch Web App Free</button>
              </article>

              <article className="flex flex-col justify-between gap-8 rounded-[16px] border border-[var(--accent)] bg-[var(--bg-raised)] p-6 sm:p-8">
                <div>
                  <div className="flex items-baseline justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2.5"><h3 className="font-display text-[24px] font-medium">Katha Pro</h3><span className="rounded-[5px] bg-[var(--accent)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-ink)]">One-time pass</span></div>
                    <span className="font-display text-[24px] font-medium tabular-nums">$49</span>
                  </div>
                  <p className="mt-2 text-[14px] text-[var(--text-secondary)]">Pay once for packaged desktop and mobile builds — zero recurring monthly fees.</p>
                  <ul className="mt-5 space-y-2.5 border-t border-[var(--border-hairline)] pt-5 text-[13.5px] text-[var(--text-primary)]/90">
                    {['Packaged iOS, Android & Desktop apps with encrypted sync', 'Bundled offline Whisper model for mixed Hindi + English', 'Priority updates & custom audio highlight reel themes'].map((t) => (
                      <li key={t} className="flex items-center gap-2.5"><Check className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} /><span>{t}</span></li>
                    ))}
                  </ul>
                </div>
                <button type="button" onClick={() => { setDone(false); setCheckout(true); }} className="h-11 w-full rounded-[8px] bg-[var(--accent)] text-[13.5px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer">Buy Katha Pro — $49 once</button>
              </article>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-8">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-5 text-[12.5px] text-[var(--text-secondary)] sm:px-8">
          <span>Katha (कथा) Voice Journal · Local-first by design</span>
          <div className="flex items-center gap-6">
            <a href="#how-it-works" className="hover:text-[var(--text-primary)]">How it works</a>
            <a href="#privacy" className="hover:text-[var(--text-primary)]">Security</a>
            <a href="#pricing" className="hover:text-[var(--text-primary)]">Pricing</a>
          </div>
        </div>
      </footer>

      {checkout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget) setCheckout(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Katha Pro checkout" className="w-full max-w-[460px] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
              <div><p className="font-mono-num text-[11.5px] text-[var(--accent)]">One-time pass · Zero subscriptions</p><h2 className="mt-1 font-display text-[24px] font-medium">Katha Pro License</h2></div>
              <button type="button" onClick={() => setCheckout(false)} aria-label="Close checkout" className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] cursor-pointer"><X className="h-4 w-4" strokeWidth={1.5} /></button>
            </div>
            {!done ? (
              <div className="mt-5 flex flex-col gap-4">
                <div className="flex items-center justify-between rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
                  <div className="inline-flex gap-1 rounded-[6px] bg-[var(--bg-raised)] p-0.5">
                    {([['usd', 'Global ($49)'], ['inr', 'India (₹3,999)']] as const).map(([c, lbl]) => (
                      <button key={c} type="button" onClick={() => setCurrency(c)} className={`rounded-[5px] px-2.5 py-1 text-[12px] cursor-pointer ${currency === c ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>{lbl}</button>
                    ))}
                  </div>
                  <span className="pr-2 font-display text-[22px] font-medium tabular-nums">{price}</span>
                </div>
                <div>
                  <span className="text-[12px] text-[var(--text-secondary)]">Payment method</span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {([['card', 'Card'], ['upi', 'UPI (India)'], ['apple', 'Apple Pay']] as const).map(([id, lbl]) => (
                      <button key={id} type="button" onClick={() => setPayMethod(id)} className={`h-9 rounded-[8px] border text-[12px] cursor-pointer ${payMethod === id ? 'border-[var(--accent)] bg-[var(--bg-raised)] text-[var(--text-primary)]' : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'}`}>{lbl}</button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="text-[12px] text-[var(--text-secondary)]">Send offline license key to</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@domain.com" className="mt-1.5 h-10 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13.5px] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none" />
                </label>
                <button type="button" onClick={() => setDone(true)} className="mt-1 h-11 w-full rounded-[8px] bg-[var(--accent)] text-[13.5px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer">Preview checkout — {price}</button>
                <p className="text-center font-mono-num text-[11px] text-[var(--text-muted)]">UI preview only — no real payment is processed</p>
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center gap-4 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--mood-grounded)] bg-[var(--bg-canvas)] text-[var(--mood-grounded)]"><Check className="h-6 w-6" strokeWidth={1.75} /></span>
                <div><p className="font-mono-num text-[12px] text-[var(--accent)]">PREVIEW-ONLY · NO CHARGE</p><h3 className="mt-1 font-display text-[22px] font-medium">Checkout preview complete</h3><p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">All local-first journaling, bilingual transcription, encrypted vault, and highlight reel features are already unlocked inside the web app.</p></div>
                <button type="button" onClick={() => { setCheckout(false); onLaunchApp(); }} className="h-11 w-full rounded-[8px] bg-[var(--accent)] text-[13.5px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer">Launch Katha</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
