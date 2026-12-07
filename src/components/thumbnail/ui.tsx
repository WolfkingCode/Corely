/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { parseColor } from '../../lib/thumbnail/analysis';

export const inputCls =
  'px-2 py-1.5 rounded-lg bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--text)] text-xs focus:outline-none focus:border-violet-500 transition';

export function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] p-3 space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-black text-[var(--text)]">{title}</span>
        <span className="ms-auto">{right}</span>
      </div>
      {children}
    </div>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 min-h-[28px]">
      <span className="w-20 shrink-0 text-[11px] font-bold text-[var(--text2)]">{label}</span>
      <div className="flex-1 min-w-0 flex items-center gap-2">{children}</div>
    </div>
  );
}

export function Num({ label, value, min, max, step = 1, onChange, unit }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <Row label={label}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={e => onChange(Number(e.target.value))}
        className="flex-1 min-w-0 accent-violet-500 cursor-pointer"
      />
      <input
        type="number"
        dir="ltr"
        value={Math.round(value * 100) / 100}
        step={step}
        onChange={e => {
          const v = Number(e.target.value);
          if (!Number.isNaN(v)) onChange(v);
        }}
        className={`${inputCls} w-16 text-center`}
      />
      {unit && <span className="text-[10px] text-[var(--text3)]">{unit}</span>}
    </Row>
  );
}

const toHex = (c: string) => {
  const p = parseColor(c);
  const h = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${h(p.r)}${h(p.g)}${h(p.b)}`;
};

export function ColorPick({ label, value, onChange, alpha }: { label: string; value: string; onChange: (v: string) => void; alpha?: boolean }) {
  const p = parseColor(value || '#000000');
  const hex = toHex(value || '#000000');
  const emit = (h: string, a: number) => {
    if (!alpha || a >= 0.999) return onChange(h);
    const q = parseColor(h);
    onChange(`rgba(${q.r},${q.g},${q.b},${Math.round(a * 100) / 100})`);
  };
  return (
    <Row label={label}>
      <input type="color" value={hex} onChange={e => emit(e.target.value, alpha ? p.a : 1)} className="w-8 h-7 rounded-md border border-[var(--input-border)] bg-transparent cursor-pointer p-0" />
      <input type="text" dir="ltr" value={hex} onChange={e => /^#[0-9a-f]{6}$/i.test(e.target.value) && emit(e.target.value, alpha ? p.a : 1)} className={`${inputCls} w-20 text-center`} />
      {alpha && (
        <input type="range" min={0} max={1} step={0.05} value={p.a} onChange={e => emit(hex, Number(e.target.value))} className="flex-1 min-w-0 accent-violet-500 cursor-pointer" title="شفافیت / Opacity" />
      )}
    </Row>
  );
}

export function Seg<T extends string | number>({ options, value, onChange }: { options: { v: T; label: React.ReactNode; title?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-[var(--input-bg)] border border-[var(--input-border)] max-w-full">
      {options.map(o => (
        <button
          key={String(o.v)}
          type="button"
          title={o.title}
          onClick={() => onChange(o.v)}
          className={`px-2 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${value === o.v ? 'bg-violet-600 text-white' : 'text-[var(--text2)] hover:text-violet-500'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Btn({ children, onClick, active, disabled, title, className = '' }: { children: React.ReactNode; onClick?: () => void; active?: boolean; disabled?: boolean; title?: string; className?: string }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer disabled:opacity-40 disabled:cursor-default ${
        active ? 'bg-violet-600 text-white border-violet-600' : 'bg-[var(--input-bg)] text-[var(--text2)] border-[var(--input-border)] hover:text-violet-500 hover:border-violet-500/50'
      } ${className}`}
    >
      {children}
    </button>
  );
}

export const statusStyle = {
  ok: { dot: 'bg-emerald-500', text: 'text-emerald-500', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30' },
  warn: { dot: 'bg-amber-500', text: 'text-amber-500', bg: 'bg-amber-500/10', border: 'border-amber-500/30' },
  bad: { dot: 'bg-red-500', text: 'text-red-500', bg: 'bg-red-500/10', border: 'border-red-500/30' },
  info: { dot: 'bg-sky-500', text: 'text-sky-500', bg: 'bg-sky-500/10', border: 'border-sky-500/30' }
} as const;
