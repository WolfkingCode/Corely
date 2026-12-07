/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

type Tx = (fa: string, en: string) => string;
interface Step {
  target: string; // value of the data-tour attribute
  fa: string;
  en: string;
}

const STEPS: Step[] = [
  { target: 'canvas', fa: 'اینجا بوم توئه. عکس رو بکش و رها کن (یا Ctrl+V). لایه‌ها رو با ماوس جابه‌جا کن.', en: 'This is your canvas. Drop a picture (or Ctrl+V) and drag layers with the mouse.' },
  { target: 'add', fa: 'از اینجا عکس، متن، شکل و خط تقسیم اضافه کن.', en: 'Add pictures, text, shapes and dividers here.' },
  { target: 'layers', fa: 'همه‌ی لایه‌ها اینجاست؛ قفل، چشم، ترتیب و حذف.', en: 'All layers live here: lock, hide, reorder, delete.' },
  { target: 'templates', fa: 'قالب آماده انتخاب کن یا از بوم خالی شروع کن.', en: 'Pick a ready template or start from a blank canvas.' },
  { target: 'tab-checks', fa: 'چک تامنیل: ببین توی سایز کوچیک و جاهای مختلف یوتیوب خوانا هست یا نه (و ماکت‌ها).', en: 'Checks: see if it works at small sizes and in YouTube mockups.' },
  { target: 'export', fa: 'خروجی PNG با اندازه‌ی کامل ۱۲۸۰×۷۲۰.', en: 'Export a full-size 1280×720 PNG.' },
  { target: 'tab-ai', fa: 'تب هوش مصنوعی: نقد، امتیاز و اصلاح خودکار (به کلید هوش مصنوعی توی تنظیمات نیاز داره).', en: 'AI tab: critique, scores and auto-fixes (needs an AI key in Settings).' }
];

const rectOf = (target: string): DOMRect | null => {
  const el = document.querySelector(`[data-tour="${target}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
};

/** First-visit spotlight tour: everything is dimmed except the thing being explained. */
export default function Tour({ tx, isEn, onClose }: { tx: Tx; isEn: boolean; onClose: () => void }) {
  const steps = useMemo(() => STEPS.filter(s => !!rectOf(s.target)), []);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const step = steps[i];

  useLayoutEffect(() => {
    if (!step) return;
    const update = () => {
      setRect(rectOf(step.target));
      setVp({ w: window.innerWidth, h: window.innerHeight });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'Enter') (i >= steps.length - 1 ? onClose : () => setI(n => n + 1))();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [i, steps.length, onClose]);

  useEffect(() => {
    if (steps.length === 0) onClose();
  }, [steps.length, onClose]);
  if (!step || !rect) return null;

  const pad = 6;
  const hole = { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
  const CARD_W = 300;
  const CARD_H = 150;
  // below the target when there is room, otherwise above, otherwise beside it; always inside the window
  let top = hole.top + hole.height + 12;
  let left = hole.left + hole.width / 2 - CARD_W / 2;
  if (top + CARD_H > vp.h - 8) top = hole.top - CARD_H - 12;
  if (top < 8) {
    top = Math.max(8, Math.min(vp.h - CARD_H - 8, hole.top + hole.height / 2 - CARD_H / 2));
    left = hole.left > vp.w / 2 ? hole.left - CARD_W - 12 : hole.left + hole.width + 12;
  }
  left = Math.max(8, Math.min(vp.w - CARD_W - 8, left));
  const last = i >= steps.length - 1;

  return createPortal(
    <div className="fixed inset-0 z-[300]" data-testid="tour" dir={isEn ? 'ltr' : 'rtl'}>
      <div className="absolute inset-0" onClick={e => e.stopPropagation()} />
      <div className="absolute rounded-xl pointer-events-none transition-all duration-200" style={{ ...hole, boxShadow: '0 0 0 9999px rgba(5,6,12,0.72), 0 0 0 2px #8b5cf6' }} />
      <div className="absolute rounded-2xl bg-[#14141c] border border-violet-500/50 shadow-2xl p-4 space-y-3" style={{ top, left, width: CARD_W }} role="dialog">
        <p className="text-[12px] leading-6 text-white">{isEn ? step.en : step.fa}</p>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1" aria-label={`${i + 1}/${steps.length}`}>
            {steps.map((_, n) => (
              <span key={n} className={`h-1.5 rounded-full transition-all ${n === i ? 'w-4 bg-violet-400' : 'w-1.5 bg-white/25'}`} />
            ))}
          </div>
          <div className="ms-auto flex items-center gap-2">
            {!last && (
              <button type="button" onClick={onClose} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white/60 hover:text-white cursor-pointer">
                {tx('رد کردن', 'Skip')}
              </button>
            )}
            <button type="button" onClick={() => (last ? onClose() : setI(n => n + 1))} className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold cursor-pointer transition">
              {last ? tx('تمام', 'Done') : tx('بعدی', 'Next')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
