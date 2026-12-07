/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CW, CH, Scene, TextLayer, clamp, layerBounds, makeCanvas } from './model';
import { AssetMap, renderToCanvas } from './render';
import { contrastRatio, luminance, parseColor } from './analysis';

// Colour analysis of the rendered thumbnail: main colours + share, saturation, contrast. Pure maths on real pixels (no AI).

export interface PaletteColor {
  hex: string;
  pct: number; // share of the picture, 0..100
}
export interface TextContrast {
  name: string;
  text: string;
  ratio: number;
}
export interface ColorReport {
  palette: PaletteColor[]; // sorted by share, first = dominant
  avgSaturation: number; // 0..1
  brightness: number; // 0..1 average
  spread: number; // contrast ratio between dark and light parts of the picture
  texts: TextContrast[];
}

const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

function hsv(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return { s: mx === 0 ? 0 : (mx - mn) / mx, v: mx / 255 };
}

/** Finds up to `count` main colours: 4-bit colour buckets, then the biggest buckets are merged while they are close to each other. */
export function dominantColors(data: Uint8ClampedArray, count = 5): PaletteColor[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const o = buckets.get(key);
    if (o) {
      o.n++;
      o.r += r;
      o.g += g;
      o.b += b;
    } else buckets.set(key, { n: 1, r, g, b });
    total++;
  }
  if (!total) return [];
  const list = Array.from(buckets.values())
    .map(o => ({ n: o.n, r: o.r / o.n, g: o.g / o.n, b: o.b / o.n }))
    .sort((a, b) => b.n - a.n);
  const clusters: { n: number; r: number; g: number; b: number }[] = [];
  const near = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }, th: number) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) < th;
  // first pass: strict merge; if still too many, loosen
  for (const th of [48, 70, 95, 130, 180]) {
    clusters.length = 0;
    for (const c of list) {
      const hit = clusters.find(k => near(k, c, th));
      if (hit) {
        const n = hit.n + c.n;
        hit.r = (hit.r * hit.n + c.r * c.n) / n;
        hit.g = (hit.g * hit.n + c.g * c.n) / n;
        hit.b = (hit.b * hit.n + c.b * c.n) / n;
        hit.n = n;
      } else clusters.push({ ...c });
    }
    if (clusters.length <= count) break;
  }
  clusters.sort((a, b) => b.n - a.n);
  const top = clusters.slice(0, count);
  // the pixels of dropped small clusters are counted in the shown ones so the shares add up to 100
  const shown = top.reduce((s, c) => s + c.n, 0);
  return top.map(c => ({ hex: toHex(c.r, c.g, c.b), pct: Math.round((c.n / shown) * 1000) / 10 }));
}

export function analyzeColors(scene: Scene, assets: AssetMap, isEn: boolean): ColorReport {
  const W = 192;
  const H = 108;
  const full = renderToCanvas(scene, assets, 640, 360);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d', { willReadFrequently: true } as CanvasRenderingContext2DSettings) as CanvasRenderingContext2D;
  ctx.drawImage(full, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const palette = dominantColors(data, 5);

  let sat = 0;
  let bri = 0;
  const lums: number[] = [];
  const n = W * H;
  for (let i = 0; i < data.length; i += 4) {
    const h = hsv(data[i], data[i + 1], data[i + 2]);
    sat += h.s;
    bri += h.v;
    lums.push(luminance(data[i], data[i + 1], data[i + 2]));
  }
  lums.sort((a, b) => a - b);
  const spread = contrastRatio(lums[Math.floor(n * 0.9)] ?? 1, lums[Math.floor(n * 0.1)] ?? 0);

  // text colour against the picture BEHIND the text (the same scene drawn without text layers)
  const texts: TextContrast[] = [];
  const texts0 = scene.layers.filter((l): l is TextLayer => l.kind === 'text' && l.visible && !!l.text.trim());
  if (texts0.length) {
    const back = renderToCanvas({ ...scene, layers: scene.layers.filter(l => l.kind !== 'text') }, assets, 640, 360);
    const bctx = back.getContext('2d', { willReadFrequently: true } as CanvasRenderingContext2DSettings) as CanvasRenderingContext2D;
    for (const t of texts0.slice(0, 6)) {
      const b = layerBounds(t);
      const x = clamp(Math.round((b.x / CW) * 640), 0, 639);
      const y = clamp(Math.round((b.y / CH) * 360), 0, 359);
      const w = clamp(Math.round((b.w / CW) * 640), 1, 640 - x);
      const h = clamp(Math.round((b.h / CH) * 360), 1, 360 - y);
      const px = bctx.getImageData(x, y, w, h).data;
      let r = 0;
      let g = 0;
      let bl = 0;
      let cnt = 0;
      for (let i = 0; i < px.length; i += 4) {
        r += px[i];
        g += px[i + 1];
        bl += px[i + 2];
        cnt++;
      }
      if (!cnt) continue;
      const bg = luminance(r / cnt, g / cnt, bl / cnt);
      const tc = parseColor(t.color);
      let ratio = contrastRatio(luminance(tc.r, tc.g, tc.b), bg);
      // a visible outline makes the text readable on any background
      if (t.strokeWidth >= 4) {
        const sc = parseColor(t.strokeColor);
        ratio = Math.max(ratio, contrastRatio(luminance(sc.r, sc.g, sc.b), bg) * 0.6 + 0.4 * ratio);
      }
      texts.push({ name: t.name, text: t.text.slice(0, 24), ratio: Math.round(ratio * 10) / 10 });
    }
  }
  void isEn;
  return { palette, avgSaturation: sat / n, brightness: bri / n, spread: Math.round(spread * 10) / 10, texts };
}

export type Tone = 'ok' | 'warn' | 'bad';
export interface ColorNote {
  tone: Tone;
  text: string;
}
/** Plain-language remarks from the numbers (no AI). */
export function colorNotes(r: ColorReport, tx: (fa: string, en: string) => string): ColorNote[] {
  const out: ColorNote[] = [];
  if (!r.palette.length) return out;
  const worst = r.texts.length ? r.texts.reduce((a, b) => (b.ratio < a.ratio ? b : a)) : null;
  if (worst) {
    if (worst.ratio >= 4.5) out.push({ tone: 'ok', text: tx(`کنتراست متن با پس‌زمینه خوبه (کمترین: ${worst.ratio}:۱).`, `Text contrast with the background is good (lowest ${worst.ratio}:1).`) });
    else if (worst.ratio >= 3) out.push({ tone: 'warn', text: tx(`کنتراست «${worst.text}» متوسطه (${worst.ratio}:۱)؛ رنگ متن یا سایه رو قوی‌تر کن.`, `Contrast of "${worst.text}" is moderate (${worst.ratio}:1); make the text colour or outline stronger.`) });
    else out.push({ tone: 'bad', text: tx(`کنتراست «${worst.text}» کمه (${worst.ratio}:۱)؛ توی سایز کوچیک خونده نمی‌شه.`, `Contrast of "${worst.text}" is low (${worst.ratio}:1); unreadable at small size.`) });
  }
  const s = r.avgSaturation;
  if (s < 0.2) out.push({ tone: 'warn', text: tx('رنگ‌ها کم‌جون و خاکستری‌ان؛ کمی اشباع اضافه کن.', 'Colours look dull; add some saturation.') });
  else if (s > 0.75) out.push({ tone: 'warn', text: tx('رنگ‌ها خیلی اشباع‌ان و چشم رو خسته می‌کنن؛ یکی‌شون رو آروم‌تر کن.', 'Colours are very saturated and tiring; calm one of them down.') });
  else out.push({ tone: 'ok', text: tx('اشباع رنگ‌ها متعادله.', 'Saturation is balanced.') });
  if (r.spread < 3) out.push({ tone: 'warn', text: tx('بین بخش روشن و تیره‌ی تصویر فاصله‌ی کمی هست؛ تصویر تخت دیده می‌شه.', 'Little difference between the light and dark parts; the picture looks flat.') });
  const dom = r.palette[0];
  if (dom && dom.pct > 70) out.push({ tone: 'warn', text: tx(`یک رنگ ${Math.round(dom.pct)}٪ تصویر رو گرفته؛ یه رنگ مکمل اضافه کن.`, `One colour covers ${Math.round(dom.pct)}% of the picture; add a contrasting accent.`) });
  return out;
}
