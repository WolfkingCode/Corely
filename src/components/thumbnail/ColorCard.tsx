/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useDeferredValue, useMemo, useState } from 'react';
import { Loader2, Palette, Sparkles, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { CW, CH, Scene } from '../../lib/thumbnail/model';
import { AssetMap, renderToCanvas } from '../../lib/thumbnail/render';
import { ColorReport, analyzeColors, colorNotes } from '../../lib/thumbnail/colors';
import { ColorAdvice, aiAvailable, aiColorScore, aiConfigured, toAiImage } from '../../lib/thumbnail/ai';
import type { ProjectMeta } from '../../lib/thumbnail/store';
import { Btn, Section, statusStyle } from './ui';

type Tx = (fa: string, en: string) => string;

function Donut({ palette }: { palette: ColorReport['palette'] }) {
  const R = 42;
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0 -rotate-90" role="img" aria-label="colors">
      <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(128,128,128,0.2)" strokeWidth="22" />
      {palette.map((p, i) => {
        const len = (p.pct / 100) * C;
        const el = <circle key={i} cx="60" cy="60" r={R} fill="none" stroke={p.hex} strokeWidth="22" strokeDasharray={`${Math.max(0, len - 1)} ${C}`} strokeDashoffset={-acc} />;
        acc += len;
        return el;
      })}
    </svg>
  );
}

/** Colour analysis of the thumbnail: main colours with their share, plain remarks, and an optional AI colour score. */
export default function ColorCard({ tx, isEn, scene, assets, tick, meta }: { tx: Tx; isEn: boolean; scene: Scene; assets: AssetMap; tick: number; meta: ProjectMeta }) {
  const deferred = useDeferredValue(scene);
  const report = useMemo<ColorReport | null>(() => {
    try {
      return analyzeColors(deferred, assets, isEn);
    } catch {
      return null;
    }
  }, [deferred, assets, tick, isEn]);
  const notes = useMemo(() => (report ? colorNotes(report, tx) : []), [report, tx]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [advice, setAdvice] = useState<ColorAdvice | null>(null);
  const ready = aiAvailable() && aiConfigured();

  const askAi = async () => {
    if (!report) return;
    setBusy(true);
    setErr('');
    try {
      const stats = tx(`اشباع میانگین ${Math.round(report.avgSaturation * 100)}٪، روشنایی میانگین ${Math.round(report.brightness * 100)}٪، کنتراست روشن/تیره ${report.spread}:۱.`, `Average saturation ${Math.round(report.avgSaturation * 100)}%, brightness ${Math.round(report.brightness * 100)}%, light/dark contrast ${report.spread}:1.`);
      const r = await aiColorScore(toAiImage(renderToCanvas(scene, assets, CW, CH)), meta, report.palette, stats);
      if (!r) throw new Error(tx('جواب هوش مصنوعی قابل خوندن نبود؛ دوباره امتحان کن.', 'The AI answer could not be read; try again.'));
      setAdvice(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const level = advice ? (advice.score >= 75 ? 'ok' : advice.score >= 50 ? 'warn' : 'bad') : null;
  const statusText = level === 'ok' ? tx('اوکی', 'OK') : level === 'warn' ? tx('کمی مشکل', 'Minor issue') : tx('مشکل داره', 'Problem');
  const Icon = level === 'ok' ? CheckCircle2 : level === 'warn' ? AlertTriangle : XCircle;

  return (
    <Section title={tx('تحلیل رنگ', 'Colour analysis')} right={<Palette className="w-3.5 h-3.5 text-violet-400" />}>
      {!report || report.palette.length === 0 ? (
        <p className="text-[11px] text-[var(--text3)]">{tx('هنوز چیزی برای تحلیل نیست.', 'Nothing to analyse yet.')}</p>
      ) : (
        <>
          <div className="flex items-center gap-3" data-testid="color-donut">
            <Donut palette={report.palette} />
            <ul className="flex-1 min-w-0 space-y-1">
              {report.palette.map((p, i) => (
                <li key={i} className="flex items-center gap-1.5 text-[11px]">
                  <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20" style={{ background: p.hex }} />
                  <span dir="ltr" className="text-[var(--text2)] font-mono text-[10px]">{p.hex}</span>
                  <span className="ms-auto font-black text-[var(--text)]">{p.pct}%</span>
                  {i === 0 && <span className="px-1.5 py-0.5 rounded-md bg-violet-500/20 text-violet-300 text-[9px] font-black">{tx('غالب', 'Dominant')}</span>}
                </li>
              ))}
            </ul>
          </div>
          <ul className="space-y-1">
            {notes.map((n, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11px] text-[var(--text)] leading-5">
                <span className="mt-1.5 shrink-0">
                  <span className={`block w-1.5 h-1.5 rounded-full ${statusStyle[n.tone].dot}`} />
                </span>
                {n.text}
              </li>
            ))}
          </ul>
        </>
      )}

      <Btn onClick={askAi} disabled={!ready || busy || !report || report.palette.length === 0} className="w-full !justify-start !py-2">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
        {tx('امتیاز رنگی با هوش مصنوعی', 'AI colour score')}
      </Btn>
      {!ready && <p className="text-[10px] text-[var(--text3)] leading-4">{tx('برای امتیاز هوش مصنوعی، کلید رو توی «تنظیمات ← دستیار هوشمند» بذار (فقط نسخه‌ی دسکتاپ).', 'For the AI score add your key in Settings › AI Assistant (desktop app only).')}</p>}
      {err && <p className="text-[11px] text-red-400 leading-5">{err}</p>}
      {advice && level && (
        <div className={`rounded-xl border p-2.5 space-y-2 ${statusStyle[level].bg} ${statusStyle[level].border}`} data-testid="color-score">
          <div className="flex items-center gap-2">
            <Icon className={`w-4 h-4 ${statusStyle[level].text}`} />
            <span className="text-[12px] font-black text-[var(--text)]">{tx('امتیاز رنگی', 'Colour score')}</span>
            <span className={`ms-auto text-[10px] font-black ${statusStyle[level].text}`}>{statusText}</span>
            <span className="text-sm font-black text-[var(--text)]" dir="ltr">{advice.score}/100</span>
          </div>
          {advice.summary && <p className="text-[11px] font-bold text-[var(--text2)] leading-5">{advice.summary}</p>}
          <ul className="space-y-1.5">
            {advice.suggestions.map((s, i) => (
              <li key={i} className="text-[11px] leading-5">
                <span className="text-[var(--text)] font-bold">{s.what}</span>
                {s.why && <span className="text-[var(--text3)]"> — {s.why}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}
