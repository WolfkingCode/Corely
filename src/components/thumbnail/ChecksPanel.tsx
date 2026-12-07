/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertTriangle, XCircle, Info, Wand2, MonitorPlay, X, Sun, Moon } from 'lucide-react';
import { CW, CH, Scene, TIMESTAMP_ZONE } from '../../lib/thumbnail/model';
import { AssetMap, renderToCanvas } from '../../lib/thumbnail/render';
import { CheckResult, Fix, FEED_SIZES, runChecks, Status } from '../../lib/thumbnail/analysis';
import type { ProjectMeta } from '../../lib/thumbnail/store';
import { Btn, Section, inputCls, statusStyle } from './ui';
import ColorCard from './ColorCard';

type Tx = (fa: string, en: string) => string;

// ---------- a thumbnail drawn at an exact on-screen size ----------

export function Preview({ scene, assets, tick, width, cover, className = '', badge = false }: { scene: Scene; assets: AssetMap; tick: number; width: number; cover?: 'bottom' | 'timestamp'; className?: string; badge?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round((width * 9) / 16);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(renderToCanvas(scene, assets, w, h), 0, 0);
    } catch {
      return;
    }
    if (cover === 'bottom') {
      ctx.fillStyle = 'rgba(110,110,110,0.92)';
      ctx.fillRect(0, h / 2, w, h / 2);
    }
    if (cover === 'timestamp') {
      const k = w / CW;
      ctx.fillStyle = 'rgba(239,68,68,0.28)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = Math.max(1, 2 * dpr);
      ctx.fillRect(TIMESTAMP_ZONE.x * k, TIMESTAMP_ZONE.y * k, TIMESTAMP_ZONE.w * k, TIMESTAMP_ZONE.h * k);
      ctx.strokeRect(TIMESTAMP_ZONE.x * k, TIMESTAMP_ZONE.y * k, TIMESTAMP_ZONE.w * k, TIMESTAMP_ZONE.h * k);
    }
  }, [scene, assets, tick, width, height, cover]);
  return (
    <div className={`relative shrink-0 overflow-hidden ${className}`} style={{ width, height }}>
      <canvas ref={ref} style={{ width, height, display: 'block' }} />
      {badge && <span className="absolute right-1 bottom-1 px-1 rounded bg-black/80 text-white text-[12px] font-semibold leading-[16px]" dir="ltr">12:34</span>}
    </div>
  );
}

const StatusIcon = ({ s, className = 'w-4 h-4' }: { s: Status; className?: string }) =>
  s === 'ok' ? <CheckCircle2 className={`${className} text-emerald-500`} /> : s === 'warn' ? <AlertTriangle className={`${className} text-amber-500`} /> : s === 'bad' ? <XCircle className={`${className} text-red-500`} /> : <Info className={`${className} text-sky-500`} />;

/** Widest preview that fits inside the 292px side panel without spilling out of its card. */
const MAX_FIT = 236;

const TITLES: Record<CheckResult['id'], [string, string]> = {
  bottom: ['۱. تست نیمه‌ی پایین', '1. Bottom-half test'],
  places: ['۲. تست توی جاهای مختلف', '2. Different places'],
  notitle: ['۳. تست بدون عنوان', '3. Without the title'],
  small: ['۴. تست سایز کوچیک', '4. Small-size test'],
  timestamp: ['۵. گوشه‌ی راست-پایین (مدت ویدیو)', '5. Bottom-right corner (video length)'],
  contrast: ['۶. خوانایی متن (کنتراست)', '6. Text readability (contrast)']
};
const STATUS_LABEL: Record<Status, [string, string]> = { ok: ['اوکی', 'OK'], warn: ['کمی مشکل', 'Minor issue'], bad: ['مشکل داره', 'Problem'], info: ['توجه', 'Note'] };

interface ChecksProps {
  tx: Tx;
  isEn: boolean;
  scene: Scene;
  assets: AssetMap;
  tick: number;
  meta: ProjectMeta;
  onMeta: (patch: Partial<ProjectMeta>) => void;
  onFix: (fix: Fix) => void;
  onOpenMockups: () => void;
}

export default function ChecksPanel({ tx, isEn, scene, assets, tick, meta, onMeta, onFix, onOpenMockups }: ChecksProps) {
  const deferred = useDeferredValue(scene);
  const results = useMemo(() => {
    try {
      return runChecks(deferred, assets, meta, isEn);
    } catch {
      return [] as CheckResult[];
    }
  }, [deferred, assets, tick, meta, isEn]);
  const counts = { ok: 0, warn: 0, bad: 0, info: 0 };
  results.forEach(r => counts[r.status]++);

  return (
    <div className="space-y-3">
      <Section title={tx('اطلاعات ویدیو (برای چک‌ها و ماکت‌ها)', 'Video info (for checks & mockups)')}>
        <input value={meta.title} onChange={e => onMeta({ title: e.target.value })} placeholder={tx('عنوان ویدیو', 'Video title')} className={`${inputCls} w-full`} dir="auto" />
        <div className="flex gap-2">
          <input value={meta.channel} onChange={e => onMeta({ channel: e.target.value })} placeholder={tx('اسم کانال', 'Channel name')} className={`${inputCls} flex-1 min-w-0`} dir="auto" />
          <input value={meta.niche} onChange={e => onMeta({ niche: e.target.value })} placeholder={tx('موضوع (مثلاً ماینکرافت)', 'Topic (e.g. Minecraft)')} className={`${inputCls} flex-1 min-w-0`} dir="auto" />
        </div>
        <input value={meta.message} onChange={e => onMeta({ message: e.target.value })} placeholder={tx('این تامنیل باید چی رو برسونه؟', 'What should this thumbnail say?')} className={`${inputCls} w-full`} dir="auto" />
      </Section>

      <div className="flex items-center gap-2 px-1">
        <span className="text-[11px] font-black text-[var(--text)]">{tx('نتیجه‌ی چک‌ها', 'Check results')}</span>
        <span className="ms-auto flex items-center gap-2 text-[11px] font-bold">
          {(['ok', 'warn', 'bad'] as Status[]).map(s => (
            <span key={s} className={`flex items-center gap-1 ${statusStyle[s].text}`}>
              <span className={`w-2 h-2 rounded-full ${statusStyle[s].dot}`} />
              {counts[s]}
            </span>
          ))}
        </span>
      </div>

      <Btn onClick={onOpenMockups} className="w-full !py-2.5 !bg-violet-600 !text-white !border-violet-600 hover:!bg-violet-500">
        <MonitorPlay className="w-4 h-4" />
        {tx('دیدن ماکت‌ها (هوم، کنار ویدیو، گوشی، کامپیوتر، تلویزیون)', 'View mockups (home, sidebar, phone, desktop, TV)')}
      </Btn>

      {results.map(r => (
        <div key={r.id} className={`rounded-2xl border p-3 space-y-2 ${statusStyle[r.status].bg} ${statusStyle[r.status].border}`} data-testid={`check-${r.id}`}>
          <div className="flex items-center gap-2">
            <StatusIcon s={r.status} />
            <span className="text-[12px] font-black text-[var(--text)]">{isEn ? TITLES[r.id][1] : TITLES[r.id][0]}</span>
            <span className={`ms-auto text-[10px] font-black ${statusStyle[r.status].text}`}>{isEn ? STATUS_LABEL[r.status][1] : STATUS_LABEL[r.status][0]}</span>
          </div>
          <p className="text-[11px] font-bold text-[var(--text2)]">{r.summary}</p>

          {r.id === 'bottom' && <Preview scene={deferred} assets={assets} tick={tick} width={240} cover="bottom" className="rounded-lg border border-[var(--border)]" />}
          {r.id === 'timestamp' && <Preview scene={deferred} assets={assets} tick={tick} width={240} cover="timestamp" badge className="rounded-lg border border-[var(--border)]" />}
          {r.id === 'notitle' && (
            <div className="flex items-end gap-2 flex-wrap">
              <Preview scene={deferred} assets={assets} tick={tick} width={240} badge className="rounded-lg border border-[var(--border)]" />
              <span className="text-[10px] text-[var(--text3)]">{tx('بدون عنوان', 'no title')}</span>
            </div>
          )}
          {r.id === 'small' && (
            <div className="flex items-end gap-3 flex-wrap">
              {FEED_SIZES.map(s => (
                <div key={s.id} className="space-y-1 max-w-full">
                  <Preview scene={deferred} assets={assets} tick={tick} width={Math.min(s.w, MAX_FIT)} className="rounded-md border border-[var(--border)]" />
                  <div className="text-[9px] text-[var(--text3)] max-w-[170px]">
                    {s.w}×{s.h} · {isEn ? s.en : s.fa}{s.w > MAX_FIT ? tx(' (برای جا شدن توی پنل کوچیک‌تر نشون داده شده)', ' (shown smaller to fit the panel)') : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          <ul className="space-y-1">
            {r.items.map((it, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11px] text-[var(--text)] leading-5">
                <span className="mt-1.5 shrink-0">
                  <span className={`block w-1.5 h-1.5 rounded-full ${statusStyle[it.status].dot}`} />
                </span>
                {it.text}
              </li>
            ))}
          </ul>

          {r.fixes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {r.fixes.map((f, i) => (
                <button key={i} type="button" onClick={() => onFix(f)} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-bold transition cursor-pointer" title={tx('اعمال این پیشنهاد (با آن‌دو برمی‌گرده)', 'Apply this suggestion (Undo works)')}>
                  <Wand2 className="w-3 h-3" />
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <p className="text-[10px] text-[var(--text3)] px-1">{tx('این چک‌ها قاعده‌محورن (جای لایه‌ها، اندازه و کنتراست). اینکه معنی تصویر می‌رسه یا نه رو در تب «هوش مصنوعی» می‌شه سنجید.', 'These checks are rule-based (layer positions, size, contrast). Whether the meaning lands can be tested in the AI tab.')}</p>
      <ColorCard tx={tx} isEn={isEn} scene={scene} assets={assets} tick={tick} meta={meta} />
    </div>
  );
}

// ---------- mockups: CSS replicas of YouTube places (not the real YouTube) ----------

type Theme = { bg: string; card: string; text: string; sub: string; chip: string };
const THEMES: Record<'dark' | 'light', Theme> = {
  dark: { bg: '#0f0f0f', card: '#181818', text: '#f1f1f1', sub: '#aaaaaa', chip: '#272727' },
  light: { bg: '#ffffff', card: '#f2f2f2', text: '#0f0f0f', sub: '#606060', chip: '#e5e5e5' }
};

function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span className="shrink-0 rounded-full flex items-center justify-center text-white font-black" style={{ width: size, height: size, background: 'linear-gradient(135deg,#4aa8ff,#2b6cff)', fontSize: size * 0.4 }}>
      {(name || '؟').trim().slice(0, 1)}
    </span>
  );
}

export function MockupsModal({ tx, isEn, scene, assets, tick, meta, onClose }: { tx: Tx; isEn: boolean; scene: Scene; assets: AssetMap; tick: number; meta: ProjectMeta; onClose: () => void }) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const th = THEMES[theme];
  const title = meta.title.trim() || tx('عنوان ویدیوی شما اینجا نمایش داده می‌شود؛ ببین کنار تامنیل چطور دیده می‌شه', 'Your video title shows here; see how it looks next to the thumbnail');
  const channel = meta.channel.trim() || tx('اسم کانال', 'Channel');
  const views = tx('۱۲ هزار بازدید • ۲ روز پیش', '12K views • 2 days ago');
  const P = (w: number, badge = true) => <Preview scene={scene} assets={assets} tick={tick} width={w} badge={badge} />;
  const clamp2: React.CSSProperties = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' };
  const cap = (fa: string, en: string) => <div className="text-[11px] font-black text-violet-300 mb-2">{isEn ? en : fa}</div>;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-[1100px] max-h-full flex flex-col rounded-3xl bg-[#14141c] border border-white/10 shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()} data-testid="mockups">
        <div className="flex items-center gap-3 px-5 py-3 border-b border-white/10">
          <MonitorPlay className="w-4 h-4 text-violet-300" />
          <span className="text-sm font-black text-white">{tx('ماکت‌ها', 'Mockups')}</span>
          <span className="text-[11px] text-white/50">{tx('ماکت‌های ساده‌ی داخل اپ؛ یوتیوب واقعی نیستن ولی اندازه‌ها تقریباً واقعی‌اند.', 'In-app CSS mockups, not the real YouTube; sizes are approximately real.')}</span>
          <div className="ms-auto flex items-center gap-2">
            <Btn onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {theme === 'dark' ? tx('حالت روشن', 'Light') : tx('حالت تیره', 'Dark')}
            </Btn>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-white/70 hover:bg-white/10 cursor-pointer" aria-label="close">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto p-5 space-y-8" style={{ background: th.bg, color: th.text }} dir={isEn ? 'ltr' : 'rtl'}>
          <div className="flex flex-wrap gap-8 items-start">
            <div>
              {cap('صفحه‌ی خانه‌ی یوتیوب (کامپیوتر)', 'YouTube home (desktop)')}
              <div style={{ width: 320 }}>
                <div className="shrink-0 rounded-xl overflow-hidden">{P(320)}</div>
                <div className="flex gap-3 mt-3">
                  <Avatar name={channel} />
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold leading-5" style={clamp2}>{title}</div>
                    <div className="text-[12px] mt-1" style={{ color: th.sub }}>{channel}</div>
                    <div className="text-[12px]" style={{ color: th.sub }}>{views}</div>
                  </div>
                </div>
              </div>
            </div>
            <div>
              {cap('پیشنهادی کنار ویدیو', 'Suggested sidebar')}
              <div className="flex gap-2" style={{ width: 360 }}>
                <div className="shrink-0 rounded-lg overflow-hidden">{P(168)}</div>
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold leading-5" style={clamp2}>{title}</div>
                  <div className="text-[12px] mt-1" style={{ color: th.sub }}>{channel}</div>
                  <div className="text-[12px]" style={{ color: th.sub }}>{views}</div>
                </div>
              </div>
            </div>
          </div>

          <div>
            {cap('نتایج جستجو (کامپیوتر)', 'Search results (desktop)')}
            <div className="flex gap-4" style={{ maxWidth: 720 }}>
              <div className="shrink-0 rounded-xl overflow-hidden">{P(360)}</div>
              <div className="min-w-0">
                <div className="text-[18px] leading-6" style={clamp2}>{title}</div>
                <div className="text-[12px] mt-1" style={{ color: th.sub }}>{views}</div>
                <div className="flex items-center gap-2 my-2">
                  <Avatar name={channel} size={24} />
                  <span className="text-[12px]" style={{ color: th.sub }}>{channel}</span>
                </div>
                <div className="text-[12px]" style={{ color: th.sub }}>{tx('توضیح کوتاه ویدیو اینجا نمایش داده می‌شود…', 'A short video description shows here…')}</div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-8 items-start">
            <div>
              {cap('گوشی', 'Phone')}
              <div className="rounded-[32px] border-[6px] border-[#2a2a2a] overflow-hidden" style={{ width: 402, background: th.bg }}>
                <div className="h-6 flex items-center justify-center"><span className="w-16 h-1.5 rounded-full" style={{ background: th.chip }} /></div>
                {P(390)}
                <div className="flex gap-3 p-3">
                  <Avatar name={channel} />
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold leading-5" style={clamp2}>{title}</div>
                    <div className="text-[12px] mt-1" style={{ color: th.sub }}>{channel} • {views}</div>
                  </div>
                </div>
                <div className="flex gap-2 px-3 pb-4">
                  <div className="shrink-0 rounded-lg overflow-hidden">{P(150)}</div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold leading-5" style={clamp2}>{title}</div>
                    <div className="text-[11px] mt-1" style={{ color: th.sub }}>{channel}</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex-1 min-w-[520px]">
              {cap('تلویزیون (نصف اندازه‌ی واقعی)', 'TV (half real size)')}
              <div className="rounded-2xl border-[8px] border-[#222] p-4" style={{ background: theme === 'dark' ? '#0b0b0b' : '#eaeaea' }}>
                <div className="flex gap-3">
                  {[0, 1, 2].map(i => (
                    <div key={i} className="min-w-0" style={{ opacity: i === 0 ? 1 : 0.55, transform: i === 0 ? 'scale(1.06)' : undefined, transformOrigin: 'center' }}>
                      <div className="rounded-lg overflow-hidden ring-2 ring-white/20">{P(200)}</div>
                      <div className="text-[12px] font-semibold mt-1.5 leading-4" style={{ ...clamp2, width: 200 }}>{title}</div>
                      <div className="text-[10px]" style={{ color: th.sub }}>{channel}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div>
            {cap('بدون عنوان (فقط تامنیل در سایز کوچیک)', 'Without title (only the thumbnail, small)')}
            <div className="flex items-end gap-4">{[120, 168, 240].map(w => <div key={w} className="rounded-md overflow-hidden">{P(w, false)}</div>)}</div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export { CH };
