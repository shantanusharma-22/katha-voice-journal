import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw, RotateCw, Volume2 } from 'lucide-react';
import type { JournalEntry } from '../types';
import { formatDuration } from '../lib/dateUtils';
import { downloadBlob, extFromMime } from '../lib/security';
import { getAudioBlob } from '../lib/storage';

interface WaveformPlayerProps { entry: JournalEntry; accentColor?: string; compact?: boolean }
const SPEEDS = [1, 1.25, 1.5, 2];

export function WaveformPlayer({ entry, accentColor = '#e09a4e', compact = false }: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(entry.duration);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPlaying(false); setTime(0); setDuration(entry.duration); setMissing(false);
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    setAudioUrl(null);
    if (!entry.hasAudio) { setMissing(true); return; }
    setLoading(true);
    getAudioBlob(entry.date).then((blob) => {
      if (cancelled) return;
      if (!blob) { setMissing(true); setLoading(false); return; }
      urlRef.current = URL.createObjectURL(blob);
      setAudioUrl(urlRef.current);
      setLoading(false);
    }).catch(() => { if (!cancelled) { setMissing(true); setLoading(false); } });
    return () => {
      cancelled = true;
      if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    };
  }, [entry.date, entry.updatedAt, entry.hasAudio, entry.duration]);

  useEffect(() => { if (audioRef.current) audioRef.current.playbackRate = SPEEDS[speedIdx]; }, [speedIdx, audioUrl]);

  const progress = duration > 0 ? Math.min(1, time / duration) : 0;
  const mediaDur = () => (audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0 ? audioRef.current.duration : duration);
  const seekTo = (t: number) => { if (!audioRef.current || !audioUrl) return; const v = Math.max(0, Math.min(mediaDur(), t)); audioRef.current.currentTime = v; setTime(v); };
  const seekClientX = (cx: number) => { if (!trackRef.current) return; const r = trackRef.current.getBoundingClientRect(); seekTo(Math.max(0, Math.min(1, (cx - r.left) / Math.max(1, r.width))) * mediaDur()); };
  const togglePlay = () => { const el = audioRef.current; if (!el || !audioUrl) return; playing ? el.pause() : el.play().catch(() => setPlaying(false)); };
  const handleDownload = async () => { const b = await getAudioBlob(entry.date); if (b) downloadBlob(b, `vesper-${entry.date}.${extFromMime(b.type)}`, 1000); };

  const peaks = entry.peaks.length ? entry.peaks : new Array(60).fill(0.28);
  const total = entry.isSample && duration <= 10 ? duration : duration || entry.duration;

  return (
    <div className={`rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] ${compact ? 'px-3 py-3' : 'px-4 py-4'}`}>
      {audioUrl && (
        <audio
          ref={audioRef} src={audioUrl} preload="metadata"
          onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) setDuration(e.currentTarget.duration); }}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setTime(0); }}
        />
      )}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="flex shrink-0 items-center gap-1">
          {!compact && (
            <button type="button" onClick={() => seekTo(time - 5)} disabled={!audioUrl || loading} aria-label="Rewind 5 seconds" title="Back 5s" className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors cursor-pointer">
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
          <button
            type="button" onClick={togglePlay} disabled={!audioUrl || loading} aria-label={playing ? 'Pause audio' : 'Play audio'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors cursor-pointer active:scale-[0.97]"
            style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)' }}
          >
            {playing ? <Pause className="h-4 w-4" strokeWidth={1.75} fill="currentColor" /> : <Play className="h-4 w-4 translate-x-[1px]" strokeWidth={1.75} fill="currentColor" />}
          </button>
          {!compact && (
            <button type="button" onClick={() => seekTo(time + 5)} disabled={!audioUrl || loading} aria-label="Forward 5 seconds" title="Forward 5s" className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors cursor-pointer">
              <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>
        <div
          ref={trackRef} role="slider" aria-label="Audio playback progress" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(time)} tabIndex={0}
          onKeyDown={(e) => { if (!audioUrl) return; if (e.key === 'ArrowRight') seekTo(time + 5); else if (e.key === 'ArrowLeft') seekTo(time - 5); else if (e.key === ' ') { e.preventDefault(); togglePlay(); } }}
          onPointerDown={(e) => { if (!audioUrl) return; seekClientX(e.clientX); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)))); if (e.buttons === 1 && audioUrl) seekClientX(e.clientX); }}
          onPointerLeave={() => setHover(null)}
          className="relative flex h-11 flex-1 items-center gap-[2px] cursor-pointer select-none touch-none"
        >
          {peaks.map((amp, i) => {
            const ratio = i / Math.max(1, peaks.length - 1);
            const active = ratio <= progress;
            return (
              <span key={i} className="flex-1 rounded-[1.5px] transition-colors duration-100" style={{ height: `${Math.max(14, Math.round(amp * 88))}%`, backgroundColor: active ? accentColor : hover !== null && ratio <= hover ? 'rgba(237,237,237,0.28)' : 'rgba(237,237,237,0.14)' }} />
            );
          })}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)} title="Playback speed" className="h-7 min-w-[42px] rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2 font-mono-num text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer">
            {SPEEDS[speedIdx]}×
          </button>
          {!compact && audioUrl && (
            <button type="button" onClick={handleDownload} aria-label="Download recording" title="Download audio" className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer">
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between font-mono-num text-[11px] text-[var(--text-muted)]">
        <div className="flex items-center gap-2">
          <span>{formatDuration(time)}</span><span className="opacity-40">/</span><span>{formatDuration(total)}</span>
          {missing && <span className="ml-2 font-sans text-[12px]">Audio unavailable</span>}
        </div>
        {entry.isSample && (
          <span className="flex items-center gap-1.5 font-sans text-[11px]">
            <Volume2 className="h-3 w-3" strokeWidth={1.5} />Sample ambient tone ({formatDuration(entry.duration)} note)
          </span>
        )}
      </div>
    </div>
  );
}
