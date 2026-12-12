/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, Sparkles, X } from 'lucide-react';

type Tx = (fa: string, en: string) => string;

const CHIPS: [string, string][] = [
  ['رنگ‌ها رو زنده‌تر کن', 'Make the colours more vivid'],
  ['پس‌زمینه رو تیره‌تر کن', 'Make the background darker'],
  ['نور عکس رو بیشتر کن', 'Add more light to the picture'],
  ['آسمون رو قرمز کن', 'Make the sky red']
];

/** Floating "AI" pill at the bottom of the canvas; opens a small chat bar that edits the picture. */
export default function AiEditBar({ tx, onSubmit }: { tx: Tx; onSubmit: (instruction: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const send = async (value: string) => {
    const v = value.trim();
    if (!v || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(v);
      if (alive.current) setText('');
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute right-3 bottom-3 z-10 flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-[13px] font-black shadow-xl cursor-pointer transition"
        title={tx('ادیت عکس با هوش مصنوعی', 'Edit the picture with AI')}
        data-testid="ai-edit-open"
      >
        <Sparkles className="w-4 h-4" />
        AI
      </button>
    );
  }

  return (
    <div className="absolute left-3 right-3 bottom-3 z-10 rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] shadow-2xl p-2.5 space-y-2" data-testid="ai-edit-bar">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
        <input
          autoFocus
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(text);
            }
          }}
          disabled={busy}
          dir="auto"
          placeholder={tx('به AI بگو چی رو تغییر بده… مثلاً: رنگ آسمون رو قرمز کن', 'Tell AI what to change… e.g. make the sky red')}
          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--text)] text-[13px] focus:outline-none focus:border-violet-500 disabled:opacity-60"
        />
        <button
          type="button"
          onClick={() => send(text)}
          disabled={busy || !text.trim()}
          className="w-9 h-9 shrink-0 rounded-full bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center cursor-pointer transition disabled:opacity-40 disabled:cursor-default"
          title={tx('ارسال (Enter)', 'Send (Enter)')}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={busy}
          className="w-9 h-9 shrink-0 rounded-full border border-[var(--input-border)] text-[var(--text2)] hover:text-violet-500 flex items-center justify-center cursor-pointer transition disabled:opacity-40 disabled:cursor-default"
          title={tx('بستن', 'Close')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {CHIPS.map(([fa, en]) => (
          <button
            key={fa}
            type="button"
            disabled={busy}
            onClick={() => {
              const v = tx(fa, en);
              setText(v);
              send(v);
            }}
            className="px-2.5 py-1 rounded-full bg-violet-500/15 hover:bg-violet-600 hover:text-white text-violet-300 text-[12px] font-bold cursor-pointer transition disabled:opacity-40 disabled:cursor-default"
          >
            {tx(fa, en)}
          </button>
        ))}
      </div>
      {busy && <p className="text-[12px] text-violet-300 font-bold">{tx('در حال ساخت…', 'Working…')}</p>}
      {error && <p className="text-[12px] text-red-400 leading-5 selectable">{error}</p>}
      <p className="text-[10px] text-[var(--text3)]">{tx('هر ارسال یه درخواست جداست و از لیمیت کلید هوش مصنوعیت مصرف می‌کنه.', 'Every send is a separate request and uses your AI key limit.')}</p>
    </div>
  );
}
