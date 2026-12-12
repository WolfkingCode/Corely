/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CW, CH, LOGO_ASSET_ID, Layer, Scene, TextLayer, TIMESTAMP_ZONE, clamp, layerBounds } from './model';
import { AssetMap, renderToCanvas } from './render';
import type { ProjectMeta } from './store';

// Rule-based checks. They look at where layers are, how big the text is and how strong the contrast is.
// They can NOT understand what a picture means (that is what the optional AI checks are for).

export type Status = 'ok' | 'warn' | 'bad' | 'info';
export interface Fix {
  label: string;
  layerId: string;
  patch: Record<string, unknown>;
}
export interface CheckItem {
  text: string;
  status: Status;
}
export interface CheckResult {
  id: 'bottom' | 'places' | 'notitle' | 'small' | 'timestamp' | 'contrast';
  status: Status;
  summary: string;
  items: CheckItem[];
  fixes: Fix[];
}

type Role = 'text' | 'logo' | 'subject' | 'accent';
export interface Element {
  layer: Layer;
  role: Role;
  box: { x: number; y: number; w: number; h: number };
}

/** The things that carry the message (backgrounds and plain decoration are ignored). */
export function keyElements(scene: Scene): Element[] {
  const out: Element[] = [];
  for (const l of scene.layers) {
    if (!l.visible || l.kind === 'grid') continue;
    const box = layerBounds(l);
    if (l.kind === 'text') {
      if (l.text.trim()) out.push({ layer: l, role: 'text', box });
    } else if (l.kind === 'image') {
      if (!l.assetId) continue;
      if (l.assetId === LOGO_ASSET_ID) out.push({ layer: l, role: 'logo', box });
      else if ((l.w * l.h) / (CW * CH) < 0.85) out.push({ layer: l, role: 'subject', box });
    } else if (l.shape === 'arrow' || l.shape === 'ring' || l.shape === 'burst') {
      out.push({ layer: l, role: 'accent', box });
    }
  }
  return out;
}

/**
 * A "ready-made" imported thumbnail: no text layer at all and exactly one picture layer that covers (almost) the whole canvas.
 * Any text on it is baked into the picture, so the layer-based checks cannot see it. Used by the checks, the AI critique,
 * the no-title test and the auto-fix, so all of them agree on what "flat" means.
 */
export function isFlatImportScene(scene: Scene): boolean {
  let pictures = 0;
  for (const l of scene.layers) {
    if (!l.visible) continue;
    if (l.kind === 'text' && l.text.trim()) return false;
    if (l.kind === 'image' && l.assetId && l.assetId !== LOGO_ASSET_ID) {
      pictures++;
      const w = Math.min(l.x + l.w, CW) - Math.max(l.x, 0);
      const h = Math.min(l.y + l.h, CH) - Math.max(l.y, 0);
      if (w <= 0 || h <= 0 || (w * h) / (CW * CH) < 0.9) return false;
    }
  }
  return pictures === 1;
}

function overlapArea(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
const area = (b: { w: number; h: number }) => Math.max(1, b.w * b.h);
const worst = (list: Status[]): Status => (list.includes('bad') ? 'bad' : list.includes('warn') ? 'warn' : list.includes('ok') ? 'ok' : 'info');

// ---------- colours ----------

export function parseColor(c: string): { r: number; g: number; b: number; a: number } {
  const s = (c || '').trim();
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) {
    const [r, g, b] = m[1].split('').map(ch => parseInt(ch + ch, 16));
    return { r, g, b, a: 1 };
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) {
    const p = m[1].split(',').map(x => parseFloat(x));
    return { r: p[0] || 0, g: p[1] || 0, b: p[2] || 0, a: p.length > 3 ? p[3] : 1 };
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}
const lin = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
export const luminance = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrastRatio = (l1: number, l2: number) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
const lumOf = (c: string) => {
  const p = parseColor(c);
  return luminance(p.r, p.g, p.b);
};

// ---------- text size ----------

export const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
/** Size in pixels of the text when the thumbnail is shown this wide. */
export const textPxAt = (t: TextLayer, width: number) => t.size * (width / CW);

export const FEED_SIZES = [
  { id: 'phone-small', w: 120, h: 68, fa: 'خیلی کوچیک (فید موبایل)', en: 'Tiny (mobile feed)' },
  { id: 'sidebar', w: 168, h: 94, fa: 'پیشنهادی کنار ویدیو (کامپیوتر)', en: 'Suggested sidebar (desktop)' },
  { id: 'search', w: 360, h: 202, fa: 'نتایج جستجو (کامپیوتر)', en: 'Search results (desktop)' }
];

export const PLACES = [
  { id: 'home', w: 320 },
  { id: 'search', w: 360 },
  { id: 'sidebar', w: 168 },
  { id: 'phone', w: 358 },
  { id: 'tv', w: 400 }
];

// ---------- the checks ----------

export function runChecks(scene: Scene, assets: AssetMap, meta: ProjectMeta, isEn: boolean): CheckResult[] {
  const tr = (fa: string, en: string) => (isEn ? en : fa);
  const els = keyElements(scene);
  const texts = els.filter(e => e.role === 'text');
  const nameOf = (l: Layer) => (l.kind === 'text' ? l.text.split('\n')[0].trim().slice(0, 16) || l.name : l.name || l.kind);
  const results: CheckResult[] = [];
  const flat = isFlatImportScene(scene);
  const flatMsg = tr(
    'این تامنیل یک تصویر آماده‌ست؛ متن داخل تصویر ساخته شده و لایه‌ی جدا ندارد — این چک روی لایه کار نمی‌کند؛ نقد کامل را از بخش هوش مصنوعی بگیر.',
    'This thumbnail is a ready-made image; its text is baked into the picture and has no separate layer — this check works on layers, so it cannot measure it. Get the full critique from the AI tab.'
  );

  // 1) bottom half
  {
    const items: CheckItem[] = [];
    const fixes: Fix[] = [];
    const lowerHalf = { x: 0, y: CH / 2, w: CW, h: CH / 2 };
    let hiddenImportant = 0;
    let visibleImportant = 0;
    for (const e of els) {
      const frac = overlapArea(e.box, lowerHalf) / area(e.box);
      if (e.role === 'accent') continue;
      if (e.role === 'subject' || e.role === 'logo') {
        // a big photo or a logo that straddles the middle is normal; only flag it when almost all of it is low
        if (frac > 0.8) {
          hiddenImportant++;
          items.push({ status: 'warn', text: tr(`عکس «${nameOf(e.layer)}» تقریباً کلش توی نیمه‌ی پایینه؛ سوژه رو بالاتر بذار.`, `Picture "${nameOf(e.layer)}" is almost entirely in the bottom half; move the subject up.`) });
        } else if (frac > 0.5) {
          items.push({ status: 'info', text: tr(`حدود ${Math.round(frac * 100)}٪ عکس «${nameOf(e.layer)}» توی نیمه‌ی پایینه؛ مطمئن شو سوژه‌ی اصلی (مثلاً چهره) توی نیمه‌ی بالاست.`, `About ${Math.round(frac * 100)}% of "${nameOf(e.layer)}" is in the bottom half; make sure the main subject (e.g. the face) is in the top half.`) });
          visibleImportant++;
        } else visibleImportant++;
      } else if (frac > 0.55) {
        hiddenImportant++;
        items.push({ status: 'bad', text: tr(`«${nameOf(e.layer)}» بیشترش توی نیمه‌ی پایینه و پوشیده می‌شه.`, `"${nameOf(e.layer)}" is mostly in the bottom half and would be covered.`) });
        if (e.role === 'text' || e.role === 'logo') fixes.push({ label: tr(`ببر بالا: ${nameOf(e.layer)}`, `Move up: ${nameOf(e.layer)}`), layerId: e.layer.id, patch: { y: 36 } });
      } else if (frac > 0.3) {
        items.push({ status: 'warn', text: tr(`بخشی از «${nameOf(e.layer)}» توی نیمه‌ی پایینه.`, `Part of "${nameOf(e.layer)}" is in the bottom half.`) });
        if (e.role === 'text') fixes.push({ label: tr(`ببر بالا: ${nameOf(e.layer)}`, `Move up: ${nameOf(e.layer)}`), layerId: e.layer.id, patch: { y: Math.max(24, CH / 2 - e.layer.h - 24) } });
      } else visibleImportant++;
    }
    if (els.filter(e => e.role !== 'accent').length === 0) items.push({ status: 'info', text: tr('هنوز متن یا سوژه‌ای روی بوم نیست.', 'There is no text or subject on the canvas yet.') });
    else if (visibleImportant === 0) items.push({ status: 'bad', text: tr('هیچ عنصر مهمی توی نیمه‌ی بالا نمونده؛ با پوشیده شدن نیمه‌ی پایین پیام گم می‌شه.', 'Nothing important stays in the top half, so the message is lost when the bottom half is covered.') });
    if (!items.some(i => i.status === 'bad' || i.status === 'warn') && els.filter(e => e.role !== 'accent').length > 0) items.unshift({ status: 'ok', text: tr('متن و عناصر اصلی توی نیمه‌ی بالا می‌مونن.', 'Text and key elements stay in the top half.') });
    results.push({
      id: 'bottom',
      status: items.some(i => i.status === 'bad') ? 'bad' : items.some(i => i.status === 'warn') ? 'warn' : els.length ? 'ok' : 'info',
      summary: hiddenImportant ? tr('بعضی عناصر مهم پایین‌ان', 'Some important elements are low') : tr('با پوشیده شدن نیمه‌ی پایین هم پیام می‌مونه', 'The message survives with the bottom half covered'),
      items,
      fixes
    });
  }

  // 4) small size  (also used by the "places" check)
  const smallInfo = (() => {
    const items: CheckItem[] = [];
    const fixes: Fix[] = [];
    let minPx = Infinity;
    if (flat) return { items: [{ status: 'info', text: flatMsg }] as CheckItem[], fixes, minPx };
    for (const e of texts) {
      const t = e.layer as TextLayer;
      const px = textPxAt(t, 168);
      minPx = Math.min(minPx, px);
      if (px < 7) {
        items.push({ status: 'bad', text: tr(`«${nameOf(t)}» توی سایز کنار ویدیو فقط حدود ${Math.round(px)} پیکسله و خونده نمی‌شه.`, `"${nameOf(t)}" is only about ${Math.round(px)}px in the sidebar size and cannot be read.`) });
        fixes.push({ label: tr(`درشت‌تر کن (۸۰): ${nameOf(t)}`, `Enlarge (80): ${nameOf(t)}`), layerId: t.id, patch: { size: Math.max(80, t.size) } });
      } else if (px < 10) {
        items.push({ status: 'warn', text: tr(`«${nameOf(t)}» توی سایز کنار ویدیو حدود ${Math.round(px)} پیکسله؛ مرزیه.`, `"${nameOf(t)}" is about ${Math.round(px)}px in the sidebar size; borderline.`) });
        fixes.push({ label: tr(`درشت‌تر کن (۹۰): ${nameOf(t)}`, `Enlarge (90): ${nameOf(t)}`), layerId: t.id, patch: { size: Math.max(90, t.size) } });
      }
      const words = wordCount(t.text);
      if (words > 5) items.push({ status: 'warn', text: tr(`«${nameOf(t)}» ${words} کلمه داره؛ بیشتر از ۵ کلمه توی سایز کوچیک نخونده می‌شه.`, `"${nameOf(t)}" has ${words} words; more than 5 gets unreadable when small.`) });
    }
    if (texts.length === 0) items.push({ status: 'info', text: tr('متنی روی تامنیل نیست؛ پیام باید از خود تصویر بیاد.', 'There is no text; the message must come from the picture.') });
    else if (!items.length) items.push({ status: 'ok', text: tr(`کوچک‌ترین متن توی سایز کنار ویدیو حدود ${Math.round(minPx)} پیکسله؛ خونده می‌شه.`, `Smallest text is about ${Math.round(minPx)}px in the sidebar size; readable.`) });
    return { items, fixes, minPx };
  })();
  const smallStatus = worst(smallInfo.items.map(i => i.status));

  // 6) contrast of text over the picture (measured on a copy rendered without any text)
  {
    const items: CheckItem[] = [];
    const fixes: Fix[] = [];
    if (flat) items.push({ status: 'info', text: flatMsg });
    else if (texts.length === 0) items.push({ status: 'info', text: tr('متنی برای سنجش نیست.', 'There is no text to measure.') });
    else {
      const hide = new Set(texts.map(e => e.layer.id));
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = renderToCanvas(scene, assets, CW, CH, hide).getContext('2d');
      } catch {
        ctx = null;
      }
      for (const e of texts) {
        const t = e.layer as TextLayer;
        const textLum = lumOf(t.color);
        const outline = t.strokeWidth >= 6 ? contrastRatio(textLum, lumOf(t.strokeColor)) : 1;
        const plate = t.bg ? parseColor(t.bg) : null;
        let bgLum = 0;
        let busy = 0;
        if (plate && plate.a >= 0.5) {
          bgLum = luminance(plate.r, plate.g, plate.b);
        } else if (ctx) {
          const x = Math.round(clamp(e.box.x, 0, CW - 2));
          const y = Math.round(clamp(e.box.y, 0, CH - 2));
          const w = Math.max(2, Math.min(CW - x, Math.round(e.box.w)));
          const h = Math.max(2, Math.min(CH - y, Math.round(e.box.h)));
          const data = ctx.getImageData(x, y, w, h).data;
          let sum = 0;
          let sum2 = 0;
          let n = 0;
          for (let i = 0; i < data.length; i += 16) {
            const lm = luminance(data[i], data[i + 1], data[i + 2]);
            sum += lm;
            sum2 += lm * lm;
            n++;
          }
          bgLum = n ? sum / n : 0;
          busy = n ? Math.sqrt(Math.max(0, sum2 / n - bgLum * bgLum)) : 0;
        }
        const ratio = contrastRatio(textLum, bgLum);
        const protectedByOutline = outline >= 7 && t.strokeWidth >= 6;
        const nm = nameOf(t);
        const better = bgLum > 0.35 ? '#111111' : '#ffffff';
        const outlineColor = textLum > 0.5 ? '#000000' : '#ffffff';
        if (protectedByOutline || ratio >= 4.5) {
          items.push({ status: 'ok', text: tr(`«${nm}» روی تصویر خوانا است${protectedByOutline && ratio < 4.5 ? ' (به لطف کانتور)' : ''}.`, `"${nm}" is readable on the picture${protectedByOutline && ratio < 4.5 ? ' (thanks to the outline)' : ''}.`) });
        } else {
          const bad = ratio < 3;
          items.push({ status: bad ? 'bad' : 'warn', text: tr(`«${nm}» کنتراستش با پشت‌زمینه ${ratio.toFixed(1)} به ۱ است${bad ? '؛ گم می‌شه' : '؛ ضعیفه'}.`, `"${nm}" has a contrast of ${ratio.toFixed(1)}:1 with the background${bad ? '; it gets lost' : '; weak'}.`) });
          fixes.push({ label: tr(`کانتور بذار: ${nm}`, `Add outline: ${nm}`), layerId: t.id, patch: { strokeColor: outlineColor, strokeWidth: 10 } });
          fixes.push({ label: tr(`پس‌زمینه‌ی تیره بذار: ${nm}`, `Add dark plate: ${nm}`), layerId: t.id, patch: { bg: 'rgba(0,0,0,0.6)', color: '#ffffff' } });
          if (Math.abs(textLum - bgLum) < 0.3) fixes.push({ label: tr(`رنگ متن رو عوض کن: ${nm}`, `Change text colour: ${nm}`), layerId: t.id, patch: { color: better } });
        }
        if (busy > 0.2 && !protectedByOutline && !(plate && plate.a >= 0.5)) {
          items.push({ status: 'warn', text: tr(`پشت «${nm}» شلوغه؛ یه کانتور یا پس‌زمینه کمک می‌کنه.`, `The area behind "${nm}" is busy; an outline or plate helps.`) });
          fixes.push({ label: tr(`کانتور بذار: ${nm}`, `Add outline: ${nm}`), layerId: t.id, patch: { strokeColor: outlineColor, strokeWidth: 10 } });
        }
      }
    }
    const st = worst(items.map(i => i.status));
    results.push({ id: 'contrast', status: st, summary: flat ? tr('روی تصویر آماده سنجیده نمی‌شه', 'Not measured on a ready-made image') : st === 'ok' ? tr('متن‌ها روی تصویر خوانا هستن', 'Text is readable on the picture') : tr('کنتراست بعضی متن‌ها ضعیفه', 'Some text has weak contrast'), items, fixes: dedupe(fixes) });
  }

  // 5) timestamp corner
  {
    const items: CheckItem[] = [];
    const fixes: Fix[] = [];
    for (const e of els) {
      const ov = overlapArea(e.box, TIMESTAMP_ZONE);
      if (!ov) continue;
      const frac = ov / area(TIMESTAMP_ZONE);
      if (e.role === 'text' || e.role === 'logo') {
        items.push({ status: 'bad', text: tr(`«${nameOf(e.layer)}» زیر برچسب مدت ویدیو می‌ره.`, `"${nameOf(e.layer)}" goes under the video-length label.`) });
        const newY = Math.max(24, TIMESTAMP_ZONE.y - e.layer.h - 16);
        fixes.push({ label: tr(`ببر بالاتر: ${nameOf(e.layer)}`, `Move up: ${nameOf(e.layer)}`), layerId: e.layer.id, patch: { y: Math.min(e.layer.y, newY) } });
      } else if (frac > 0.2) items.push({ status: 'warn', text: tr(`«${nameOf(e.layer)}» بخشی از گوشه‌ی پایین-راست رو می‌گیره.`, `"${nameOf(e.layer)}" covers part of the bottom-right corner.`) });
    }
    if (!items.length) items.push({ status: 'ok', text: tr('گوشه‌ی پایین-راست (جای برچسب مدت) خالیه.', 'The bottom-right corner (video-length label) is clear.') });
    results.push({ id: 'timestamp', status: worst(items.map(i => i.status)), summary: items.some(i => i.status === 'bad') ? tr('چیز مهمی زیر برچسب مدته', 'Something important is under the label') : tr('گوشه‌ی برچسب مدت امنه', 'The label corner is safe'), items, fixes });
  }

  results.push({ id: 'small', status: smallStatus, summary: flat ? tr('روی تصویر آماده سنجیده نمی‌شه', 'Not measured on a ready-made image') : smallStatus === 'ok' ? tr('توی سایز کوچیک هم خونده می‌شه', 'Still readable when small') : tr('توی سایز کوچیک مشکل داره', 'Has problems when small'), items: smallInfo.items, fixes: smallInfo.fixes });

  // 3) without the title
  {
    const items: CheckItem[] = [];
    const total = texts.reduce((n, e) => n + wordCount((e.layer as TextLayer).text), 0);
    if (flat) items.push({ status: 'info', text: flatMsg });
    else if (texts.length === 0) items.push({ status: 'info', text: tr('بدون عنوان، فقط خود تصویر پیام رو می‌ده. برای قضاوتش «بررسی با هوش مصنوعی» رو بزن.', 'Without a title only the picture carries the message. Use the AI check to judge it.') });
    else {
      items.push({ status: total <= 5 ? 'ok' : 'warn', text: tr(`روی تامنیل ${total} کلمه هست${total <= 5 ? '؛ کوتاه و مناسبه.' : '؛ برای بدون‌عنوان زیاده.'}`, `The thumbnail has ${total} words${total <= 5 ? '; short, good.' : '; too many for no-title.'}`) });
      if (smallInfo.minPx < 7) items.push({ status: 'bad', text: tr('متن توی سایز کوچیک خونده نمی‌شه، پس بدون عنوان پیامی نمی‌مونه.', 'Text is unreadable when small, so no message is left without the title.') });
    }
    if (meta.message.trim()) items.push({ status: 'info', text: tr(`پیام مورد نظرت: «${meta.message.trim()}». درستیش رو فقط هوش مصنوعی یا چشم خودت می‌سنجه.`, `Intended message: "${meta.message.trim()}". Only the AI or your own eyes can judge that.`) });
    results.push({ id: 'notitle', status: worst(items.map(i => i.status)), summary: tr('بدون عنوان هم باید منظور برسه', 'The point must land without the title'), items, fixes: [] });
  }

  // 2) places: status from the text size at each real display width
  {
    const items: CheckItem[] = [];
    const fixes: Fix[] = [];
    const placeName: Record<string, [string, string]> = {
      home: ['صفحه‌ی خانه‌ی یوتیوب', 'YouTube home'],
      search: ['نتایج جستجو', 'Search results'],
      sidebar: ['پیشنهادی کنار ویدیو', 'Suggested sidebar'],
      phone: ['گوشی', 'Phone'],
      tv: ['تلویزیون', 'TV']
    };
    for (const p of PLACES) {
      const minPx = texts.length ? Math.min(...texts.map(e => textPxAt(e.layer as TextLayer, p.w))) : Infinity;
      const nm = tr(placeName[p.id][0], placeName[p.id][1]);
      if (!isFinite(minPx)) items.push({ status: 'info', text: tr(`${nm}: بدون متن؛ فقط تصویر دیده می‌شه.`, `${nm}: no text; only the picture shows.`) });
      else if (minPx < 6) items.push({ status: 'bad', text: tr(`${nm}: متن کوچیک‌ترین حدود ${Math.round(minPx)} پیکسله و نخونده می‌شه.`, `${nm}: smallest text about ${Math.round(minPx)}px; unreadable.`) });
      else if (minPx < 9) items.push({ status: 'warn', text: tr(`${nm}: متن حدود ${Math.round(minPx)} پیکسله؛ مرزیه.`, `${nm}: text about ${Math.round(minPx)}px; borderline.`) });
      else items.push({ status: 'ok', text: tr(`${nm}: متن حدود ${Math.round(minPx)} پیکسله؛ خونده می‌شه.`, `${nm}: text about ${Math.round(minPx)}px; readable.`) });
    }
    results.push({ id: 'places', status: worst(items.map(i => i.status)), summary: tr('ماکت‌های پایین نشون می‌دن توی هر جا چطور دیده می‌شه', 'The mockups below show how it looks in each place'), items, fixes });
  }

  const order = ['bottom', 'places', 'notitle', 'small', 'timestamp', 'contrast'];
  return results.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

function dedupe(fixes: Fix[]): Fix[] {
  const seen = new Set<string>();
  return fixes.filter(f => {
    const k = f.layerId + JSON.stringify(f.patch);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
