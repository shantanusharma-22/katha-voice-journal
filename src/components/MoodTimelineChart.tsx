import React, { useState } from 'react';
import type { MoodPoint } from '../types';
import { MOODS } from '../lib/moods';

interface MoodTimelineChartProps {
  points: MoodPoint[];
  onSelectPoint?: (dateKey: string) => void;
}

const WIDTH = 680;
const HEIGHT = 230;
const PAD_LEFT = 56;
const PAD_RIGHT = 24;
const PAD_TOP = 24;
const PAD_BOTTOM = 38;

const Y_TICKS: Array<{ value: number; label: string }> = [
  { value: 2, label: 'Bright' },
  { value: 0, label: 'Steady' },
  { value: -2, label: 'Heavy' },
];

export function MoodTimelineChart({ points, onSelectPoint }: MoodTimelineChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-[220px] items-center justify-center text-[13px] text-[var(--text-muted)]">
        No mood trajectory yet
      </div>
    );
  }

  const plotW = WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;

  const xAt = (idx: number) =>
    points.length === 1
      ? PAD_LEFT + plotW / 2
      : PAD_LEFT + (idx / (points.length - 1)) * plotW;

  const yAt = (valence: number) => {
    const clamped = Math.max(-2, Math.min(2, valence));
    return PAD_TOP + ((2 - clamped) / 4) * plotH;
  };

  // Smooth cubic bezier path through points
  const coords = points.map((p, i) => ({ x: xAt(i), y: yAt(p.valence) }));
  let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = (prev.x + curr.x) / 2;
    linePath += ` C ${midX.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} Z`
      : '';

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const hoveredCoord = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label="Mood trajectory over time"
      >
        <defs>
          <linearGradient id="vesperMoodFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e09a4e" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#e09a4e" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {Y_TICKS.map((tick) => {
          const y = yAt(tick.value);
          return (
            <g key={tick.value}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={WIDTH - PAD_RIGHT}
                y2={y}
                stroke="rgba(237,237,237,0.07)"
                strokeDasharray={tick.value === 0 ? '3 4' : undefined}
              />
              <text
                x={PAD_LEFT - 10}
                y={y + 4}
                textAnchor="end"
                fill="#85858b"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick.label}
              </text>
            </g>
          );
        })}

        {/* Soft area wash */}
        {areaPath && <path d={areaPath} fill="url(#vesperMoodFill)" />}

        {/* Curved line */}
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="rgba(237,237,237,0.34)"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Interactive mood points */}
        {points.map((point, idx) => {
          const { x, y } = coords[idx];
          const mood = MOODS[point.mood];
          const isHover = hoveredIdx === idx;
          return (
            <g key={point.key}>
              {isHover && (
                <line
                  x1={x}
                  y1={PAD_TOP}
                  x2={x}
                  y2={PAD_TOP + plotH}
                  stroke="rgba(237,237,237,0.14)"
                  strokeWidth="1"
                />
              )}
              <circle
                cx={x}
                cy={y}
                r={isHover ? 6.5 : 4.5}
                fill={mood.color}
                stroke="#19191b"
                strokeWidth="2"
                className="transition-[r] duration-150"
              />
              {/* Larger invisible hit area */}
              <circle
                cx={x}
                cy={y}
                r="16"
                fill="transparent"
                className={point.dateToOpen ? 'cursor-pointer' : ''}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => {
                  if (point.dateToOpen && onSelectPoint) {
                    onSelectPoint(point.dateToOpen);
                  }
                }}
              />
              <text
                x={x}
                y={HEIGHT - 12}
                textAnchor="middle"
                fill={isHover ? '#ededed' : '#85858b'}
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {point.label}
              </text>
            </g>
          );
        })}

        {/* Hover tooltip inside SVG bounds */}
        {hovered && hoveredCoord && (
          <g
            transform={`translate(${Math.min(
              Math.max(hoveredCoord.x, PAD_LEFT + 88),
              WIDTH - PAD_RIGHT - 88,
            )}, ${Math.max(hoveredCoord.y - 16, 44)})`}
            pointerEvents="none"
          >
            <rect
              x="-86"
              y="-34"
              width="172"
              height="28"
              rx="6"
              fill="#232325"
              stroke="rgba(237,237,237,0.14)"
            />
            <text
              x="0"
              y="-16"
              textAnchor="middle"
              fill="#ededed"
              fontSize="11"
              fontFamily="Instrument Sans, sans-serif"
            >
              {hovered.fullLabel} · {MOODS[hovered.mood].label}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
