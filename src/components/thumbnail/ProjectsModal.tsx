/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Copy, Trash2, GitCompare, FolderOpen } from 'lucide-react';
import { ProjectRecord, listProjects } from '../../lib/thumbnail/store';
import { Btn } from './ui';

type Tx = (fa: string, en: string) => string;

export default function ProjectsModal({ tx, isEn, currentId, refreshKey, onClose, onOpen, onNew, onDuplicate, onDelete }: {
  tx: Tx;
  isEn: boolean;
  currentId: string;
  refreshKey: number;
  onClose: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [list, setList] = useState<ProjectRecord[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [armed, setArmed] = useState('');

  useEffect(() => {
    let alive = true;
    listProjects().then(l => alive && setList(l));
    return () => {
      alive = false;
    };
  }, [refreshKey]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : p.length >= 4 ? p : [...p, id]));
  const cmp = list.filter(p => picked.includes(p.id));
  const fmt = (t: number) => new Date(t).toLocaleString(isEn ? 'en-US' : 'fa-IR', { dateStyle: 'medium', timeStyle: 'short' });

  return createPortal(
    <div className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-[980px] max-h-full flex flex-col rounded-3xl bg-[#14141c] border border-white/10 shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()} data-testid="projects">
        <div className="flex items-center gap-3 px-5 py-3 border-b border-white/10">
          <FolderOpen className="w-4 h-4 text-violet-300" />
          <span className="text-sm font-black text-white">{tx('نسخه‌ها و پروژه‌ها', 'Versions & projects')}</span>
          <div className="ms-auto flex items-center gap-2">
            <Btn onClick={onNew}>
              <Plus className="w-3.5 h-3.5" />
              {tx('پروژه‌ی جدید', 'New project')}
            </Btn>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-white/70 hover:bg-white/10 cursor-pointer" aria-label="close">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto p-5 space-y-5">
          <p className="text-[11px] text-white/50">{tx('تا ۴ نسخه رو با تیک انتخاب کن تا کنار هم (برای تست A/B) توی سایزهای واقعی ببینی. تغییرها خودکار ذخیره می‌شن.', 'Tick up to 4 versions to compare them side by side at real sizes (A/B). Changes are saved automatically.')}</p>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {list.map(p => (
              <div key={p.id} className={`rounded-2xl border p-2 space-y-2 ${p.id === currentId ? 'border-violet-500 bg-violet-500/10' : 'border-white/10 bg-white/5'}`}>
                <div className="relative rounded-xl overflow-hidden aspect-video bg-black/40">
                  {p.thumb && <img src={p.thumb} alt="" className="w-full h-full object-cover" />}
                  <label className="absolute top-1.5 start-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/60 text-[10px] text-white cursor-pointer">
                    <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} className="accent-violet-500" />
                    <GitCompare className="w-3 h-3" />
                  </label>
                </div>
                <div className="px-1">
                  <div className="text-[12px] font-black text-white truncate">{p.name}</div>
                  <div className="text-[10px] text-white/40">{fmt(p.updatedAt)}</div>
                </div>
                <div className="flex gap-1.5 px-1 pb-1">
                  <Btn onClick={() => onOpen(p.id)} active={p.id === currentId} className="flex-1">
                    {p.id === currentId ? tx('باز است', 'Open') : tx('باز کن', 'Open')}
                  </Btn>
                  <Btn onClick={() => onDuplicate(p.id)} title={tx('ساخت نسخه‌ی جدید از این', 'Make a new version of this')}>
                    <Copy className="w-3.5 h-3.5" />
                  </Btn>
                  <Btn
                    onClick={() => {
                      if (armed === p.id) {
                        setArmed('');
                        onDelete(p.id);
                      } else {
                        setArmed(p.id);
                        setTimeout(() => setArmed(a => (a === p.id ? '' : a)), 3000);
                      }
                    }}
                    title={tx('حذف (دوبار بزن)', 'Delete (click twice)')}
                    className={armed === p.id ? '!bg-red-600 !text-white !border-red-600' : ''}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Btn>
                </div>
              </div>
            ))}
            {list.length === 0 && <p className="text-[12px] text-white/40 col-span-full">{tx('هنوز چیزی ذخیره نشده.', 'Nothing saved yet.')}</p>}
          </div>

          {cmp.length >= 2 && (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3" data-testid="compare">
              <div className="text-[12px] font-black text-white">{tx('مقایسه‌ی کنار هم', 'Side-by-side compare')}</div>
              <div className="flex flex-wrap gap-5 items-start">
                {cmp.map(p => (
                  <div key={p.id} className="space-y-2">
                    <div className="text-[11px] font-bold text-white/70">{p.name}</div>
                    <img src={p.thumb} alt="" width={320} height={180} className="rounded-lg" style={{ width: 320, height: 180 }} />
                    <div className="flex items-end gap-2">
                      <img src={p.thumb} alt="" className="rounded" style={{ width: 168, height: 94 }} />
                      <img src={p.thumb} alt="" className="rounded" style={{ width: 120, height: 68 }} />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-white/40">{tx('کدوم توی اندازه‌ی کوچیک زودتر دیده می‌شه و پیامش رو می‌رسونه؟ اون رو انتخاب کن.', 'Which one stands out and delivers its message at small sizes? Pick that one.')}</p>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
