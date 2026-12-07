/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Sparkles, Loader2, Eye, EyeOff, PanelBottomClose, Type, AlertCircle, CheckCircle2, XCircle, Wand2, Download, GitCompare } from 'lucide-react';
import { CW, CH, Scene } from '../../lib/thumbnail/model';
import { AssetMap, renderToCanvas } from '../../lib/thumbnail/render';
import type { ProjectMeta } from '../../lib/thumbnail/store';
import { AI_CANVAS, BlindResult, Critique, aiAvailable, aiBlindTest, aiConfigured, aiCritique, aiFixesRaw, aiTextIdeas, parseJson, toAiImage } from '../../lib/thumbnail/ai';
import { AiFix, describeFix, sceneForAi, validateFixes } from '../../lib/thumbnail/fixes';
import { Btn, Section } from './ui';

type Tx = (fa: string, en: string) => string;
type Kind = 'critique' | 'notitle' | 'bottom' | 'ideas' | 'fix';

interface FixResult {
  summary: string;
  lines: string[];
  rejected: number;
  versionName: string;
}

const SCORE_LABELS: [keyof NonNullable<Critique['scores']>, string, string][] = [
  ['clarity', 'وضوح پیام', 'Clarity'],
  ['emotion', 'احساس', 'Emotion'],
  ['contrast', 'کنتراست', 'Contrast'],
  ['curiosity', 'کنجکاوی', 'Curiosity'],
  ['branding', 'برند', 'Branding']
];

export default function AiTab({ tx, isEn, scene, assets, meta, onAddText, onApplyFixes, onExport, onOpenVersions }: {
  tx: Tx;
  isEn: boolean;
  scene: Scene;
  assets: AssetMap;
  meta: ProjectMeta;
  onAddText: (text: string) => void;
  /** Applies the fixes as a NEW version (the old one stays as it was). Resolves to how many changed something. */
  onApplyFixes: (fixes: AiFix[]) => Promise<{ applied: number; versionName: string }>;
  onExport: () => void;
  onOpenVersions: () => void;
}) {
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState('');
  const [critique, setCritique] = useState<Critique | null>(null);
  const [blind, setBlind] = useState<{ notitle?: BlindResult; bottom?: BlindResult }>({});
  const [ideas, setIdeas] = useState<string[]>([]);
  const [fixResult, setFixResult] = useState<FixResult | null>(null);
  const [note, setNote] = useState('');

  const ready = aiAvailable() && aiConfigured();
  const finalImg = useMemo(() => {
    if (!fixResult) return '';
    try {
      return renderToCanvas(scene, assets, 640, 360).toDataURL('image/jpeg', 0.85);
    } catch {
      return '';
    }
  }, [fixResult, scene, assets]);
  const canvas = () => renderToCanvas(scene, assets, CW, CH);

  const run = async (kind: Kind) => {
    setBusy(kind);
    setError('');
    setNote('');
    try {
      if (kind === 'fix') {
        const raw = await aiFixesRaw(toAiImage(canvas()), meta, sceneForAi(scene));
        const parsed = validateFixes(parseJson<unknown>(raw), scene);
        if (!parsed) throw new Error(tx('جواب هوش مصنوعی به شکل لیست اصلاحات قابل اجرا نبود؛ هیچ تغییری اعمال نشد. دوباره امتحان کن.', 'The AI answer was not a usable list of fixes; nothing was changed. Try again.'));
        if (parsed.fixes.length === 0) {
          setFixResult(null);
          setNote(parsed.rejected > 0 ? tx(`هوش مصنوعی ${parsed.rejected} دستور داد ولی هیچ‌کدوم معتبر نبود؛ هیچ تغییری اعمال نشد.`, `The AI sent ${parsed.rejected} command(s) but none was valid; nothing was changed.`) : parsed.summary || tx('هوش مصنوعی اصلاحی پیشنهاد نکرد؛ چیزی عوض نشد.', 'The AI suggested no fixes; nothing was changed.'));
          return;
        }
        const lines = parsed.fixes.map(f => describeFix(f, scene, tx));
        const out = await onApplyFixes(parsed.fixes);
        if (out.applied === 0) throw new Error(tx('هیچ‌کدوم از اصلاحات اجرا نشد؛ چیزی عوض نشد.', 'None of the fixes could be applied; nothing was changed.'));
        setFixResult({ summary: parsed.summary, lines, rejected: parsed.rejected, versionName: out.versionName });
      } else if (kind === 'critique') {
        const r = await aiCritique(toAiImage(canvas()), meta);
        if (!r) throw new Error(tx('جواب هوش مصنوعی قابل خوندن نبود؛ دوباره امتحان کن.', 'The AI answer could not be read; try again.'));
        setCritique(r);
      } else if (kind === 'notitle' || kind === 'bottom') {
        const r = await aiBlindTest(toAiImage(canvas(), kind === 'bottom'), meta, kind);
        if (!r) throw new Error(tx('جواب هوش مصنوعی قابل خوندن نبود؛ دوباره امتحان کن.', 'The AI answer could not be read; try again.'));
        setBlind(b => ({ ...b, [kind]: r }));
      } else {
        const list = await aiTextIdeas(meta, toAiImage(canvas()));
        if (!list.length) throw new Error(tx('ایده‌ای برنگشت؛ دوباره امتحان کن.', 'No ideas came back; try again.'));
        setIdeas(list);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const Blind = ({ r }: { r?: BlindResult }) =>
    r ? (
      <div className={`rounded-xl border p-2.5 space-y-1 text-[11px] leading-5 ${r.works ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
        <div className="flex items-center gap-1.5 font-black text-[var(--text)]">
          {r.works ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <XCircle className="w-4 h-4 text-red-500" />}
          {r.works ? tx('پیام می‌رسه', 'The message lands') : tx('پیام نمی‌رسه', 'The message does not land')}
        </div>
        {r.guess && <p className="text-[var(--text)]">{tx('حدس هوش مصنوعی: ', 'AI guess: ')}{r.guess}</p>}
        {r.why && <p className="text-[var(--text2)]">{r.why}</p>}
        {r.fix && <p className="text-violet-400 font-bold">{tx('پیشنهاد: ', 'Suggestion: ')}{r.fix}</p>}
      </div>
    ) : null;

  const Btn2 = ({ kind, icon, label }: { kind: Kind; icon: React.ReactNode; label: string }) => (
    <Btn onClick={() => run(kind)} disabled={!ready || busy !== null} className="w-full !justify-start !py-2">
      {busy === kind ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : icon}
      {label}
    </Btn>
  );

  return (
    <div className="space-y-3">
      {!ready && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-5 text-[var(--text)] flex gap-2">
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>
            {aiAvailable()
              ? tx('اول کلید هوش مصنوعی رو توی «تنظیمات ← دستیار هوشمند» وارد کن. همون کلید دستیار هوشمند اینجا هم کار می‌کنه.', 'Add your AI key in Settings › AI Assistant first. The same key works here.')
              : tx('هوش مصنوعی فقط توی نسخه‌ی دسکتاپ کار می‌کنه.', 'The AI works only in the desktop app.')}
          </span>
        </div>
      )}
      <Section title={tx('بررسی با هوش مصنوعی', 'AI review')}>
        <p className="text-[10px] text-[var(--text3)] leading-4">
          {tx('هر دکمه یه درخواست می‌فرسته و از لیمیت کلیدت مصرف می‌کنه. تصویر کوچیک‌شده‌ی تامنیل به سرویس هوش مصنوعی فرستاده می‌شه. بهتره «اطلاعات ویدیو» رو توی تب چک پر کرده باشی.', 'Each button sends one request and uses your key limit. A reduced picture of the thumbnail is sent to the AI service. Fill in the video info on the Checks tab first.')}
        </p>
        <Btn2 kind="critique" icon={<Sparkles className="w-3.5 h-3.5" />} label={tx('نقد کلی و امتیاز', 'Overall critique & scores')} />
        <Btn2 kind="notitle" icon={<EyeOff className="w-3.5 h-3.5" />} label={tx('تست بدون عنوان (AI)', 'No-title test (AI)')} />
        <Btn2 kind="bottom" icon={<PanelBottomClose className="w-3.5 h-3.5" />} label={tx('تست نیمه‌ی پایین (AI)', 'Bottom-half test (AI)')} />
        <Btn2 kind="ideas" icon={<Type className="w-3.5 h-3.5" />} label={tx('ایده‌ی متن برای تامنیل', 'Text ideas')} />
        {error && <p className="text-[11px] text-red-400 leading-5">{error}</p>}
        {note && <p className="text-[11px] text-amber-500 leading-5">{note}</p>}
      </Section>

      <Section title={tx('اصلاح خودکار', 'Auto-fix')}>
        <p className="text-[10px] text-[var(--text3)] leading-4">
          {tx('هوش مصنوعی یه لیست اصلاح دقیق (جابه‌جایی، اندازه، رنگ، متن، حذف، اضافه کردن) می‌ده و برنامه اعمالشون می‌کنه. نتیجه یه نسخه‌ی جدید می‌شه و نسخه‌ی فعلی همین‌طور سالم می‌مونه؛ با آن‌دو هم برمی‌گرده.', 'The AI returns an exact list of fixes (move, resize, recolour, text, delete, add) and the app applies them. The result becomes a new version; the current one stays untouched; Undo works too.')}
        </p>
        <Btn2 kind="fix" icon={<Wand2 className="w-3.5 h-3.5" />} label={tx('اعمال پیشنهادها', 'Apply suggestions')} />
        {fixResult && (
          <div className="space-y-2" data-testid="fix-result">
            {fixResult.summary && <p className="text-[11px] text-[var(--text)] leading-5">{fixResult.summary}</p>}
            <ul className="space-y-1">
              {fixResult.lines.map((l, i) => (
                <li key={i} className="text-[11px] text-[var(--text2)] leading-5 flex gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  {l}
                </li>
              ))}
            </ul>
            {fixResult.rejected > 0 && <p className="text-[10px] text-amber-500">{tx(`${fixResult.rejected} دستور نامعتبر بود و نادیده گرفته شد.`, `${fixResult.rejected} invalid command(s) were ignored.`)}</p>}
            {finalImg && <img src={finalImg} alt="" className="w-full rounded-lg border border-[var(--border)]" style={{ aspectRatio: '16 / 9' }} />}
            <div className="flex gap-1.5">
              <Btn onClick={onExport} className="flex-1 !bg-violet-600 !text-white !border-violet-600">
                <Download className="w-3.5 h-3.5" />
                {tx('خروجی PNG', 'Export PNG')}
              </Btn>
              <Btn onClick={onOpenVersions} className="flex-1" title={fixResult.versionName}>
                <GitCompare className="w-3.5 h-3.5" />
                {tx('قبل / بعد', 'Before / after')}
              </Btn>
            </div>
          </div>
        )}
      </Section>

      {critique && (
        <Section title={tx('نقد هوش مصنوعی', 'AI critique')}>
          {critique.message && (
            <p className="text-[11px] text-[var(--text)] leading-5 flex gap-1.5">
              <Eye className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
              {critique.message}
            </p>
          )}
          {critique.scores && (
            <div className="space-y-1.5">
              {SCORE_LABELS.map(([k, fa, en]) => {
                const v = Math.max(0, Math.min(10, Number(critique.scores?.[k] ?? 0)));
                return (
                  <div key={k} className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 text-[var(--text2)] font-bold">{isEn ? en : fa}</span>
                    <div className="flex-1 h-2 rounded-full bg-[var(--input-bg)] overflow-hidden">
                      <div className={`h-full rounded-full ${v >= 7 ? 'bg-emerald-500' : v >= 5 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${v * 10}%` }} />
                    </div>
                    <span className="w-6 text-center font-black text-[var(--text)]">{v}</span>
                  </div>
                );
              })}
            </div>
          )}
          {([['strengths', 'نقطه‌های قوت', 'Strengths'], ['problems', 'مشکل‌ها', 'Problems'], ['suggestions', 'پیشنهادها', 'Suggestions']] as const).map(([k, fa, en]) =>
            critique[k] && critique[k]!.length ? (
              <div key={k}>
                <div className="text-[11px] font-black text-[var(--text)] mb-1">{isEn ? en : fa}</div>
                <ul className="space-y-1">
                  {critique[k]!.map((x, i) => (
                    <li key={i} className="text-[11px] text-[var(--text2)] leading-5 flex gap-1.5">
                      <span className="mt-2 w-1 h-1 rounded-full bg-violet-400 shrink-0" />
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null
          )}
        </Section>
      )}

      {(blind.notitle || blind.bottom) && (
        <Section title={tx('نتیجه‌ی تست‌های AI', 'AI test results')}>
          {blind.notitle && (
            <>
              <div className="text-[11px] font-black text-[var(--text)]">{tx('بدون عنوان', 'Without title')}</div>
              <Blind r={blind.notitle} />
            </>
          )}
          {blind.bottom && (
            <>
              <div className="text-[11px] font-black text-[var(--text)]">{tx('نیمه‌ی پایین پوشیده', 'Bottom half covered')}</div>
              <Blind r={blind.bottom} />
            </>
          )}
        </Section>
      )}

      {ideas.length > 0 && (
        <Section title={tx('ایده‌های متن (کلیک = اضافه به بوم)', 'Text ideas (click = add)')}>
          <div className="flex flex-wrap gap-1.5">
            {ideas.map((t, i) => (
              <button key={i} type="button" onClick={() => onAddText(t)} className="px-2.5 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-600 hover:text-white text-violet-300 text-[12px] font-bold transition cursor-pointer">
                {t}
              </button>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

export { AI_CANVAS, CH };
