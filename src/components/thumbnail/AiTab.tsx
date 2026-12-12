/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import { Sparkles, Loader2, Eye, EyeOff, PanelBottomClose, Type, AlertCircle, CheckCircle2, XCircle, Wand2, Download, GitCompare, Copy, Check, Hammer } from 'lucide-react';
import { CW, CH, Scene } from '../../lib/thumbnail/model';
import { AssetMap, renderToCanvas } from '../../lib/thumbnail/render';
import type { ProjectMeta } from '../../lib/thumbnail/store';
import { AI_CANVAS, BlindResult, Critique, aiAvailable, aiBlindTest, aiConfigured, aiCritique, aiFixesFromCritique, aiFixesRaw, aiTextIdeas, parseJson, toAiImage } from '../../lib/thumbnail/ai';
import { isFlatImportScene } from '../../lib/thumbnail/analysis';
import { AiFix, describeFix, sceneForAi, validateFixes } from '../../lib/thumbnail/fixes';
import { Btn, Section } from './ui';

type Tx = (fa: string, en: string) => string;
type Kind = 'critique' | 'notitle' | 'bottom' | 'ideas' | 'fix' | 'build';

/** An AI answer that takes longer than this is given up on (the button is released and the user can try again). */
const AI_TIMEOUT_MS = 90_000;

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

export default function AiTab({ tx, isEn, scene, assets, meta, onAddText, onApplyFixes, onExport, hasSnapshot, onRevertAi }: {
  tx: Tx;
  isEn: boolean;
  scene: Scene;
  assets: AssetMap;
  meta: ProjectMeta;
  onAddText: (text: string) => void;
  /** Applies the fixes inside the current project (the scene before them is kept so "revert AI" works). Resolves to how many changed something. */
  onApplyFixes: (fixes: AiFix[]) => Promise<{ applied: number; versionName: string }>;
  onExport: () => void;
  /** True while there is a scene saved from right before the last AI change. */
  hasSnapshot: boolean;
  onRevertAi: () => void;
}) {
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState('');
  const [critique, setCritique] = useState<Critique | null>(null);
  const [blind, setBlind] = useState<{ notitle?: BlindResult; bottom?: BlindResult }>({});
  const [ideas, setIdeas] = useState<string[]>([]);
  const [fixResult, setFixResult] = useState<FixResult | null>(null);
  const [note, setNote] = useState('');
  const [notitleFlat, setNotitleFlat] = useState(false);
  const [flatFixNote, setFlatFixNote] = useState(false);
  const [lastFix, setLastFix] = useState<'fix' | 'build'>('fix');
  const [copied, setCopied] = useState(false);
  const flat = isFlatImportScene(scene);
  const runId = useRef(0);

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

  /** Each branch does the slow AI call and returns a function that stores the result; it only runs if the call finished in time. */
  const work = async (kind: Kind): Promise<() => Promise<void> | void> => {
    if (kind === 'fix' || kind === 'build') {
      const raw = kind === 'build' && critique
        ? await aiFixesFromCritique(toAiImage(canvas()), meta, sceneForAi(scene), critique, flat)
        : await aiFixesRaw(toAiImage(canvas()), meta, sceneForAi(scene), flat);
      return async () => {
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
        setLastFix(kind);
        setFixResult({ summary: parsed.summary, lines, rejected: parsed.rejected, versionName: out.versionName });
      };
    }
    if (kind === 'critique') {
      const r = await aiCritique(toAiImage(canvas()), meta, flat);
      return () => {
        if (!r) throw new Error(tx('جواب هوش مصنوعی قابل خوندن نبود؛ دوباره امتحان کن.', 'The AI answer could not be read; try again.'));
        setCritique(r);
      };
    }
    if (kind === 'notitle' || kind === 'bottom') {
      const r = await aiBlindTest(toAiImage(canvas(), kind === 'bottom'), meta, kind, flat);
      return () => {
        if (!r) throw new Error(tx('جواب هوش مصنوعی قابل خوندن نبود؛ دوباره امتحان کن.', 'The AI answer could not be read; try again.'));
        if (kind === 'notitle') setNotitleFlat(flat);
        setBlind(b => ({ ...b, [kind]: r }));
      };
    }
    const list = await aiTextIdeas(meta, toAiImage(canvas()));
    return () => {
      if (!list.length) throw new Error(tx('ایده‌ای برنگشت؛ دوباره امتحان کن.', 'No ideas came back; try again.'));
      setIdeas(list);
    };
  };

  const run = async (kind: Kind) => {
    const my = ++runId.current;
    setBusy(kind);
    setError('');
    setNote('');
    if (kind === 'fix' || kind === 'build') setFlatFixNote(flat);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), AI_TIMEOUT_MS);
      });
      const store = await Promise.race([work(kind), timeout]);
      await store();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === 'timeout' ? tx('پاسخ خیلی طول کشید؛ دوباره امتحان کن.', 'The answer took too long; try again.') : msg);
    } finally {
      if (timer) clearTimeout(timer);
      if (runId.current === my) setBusy(null);
    }
  };

  const critiqueText = (c: Critique) => {
    const out: string[] = [];
    if (c.message) out.push(c.message);
    if (c.scores) out.push(SCORE_LABELS.map(([k, fa, en]) => `${isEn ? en : fa}: ${Math.max(0, Math.min(10, Number(c.scores?.[k] ?? 0)))}/10`).join('\n'));
    ([['strengths', 'نقطه‌های قوت', 'Strengths'], ['problems', 'مشکل‌ها', 'Problems'], ['suggestions', 'پیشنهادها', 'Suggestions']] as const).forEach(([k, fa, en]) => {
      const list = c[k];
      if (list && list.length) out.push(`${isEn ? en : fa}:\n${list.map(x => `- ${x}`).join('\n')}`);
    });
    return out.join('\n\n');
  };
  const copyCritique = async () => {
    if (!critique) return;
    try {
      await navigator.clipboard.writeText(critiqueText(critique));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError(tx('کپی نشد؛ متن رو با ماوس انتخاب و کپی کن.', 'Copy failed; select the text with the mouse and copy it.'));
    }
  };

  const waiting = busy !== null ? <p className="text-[11px] text-[var(--text3)] leading-5">{tx('در حال بررسی… معمولاً چند ثانیه طول می‌کشه', 'Working… usually takes a few seconds')}</p> : null;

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
        {busy !== null && busy !== 'fix' && busy !== 'build' && waiting}
        {error && <p className="text-[11px] text-red-400 leading-5">{error}</p>}
        {note && <p className="text-[11px] text-amber-500 leading-5">{note}</p>}
      </Section>

      <Section title={tx('اصلاح خودکار', 'Auto-fix')}>
        <p className="text-[10px] text-[var(--text3)] leading-4">
          {tx('هوش مصنوعی یه لیست اصلاح دقیق (جابه‌جایی، اندازه، رنگ، متن، حذف، اضافه کردن) می‌ده و برنامه اعمالشون می‌کنه. تغییرها داخل همین پروژه اعمال می‌شن (نسخه‌ی جدید ساخته نمی‌شه). با دکمه‌ی «برگردون به قبل از AI» زیر بوم یا با آن‌دو برمی‌گردن.', 'The AI returns an exact list of fixes (move, resize, recolour, text, delete, add) and the app applies them. The changes are applied inside this same project (no new version). Use the "Revert AI change" button under the canvas, or Undo.')}
        </p>
        <Btn2 kind="fix" icon={<Wand2 className="w-3.5 h-3.5" />} label={tx('اعمال پیشنهادها', 'Apply suggestions')} />
        {(busy === 'fix' || busy === 'build') && waiting}
        {flat && flatFixNote && <p className="text-[11px] text-amber-500 leading-5">{tx('متن داخل تصویر قابل ویرایش نیست؛ فقط می‌تونی روش لایه‌ی جدید بذاری.', 'Text inside the picture cannot be edited; you can only add new layers on top of it.')}</p>}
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
              <Btn onClick={onRevertAi} disabled={!hasSnapshot} className="flex-1" title={tx('همه‌ی تغییرهای AI رو برمی‌گردونه', 'Undoes the AI changes')}>
                <GitCompare className="w-3.5 h-3.5" />
                {tx('برگردون به قبل از AI', 'Revert AI change')}
              </Btn>
            </div>
          </div>
        )}
      </Section>

      {critique && (
        <Section
          title={tx('نقد هوش مصنوعی', 'AI critique')}
          right={
            <button type="button" onClick={copyCritique} className="flex items-center gap-1 text-[11px] font-bold text-[var(--text3)] hover:text-violet-500 cursor-pointer">
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? tx('کپی شد', 'Copied') : tx('کپی نقد', 'Copy critique')}
            </button>
          }
        >
          <div className="selectable space-y-2.5">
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
          </div>
          <Btn onClick={() => run('build')} disabled={!ready || busy !== null || !critique} className="w-full !justify-start !py-2">
            {busy === 'build' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Hammer className="w-3.5 h-3.5" />}
            {tx('ساختن تامنیل بر اساس این نقد', 'Build a thumbnail from this critique')}
          </Btn>
          {fixResult && lastFix === 'build' && <p className="text-[10px] text-[var(--text3)] leading-4">{tx('تغییرها داخل همین پروژه اعمال شد؛ جزئیات توی بخش «اصلاح خودکار» بالاست.', 'The changes were applied in this project; details are in the Auto-fix section above.')}</p>}
        </Section>
      )}

      {(blind.notitle || blind.bottom) && (
        <Section title={tx('نتیجه‌ی تست‌های AI', 'AI test results')}>
          <div className="selectable space-y-2.5">
          {blind.notitle && (
            <>
              <div className="text-[11px] font-black text-[var(--text)]">{notitleFlat ? tx('تست بدون عنوان (فقط تصویر، بدون توجه به متن)', 'No-title test (picture only, text ignored)') : tx('بدون عنوان', 'Without title')}</div>
              <Blind r={blind.notitle} />
            </>
          )}
          {blind.bottom && (
            <>
              <div className="text-[11px] font-black text-[var(--text)]">{tx('نیمه‌ی پایین پوشیده', 'Bottom half covered')}</div>
              <Blind r={blind.bottom} />
            </>
          )}
          </div>
        </Section>
      )}

      {ideas.length > 0 && (
        <Section title={tx('ایده‌های متن (کلیک = اضافه به بوم)', 'Text ideas (click = add)')}>
          <div className="selectable flex flex-wrap gap-1.5">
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
