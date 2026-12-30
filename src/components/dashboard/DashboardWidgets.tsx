"use client";

import type { ReactNode } from "react";

export type DonutSegment = {
  label: string;
  value: number;
  color: string;
};

export function Sparkline({
  values,
  color = "#F59E0B",
}: {
  values: number[];
  color?: string;
}) {
  const safeValues = values.length >= 2 ? values : [0, ...values, 0];
  const max = Math.max(...safeValues, 1);
  const min = Math.min(...safeValues, 0);
  const range = Math.max(max - min, 1);
  const width = 96;
  const height = 32;

  const points = safeValues
    .map((val, idx) => {
      const x = (idx / Math.max(safeValues.length - 1, 1)) * width;
      const y = height - 4 - ((val - min) / range) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-8 w-24 shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function KpiMetricCard({
  label,
  value,
  subtext,
  badge,
  icon,
  sparklineValues,
  accentColor = "#F59E0B",
}: {
  label: string;
  value: string | number;
  subtext?: string;
  badge?: string;
  icon?: ReactNode;
  sparklineValues?: number[];
  accentColor?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#F59E0B]/50 dark:border-slate-800 dark:bg-[#0F172A]">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {icon ? (
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-[#F59E0B]">
              {icon}
            </span>
          ) : null}
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </p>
        </div>
        {badge ? (
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            {badge}
          </span>
        ) : null}
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            {value}
          </p>
          {subtext ? (
            <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{subtext}</p>
          ) : null}
        </div>
        {sparklineValues ? (
          <Sparkline values={sparklineValues} color={accentColor} />
        ) : null}
      </div>
    </div>
  );
}

export function DonutStatusChart({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string | number;
}) {
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.value), 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeWidth="12"
          />
          {total > 0
            ? segments.map((seg) => {
                const ratio = Math.max(0, seg.value) / total;
                const dash = ratio * circumference;
                const currentOffset = offset;
                offset += dash;
                return (
                  <circle
                    key={seg.label}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={-currentOffset}
                    strokeLinecap="butt"
                  />
                );
              })
            : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-black text-slate-900 dark:text-white">{centerValue}</span>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="w-full space-y-2.5">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
          return (
            <div key={seg.label} className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {seg.label}
                </span>
              </div>
              <span className="font-bold text-slate-900 dark:text-white">
                {seg.value} <span className="font-normal text-slate-500">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
