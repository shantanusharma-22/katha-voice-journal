interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export interface SpeechCallbacks {
  onTranscript: (finalText: string, interimText: string) => void;
  onError?: (errorCode: string) => void;
}

/**
 * Manages live browser SpeechRecognition with automatic silence restart and
 * clean separation between finalized segments and live interim text.
 */
export class LiveTranscriber {
  private recognition: SpeechRecognitionLike | null = null;
  private shouldRun = false;
  private paused = false;
  private finalSegments: string[] = [];
  private interim = '';
  private restartTimer: number | null = null;
  private callbacks: SpeechCallbacks;
  private lang: string;

  constructor(lang: string, callbacks: SpeechCallbacks) {
    this.lang = lang || 'en-US';
    this.callbacks = callbacks;
  }

  start(): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return false;
    this.shouldRun = true;
    this.paused = false;
    this.finalSegments = [];
    this.interim = '';
    this.spawnInstance(Ctor);
    return true;
  }

  private spawnInstance(Ctor: SpeechRecognitionCtor): void {
    if (!this.shouldRun || this.paused) return;
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = this.lang;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        let localFinal = '';
        let localInterim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript?.trim() ?? '';
          if (!text) continue;
          if (result.isFinal) {
            localFinal = localFinal ? `${localFinal} ${text}` : text;
          } else {
            localInterim = localInterim ? `${localInterim} ${text}` : text;
          }
        }
        if (localFinal) {
          this.appendFinal(localFinal);
        }
        this.interim = localInterim;
        this.emit();
      };

      rec.onerror = (event) => {
        if (event.error === 'no-speech' || event.error === 'aborted') {
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          this.shouldRun = false;
        }
        this.callbacks.onError?.(event.error);
      };

      rec.onend = () => {
        this.interim = '';
        this.emit();
        if (this.shouldRun && !this.paused) {
          this.restartTimer = window.setTimeout(() => {
            const NextCtor = getSpeechRecognitionCtor();
            if (NextCtor && this.shouldRun && !this.paused) {
              this.spawnInstance(NextCtor);
            }
          }, 180);
        }
      };

      this.recognition = rec;
      rec.start();
    } catch {
      // Ignore already-started errors
    }
  }

  private appendFinal(chunk: string): void {
    const clean = chunk.trim();
    if (!clean) return;
    const prev = this.finalSegments[this.finalSegments.length - 1];
    // Prevent Chrome occasionally re-emitting the exact trailing phrase on restart
    if (prev && prev.toLowerCase() === clean.toLowerCase()) return;
    this.finalSegments.push(clean);
  }

  setLang(nextLang: string): void {
    this.lang = nextLang || 'en-IN';
    if (this.shouldRun && !this.paused && this.recognition) {
      this.clearRestart();
      try {
        this.recognition.stop();
      } catch {
        // onend will automatically respawn with this.lang
      }
    }
  }

  pause(): void {
    this.paused = true;
    this.clearRestart();
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
  }

  resume(): void {
    if (!this.shouldRun) return;
    this.paused = false;
    const Ctor = getSpeechRecognitionCtor();
    if (Ctor) {
      this.spawnInstance(Ctor);
    }
  }

  stop(): string {
    this.shouldRun = false;
    this.paused = false;
    this.clearRestart();
    if (this.interim.trim()) {
      this.appendFinal(this.interim.trim());
      this.interim = '';
    }
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    return this.getFormattedFinal();
  }

  private clearRestart(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private getFormattedFinal(): string {
    const joined = this.finalSegments.join(' ').replace(/\s+/g, ' ').trim();
    if (!joined) return '';
    const hasDevanagari = /[\u0900-\u097F]/.test(joined);
    const capitalized = hasDevanagari
      ? joined
      : joined.charAt(0).toUpperCase() + joined.slice(1);
    if (/[.!?।]$/.test(capitalized)) return capitalized;
    return hasDevanagari ? `${capitalized}।` : `${capitalized}.`;
  }

  private emit(): void {
    this.callbacks.onTranscript(this.finalSegments.join(' ').trim(), this.interim.trim());
  }
}

/** One-shot voice query helper for the hands-free Search bar. */
export function startVoiceQuery(
  lang: string,
  onResult: (text: string, isFinal: boolean) => void,
  onEnd: () => void,
  onError?: (code: string) => void,
): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.continuous = false;
  rec.interimResults = true;
  rec.lang = lang || 'en-US';
  rec.maxAlternatives = 1;

  rec.onresult = (event) => {
    let combined = '';
    let hasFinal = false;
    for (let i = 0; i < event.results.length; i++) {
      const r = event.results[i];
      combined += (r[0]?.transcript ?? '') + ' ';
      if (r.isFinal) hasFinal = true;
    }
    onResult(combined.trim(), hasFinal);
  };
  rec.onerror = (ev) => onError?.(ev.error);
  rec.onend = () => onEnd();

  try {
    rec.start();
  } catch {
    onEnd();
    return null;
  }

  return () => {
    try {
      rec.stop();
    } catch {
      // ignore
    }
  };
}
