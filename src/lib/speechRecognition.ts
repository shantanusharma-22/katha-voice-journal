interface SpeechEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; [i: number]: { transcript: string } }>;
}
interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((e: SpeechEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechCtor = new () => SpeechRecLike;

const getCtor = (): SpeechCtor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};

export const isSpeechRecognitionSupported = () => getCtor() !== null;
export interface SpeechCallbacks { onTranscript: (finalText: string, interimText: string) => void; onError?: (errorCode: string) => void }

export class LiveTranscriber {
  private rec: SpeechRecLike | null = null;
  private running = false;
  private paused = false;
  private finals: string[] = [];
  private interim = '';
  private timer: number | null = null;

  constructor(private lang: string, private cb: SpeechCallbacks) { this.lang = lang || 'en-US'; }

  start(): boolean {
    const Ctor = getCtor();
    if (!Ctor) return false;
    this.running = true; this.paused = false; this.finals = []; this.interim = '';
    this.spawn(Ctor);
    return true;
  }

  private spawn(Ctor: SpeechCtor) {
    if (!this.running || this.paused) return;
    try {
      const rec = new Ctor();
      rec.continuous = true; rec.interimResults = true; rec.lang = this.lang; rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        let fin = '', int = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const t = ev.results[i][0]?.transcript?.trim() ?? '';
          if (!t) continue;
          if (ev.results[i].isFinal) fin = fin ? `${fin} ${t}` : t;
          else int = int ? `${int} ${t}` : t;
        }
        if (fin) this.pushFinal(fin);
        this.interim = int;
        this.cb.onTranscript(this.finals.join(' ').trim(), this.interim.trim());
      };
      rec.onerror = (ev) => {
        if (ev.error === 'no-speech' || ev.error === 'aborted') return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') this.running = false;
        this.cb.onError?.(ev.error);
      };
      rec.onend = () => {
        this.interim = '';
        this.cb.onTranscript(this.finals.join(' ').trim(), '');
        if (this.running && !this.paused) {
          this.timer = window.setTimeout(() => { const C = getCtor(); if (C && this.running && !this.paused) this.spawn(C); }, 180);
        }
      };
      this.rec = rec;
      rec.start();
    } catch { /* ignore already-started */ }
  }

  private pushFinal(chunk: string) {
    const clean = chunk.trim();
    if (clean && this.finals[this.finals.length - 1]?.toLowerCase() !== clean.toLowerCase()) this.finals.push(clean);
  }

  private clearTimer() { if (this.timer !== null) { window.clearTimeout(this.timer); this.timer = null; } }
  private stopRec() { try { this.rec?.stop(); } catch { /* ignore */ } }

  setLang(nextLang: string) {
    this.lang = nextLang || 'en-IN';
    if (this.running && !this.paused && this.rec) { this.clearTimer(); this.stopRec(); }
  }

  pause() { this.paused = true; this.clearTimer(); this.stopRec(); this.rec = null; }
  resume() { const C = getCtor(); if (this.running && C) { this.paused = false; this.spawn(C); } }

  stop(): string {
    this.running = false; this.paused = false; this.clearTimer();
    if (this.interim.trim()) { this.pushFinal(this.interim); this.interim = ''; }
    this.stopRec(); this.rec = null;
    const joined = this.finals.join(' ').replace(/\s+/g, ' ').trim();
    if (!joined) return '';
    const dev = /[\u0900-\u097F]/.test(joined);
    const out = dev ? joined : joined.charAt(0).toUpperCase() + joined.slice(1);
    return /[.!?।]$/.test(out) ? out : `${out}${dev ? '।' : '.'}`;
  }
}

export function startVoiceQuery(lang: string, onResult: (text: string, isFinal: boolean) => void, onEnd: () => void, onError?: (code: string) => void): (() => void) | null {
  const Ctor = getCtor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.continuous = false; rec.interimResults = true; rec.lang = lang || 'en-US'; rec.maxAlternatives = 1;
  rec.onresult = (ev) => {
    let text = '', final = false;
    for (let i = 0; i < ev.results.length; i++) { text += `${ev.results[i][0]?.transcript ?? ''} `; if (ev.results[i].isFinal) final = true; }
    onResult(text.trim(), final);
  };
  rec.onerror = (ev) => onError?.(ev.error);
  rec.onend = onEnd;
  try { rec.start(); } catch { onEnd(); return null; }
  return () => { try { rec.stop(); } catch { /* ignore */ } };
}
