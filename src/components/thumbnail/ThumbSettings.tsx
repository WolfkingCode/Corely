/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { THUMB_SETTINGS_EVENT, getAutosave, setAutosave } from '../../lib/thumbnail/branding';

/** Settings card of the Thumbnail Creator: only auto-save. Lives in Settings > General. */
export default function ThumbSettings({ isEn }: { isEn: boolean }) {
  const tx = (fa: string, en: string) => (isEn ? en : fa);
  const [auto, setAuto] = useState<boolean>(() => getAutosave());

  useEffect(() => {
    const sync = () => setAuto(getAutosave());
    window.addEventListener(THUMB_SETTINGS_EVENT, sync);
    return () => window.removeEventListener(THUMB_SETTINGS_EVENT, sync);
  }, []);

  return (
    <div className="p-4.5 sm:p-5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4 shadow-xs" data-testid="thumb-settings">
      <div>
        <div className="text-xs sm:text-sm font-bold text-[var(--text)] flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-violet-400" />
          {tx('تامنیل کریتور', 'Thumbnail Creator')}
        </div>
        <div className="text-[11px] text-[var(--text3)] mt-0.5">{tx('ذخیره‌ی خودکار', 'Auto-save')}</div>
      </div>

      <div className="flex items-center justify-between gap-3">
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
