/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, ImageIcon } from 'lucide-react';
import { Branding, THUMB_SETTINGS_EVENT, emptyBranding, fileToLogoDataUrl, getAutosave, getBranding, setAutosave, setBranding } from '../../lib/thumbnail/branding';

/** Settings card of the Thumbnail Creator: channel branding + auto-save. Lives in Settings > General. */
export default function ThumbSettings({ isEn }: { isEn: boolean }) {
  const tx = (fa: string, en: string) => (isEn ? en : fa);
  const [b, setB] = useState<Branding>(() => getBranding());
  const [auto, setAuto] = useState<boolean>(() => getAutosave());
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => {
      setB(getBranding());
      setAuto(getAutosave());
    };
    window.addEventListener(THUMB_SETTINGS_EVENT, sync);
    return () => window.removeEventListener(THUMB_SETTINGS_EVENT, sync);
  }, []);

  const save = (next: Branding) => {
    setB(next);
    setErr(setBranding(next) ? '' : tx('ذخیره نشد (حافظه پره). لوگوی کوچیک‌تری امتحان کن.', 'Could not save (storage is full). Try a smaller logo.'));
  };
  const pickLogo = async (file?: File | null) => {
    if (!file) return;
    try {
      save({ ...b, logo: await fileToLogoDataUrl(file) });
    } catch {
      setErr(tx('این فایل به‌عنوان عکس خونده نشد.', 'This file could not be read as a picture.'));
    }
  };

  const inputCls = 'w-full px-3 py-2 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--text)] text-xs focus:outline-none focus:border-violet-500';
  return (
    <div className="p-4.5 sm:p-5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4 shadow-xs" data-testid="thumb-settings">
      <div>
        <div className="text-xs sm:text-sm font-bold text-[var(--text)] flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-violet-400" />
          {tx('تامنیل کریتور', 'Thumbnail Creator')}
        </div>
        <div className="text-[11px] text-[var(--text3)] mt-0.5">{tx('برندینگ چنل و ذخیره‌ی خودکار', 'Channel branding and auto-save')}</div>
      </div>

      <div className="space-y-3">
        <div className="text-[11px] font-black text-[var(--text)]">{tx('برندینگ چنل', 'Channel branding')}</div>
        <p className="text-[10px] text-[var(--text3)] leading-4">
          {tx('قالب‌های برندینگ (قاب حرفی و پاپیون) فقط بعد از پر کردن برندینگ (اسم یا لوگو) توی لیست قالب‌ها ظاهر می‌شن و از همین اطلاعات استفاده می‌کنن. تا برندینگ خالیه، فقط قالب‌های خنثی نشون داده می‌شن.', 'Branded templates (letter frames, bow-tie) appear in the template list only after you fill in the branding (name or logo), and they use this information. While it is empty, only the neutral templates are shown.')}
        </p>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-[var(--text2)]">{tx('نام چنل', 'Channel name')}</span>
          <input value={b.name} onChange={e => save({ ...b, name: e.target.value })} className={inputCls} dir="auto" placeholder={tx('مثلاً نام چنل من', 'e.g. My channel')} />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-[var(--text2)]">{tx('برچسب قسمت', 'Episode label')}</span>
          <input value={b.episodeLabel} onChange={e => save({ ...b, episodeLabel: e.target.value.slice(0, 12) })} className={`${inputCls} max-w-[160px]`} dir="auto" placeholder="#" />
          <span className="block text-[10px] text-[var(--text3)]">{tx('جلوی شماره‌ی قسمت می‌شینه؛ مثلاً # یا «قسمت »', 'Placed before the episode number, e.g. # or "Episode "')}</span>
        </label>
        <div className="space-y-1">
          <span className="text-[11px] font-bold text-[var(--text2)]">{tx('لوگو', 'Logo')}</span>
          <div className="flex items-center gap-3">
            <div className="w-16 h-16 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] flex items-center justify-center overflow-hidden">
              {b.logo ? <img src={b.logo} alt="" className="max-w-full max-h-full object-contain" /> : <ImageIcon className="w-6 h-6 text-[var(--text3)]" />}
            </div>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold cursor-pointer transition">
              <ImagePlus className="w-3.5 h-3.5" />
              {b.logo ? tx('عوض کردن لوگو', 'Change logo') : tx('آپلود لوگو', 'Upload logo')}
            </button>
            {b.logo && (
              <button type="button" onClick={() => save({ ...b, logo: '' })} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-500/40 text-red-400 hover:bg-red-500/10 text-[11px] font-bold cursor-pointer transition">
                <Trash2 className="w-3.5 h-3.5" />
                {tx('حذف', 'Remove')}
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </div>
        {(b.name || b.logo) && (
          <button type="button" onClick={() => save(emptyBranding())} className="text-[10px] text-[var(--text3)] hover:text-red-400 underline cursor-pointer">
            {tx('پاک کردن همه‌ی برندینگ', 'Clear all branding')}
          </button>
        )}
        {err && <p className="text-[11px] text-red-400">{err}</p>}
      </div>

      <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border)]">
        <div>
          <div className="text-[11px] font-black text-[var(--text)]">{tx('سیو خودکار', 'Auto-save')}</div>
          <div className="text-[10px] text-[var(--text3)] leading-4">{tx('هر تغییر تامنیل، چند لحظه بعد خودش ذخیره می‌شه. اگه خاموشش کنی باید با دکمه‌ی سیو ذخیره کنی و موقع بستن اپ ازت می‌پرسه.', 'Every change is saved a moment later. If off, save with the Save button; closing the app will ask you.')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={auto}
          onClick={() => {
            setAuto(!auto);
            setAutosave(!auto);
          }}
          className={`relative w-11 h-6 shrink-0 rounded-full transition cursor-pointer ${auto ? 'bg-green-500' : 'bg-gray-600'}`}
        >
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${auto ? 'start-[22px]' : 'start-0.5'}`} />
        </button>
      </div>
    </div>
  );
}
