import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw, RotateCw, Volume2 } from 'lucide-react';
import type { JournalEntry } from '../types';
import { formatDuration } from '../lib/dateUtils';
import { getAudioBlob } from '../lib/storage';

interface WaveformPlayerProps {
  entry: JournalEntry;
  accentColor?: string;
  compact?: boolean;
}

const SPEEDS = [1, 1.25, 1.5, 2];

export function WaveformPlayer({ entry, accentColor = '#e09a4e', compact = false }: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missingAudio, setMissingAudio] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [actualDuration, setActualDuration] = useState<number>(entry.duration);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  // Load blob lazily whenever entry date/updatedAt changes
  useEffect(() => {
    let cancelled = false;
    setIsPlaying(false);
    setCurrentTime(0);
    setActualDuration(entry.duration);
    setMissingAudio(false);

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setAudioUrl(null);

    if (!entry.hasAudio) {
      setMissingAudio(true);
      return;
    }

    setLoading(true);
    getAudioBlob(entry.date)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setMissingAudio(true);
          setLoading(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        setAudioUrl(url);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setMissingAudio(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [entry.date, entry.updatedAt, entry.hasAudio, entry.duration]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[speedIndex];
    }
  }, [speedIndex, audioUrl]);

  const progress = actualDuration > 0 ? Math.min(1, currentTime / actualDuration) : 0;

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (isPlaying) {
      el.pause();
    } else {
      el.play().catch(() => {
        setIsPlaying(false);
      });
    }
  };

  const seekToClientX = (clientX: number) => {
    const track = trackRef.current;
    const el = audioRef.current;
    if (!track || !el || !audioUrl) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const targetDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : actualDuration;
    el.currentTime = ratio * targetDur;
    setCurrentTime(ratio * targetDur);
  };

  const handleTrackPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!audioUrl) return;
    seekToClientX(ev.clientX);
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handleTrackPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (track) {
      const rect = track.getBoundingClientRect();
      setHoverRatio(Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width))));
    }
    if (ev.buttons === 1 && audioUrl) {
      seekToClientX(ev.clientX);
    }
  };

  const cycleSpeed = () => {
    setSpeedIndex((i) => (i + 1) % SPEEDS.length);
  };

  const skipBy = (seconds: number) => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    const targetDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : actualDuration;
    const next = Math.max(0, Math.min(targetDur, el.currentTime + seconds));
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handleDownload = async () => {
    const blob = await getAudioBlob(entry.date);
    if (!blob) return;
    const ext = blob.type.includes('wav') ? 'wav' : blob.type.includes('mp4') ? 'm4a' : 'webm';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vesper-${entry.date}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const peaks = entry.peaks.length > 0 ? entry.peaks : new Array(60).fill(0.28);
  const displayTotal = entry.isSample && actualDuration <= 10 ? actualDuration : actualDuration || entry.duration;

  return (
    <div
      className={`rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] ${
        compact ? 'px-3 py-3' : 'px-4 py-4'
      }`}
    >
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setActualDuration(d);
            }
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
        />
      )}

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="flex shrink-0 items-center gap-1">
          {!compact && (
            <button
              type="button"
              onClick={() => skipBy(-5)}
              disabled={!audioUrl || loading}
              aria-label="Rewind 5 seconds"
              title="Back 5s"
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
          <button
            type="button"
            onClick={togglePlay}
            disabled={!audioUrl || loading}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-raised)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors cursor-pointer active:scale-[0.97]"
            style={{
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
            }}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" strokeWidth={1.75} fill="currentColor" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px]" strokeWidth={1.75} fill="currentColor" />
            )}
          </button>
          {!compact && (
            <button
              type="button"
              onClick={() => skipBy(5)}
              disabled={!audioUrl || loading}
              aria-label="Forward 5 seconds"
              title="Forward 5s"
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>

        {/* Interactive waveform scrubber */}
        <div
          ref={trackRef}
          role="slider"
          aria-label="Audio playback progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(displayTotal)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onKeyDown={(e) => {
            const el = audioRef.current;
            if (!el || !audioUrl) return;
            if (e.key === 'ArrowRight') {
              el.currentTime = Math.min(displayTotal, el.currentTime + 5);
            } else if (e.key === 'ArrowLeft') {
              el.currentTime = Math.max(0, el.currentTime - 5);
            } else if (e.key === ' ') {
              e.preventDefault();
              togglePlay();
            }
          }}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerLeave={() => setHoverRatio(null)}
          className="relative flex h-11 flex-1 items-center gap-[2px] cursor-pointer select-none touch-none"
        >
          {peaks.map((amp, idx) => {
            const barRatio = idx / Math.max(1, peaks.length - 1);
            const isActive = barRatio <= progress;
            const isHoverPreview = hoverRatio !== null && barRatio <= hoverRatio && !isActive;
            const heightPct = Math.max(14, Math.round(amp * 88));
            return (
              <span
                key={idx}
                className="flex-1 rounded-[1.5px] transition-colors duration-100"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: isActive
                    ? accentColor
                    : isHoverPreview
                      ? 'rgba(237, 237, 237, 0.28)'
                      : 'rgba(237, 237, 237, 0.14)',
                }}
              />
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={cycleSpeed}
            title="Playback speed"
            className="h-7 min-w-[42px] rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2 text-[11px] font-mono-num text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
          >
            {SPEEDS[speedIndex]}×
          </button>
          {!compact && audioUrl && (
            <button
              type="button"
              onClick={handleDownload}
              aria-label="Download recording"
              title="Download audio"
              className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[var(--text-muted)]">
        <div className="flex items-center gap-2">
          <span>{formatDuration(currentTime)}</span>
          <span className="opacity-40">/</span>
          <span>{formatDuration(displayTotal)}</span>
          {missingAudio && (
            <span className="ml-2 font-sans text-[12px] text-[var(--text-muted)]">
              Audio unavailable
            </span>
          )}
        </div>
        {entry.isSample && (
          <span className="flex items-center gap-1.5 font-sans text-[11px] text-[var(--text-muted)]">
            <Volume2 className="h-3 w-3" strokeWidth={1.5} />
            Sample ambient tone ({formatDuration(entry.duration)} note)
          </span>
        )}
      </div>
    </div>
  );
}
