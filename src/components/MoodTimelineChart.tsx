import React, { useState } from 'react';
import type { MoodPoint } from '../types';
import { MOODS } from '../lib/moods';

const W = 680, H = 230, PL = 56, PR = 24, PT = 24, PB = 38;
const Y_TICKS = [{ value: 2, label: 'Bright' }, { value: 0, label: 'Steady' }, { value: -2, label: 'Heavy' }];

export function MoodTimelineChart({ points, onSelectPoint }: { points: MoodPoint[]; onSelectPoint?: (dateKey: string) => void }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (!points.length) return <div className="flex h-[220px] items-center justify-center text-[13px] text-[var(--text-muted)]">No mood trajectory yet</div>;

  const plotW = W - PL - PR, plotH = H - PT - PB;
  const xAt = (i: number) => (points.length === 1 ? PL + plotW / 2 : PL + (i / (points.length - 1)) * plotW);
  const yAt = (v: number) => PT + ((2 - Math.max(-2, Math.min(2, v))) / 4) * plotH;
  const coords = points.map((p, i) => ({ x: xAt(i), y: yAt(p.valence) }));
  const line = coords.slice(1).reduce((d, c, i) => {
    const p = coords[i], mx = (p.x + c.x) / 2;
    return `${d} C ${mx.toFixed(1)} ${p.y.toFixed(1)}, ${mx.toFixed(1)} ${c.y.toFixed(1)}, ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
  }, `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`);
  const area = coords.length > 1 ? `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${(PT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(PT + plotH).toFixed(1)} Z` : '';
  const hov = hoveredIdx !== null ? points[hoveredIdx] : null;
  const hc = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="img" aria-label="Mood trajectory over time">
        <defs>
          <linearGradient id="vesperMoodFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e09a4e" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#e09a4e" stopOpacity="0" />
          </linearGradient>
        </defs>
        {Y_TICKS.map((t) => (
          <g key={t.value}>
            <line x1={PL} y1={yAt(t.value)} x2={W - PR} y2={yAt(t.value)} stroke="rgba(181,168,155,0.12)" strokeDasharray={t.value === 0 ? '3 4' : undefined} />
            <text x={PL - 10} y={yAt(t.value) + 4} textAnchor="end" fill="#93867a" fontSize="11" fontFamily="JetBrains Mono, monospace">{t.label}</text>
          </g>
        ))}
        {area && <path d={area} fill="url(#vesperMoodFill)" />}
        {coords.length > 1 && <path d={line} fill="none" stroke="rgba(237,237,237,0.34)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />}
        {points.map((p, i) => {
          const { x, y } = coords[i], isHov = hoveredIdx === i;
          return (
            <g key={p.key}>
              {isHov && <line x1={x} y1={PT} x2={x} y2={PT + plotH} stroke="rgba(237,237,237,0.14)" strokeWidth="1" />}
              <circle cx={x} cy={y} r={isHov ? 6.5 : 4.5} fill={MOODS[p.mood].color} stroke="#1b1714" strokeWidth="2" className="transition-[r] duration-150" />
              <circle cx={x} cy={y} r="16" fill="transparent" className={p.dateToOpen ? 'cursor-pointer' : ''} onMouseEnter={() => setHoveredIdx(i)} onMouseLeave={() => setHoveredIdx(null)} onClick={() => p.dateToOpen && onSelectPoint?.(p.dateToOpen)} />
              <text x={x} y={H - 12} textAnchor="middle" fill={isHov ? '#f2eae1' : '#93867a'} fontSize="11" fontFamily="JetBrains Mono, monospace">{p.label}</text>
            </g>
          );
        })}
        {hov && hc && (
          <g transform={`translate(${Math.min(Math.max(hc.x, PL + 88), W - PR - 88)}, ${Math.max(hc.y - 16, 44)})`} pointerEvents="none">
            <rect x="-86" y="-34" width="172" height="28" rx="6" fill="#231e1a" stroke="#3a322a" />
            <text x="0" y="-16" textAnchor="middle" fill="#f2eae1" fontSize="11" fontFamily="Plus Jakarta Sans, sans-serif">{hov.fullLabel} · {MOODS[hov.mood].label}</text>
          </g>
        )}
      </svg>
    </div>
  );
}
