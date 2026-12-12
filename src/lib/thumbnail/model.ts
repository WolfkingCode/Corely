/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getBranding } from './branding';

// Data model of the Thumbnail Creator: canvas size, layers, grid dividers, templates and small helpers.

export const CW = 1280;
export const CH = 720;
/** YouTube draws the video length label in the bottom-right corner; keep important things out of this zone (canvas pixels). */
export const TIMESTAMP_ZONE = { x: CW - 175, y: CH - 84, w: 175, h: 84 };
/** The user's own logo from Settings (channel branding). Layers use this id; it is empty until a logo is set. */
export const LOGO_ASSET_ID = 'builtin:brand-logo';
/** Old saved projects used this id for the logo layer; it is renamed to LOGO_ASSET_ID when a project is opened. */
export const LEGACY_LOGO_ASSET_ID = 'builtin:sef-logo';

/** Returns the scene with the old logo id replaced (the same object when nothing needs changing). */
export function migrateLegacyLogoId(scene: Scene): Scene {
  if (!scene.layers.some(l => l.kind === 'image' && l.assetId === LEGACY_LOGO_ASSET_ID)) return scene;
  return { ...scene, layers: scene.layers.map(l => (l.kind === 'image' && l.assetId === LEGACY_LOGO_ASSET_ID ? { ...l, assetId: LOGO_ASSET_ID } : l)) };
}

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'lighten' | 'soft-light';
export type ShapeKind = 'rect' | 'rounded' | 'ellipse' | 'triangle' | 'diamond' | 'star' | 'burst' | 'arrow' | 'ring' | 'line';
export type FxMode = 'none' | 'dark' | 'light' | 'blur' | 'gray' | 'color' | 'fade';
export type FadeDir = 'up' | 'down' | 'left' | 'right';

export interface Shadow {
  color: string;
  blur: number;
  x: number;
  y: number;
}

interface LayerBase {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  blend: BlendMode;
  shadow: Shadow | null;
}

export interface ImageFilters {
  brightness: number; // 100 = normal
  contrast: number; // 100 = normal
  saturate: number; // 100 = normal
  blur: number; // px
  gray: number; // 0..100
}

export interface ImageLayer extends LayerBase {
  kind: 'image';
  assetId: string | null;
  /** Empty frame text (shown only while editing) */
  placeholder: string;
  ox: number; // 0..1, 0.5 = centered
  oy: number;
  zoom: number; // 1..4
  flipX: boolean;
  radius: number;
  filters: ImageFilters;
  borderColor: string;
  borderWidth: number;
  /** A letter (e.g. "S"): the picture is cut to the shape of this letter and never leaves it. */
  clip?: string;
}

export interface TextLayer extends LayerBase {
  kind: 'text';
  text: string;
  font: string; // key of THUMB_FONTS
  weight: number;
  size: number;
  color: string;
  align: 'left' | 'center' | 'right';
  lineHeight: number;
  strokeColor: string;
  strokeWidth: number;
  bg: string; // '' = none
  bgPad: number;
  bgRadius: number;
}

export interface ShapeLayer extends LayerBase {
  kind: 'shape';
  shape: ShapeKind;
  fill: string;
  fill2: string;
  gradient: boolean;
  angle: number;
  strokeColor: string;
  strokeWidth: number;
  radius: number;
  dash: boolean;
}

export interface VLine {
  x1: number; // 0..1 at the top
  x2: number; // 0..1 at the bottom
}
export interface HLine {
  y1: number; // 0..1 at the left
  y2: number; // 0..1 at the right
}
export interface CellFx {
  mode: FxMode;
  amount: number; // 0..1
  dir: FadeDir;
  color: string;
}
export type GridStyle = 'solid' | 'dashed' | 'neon' | 'double';

export interface GridLayer extends LayerBase {
  kind: 'grid';
  vlines: VLine[];
  hlines: HLine[];
  color: string;
  width: number;
  style: GridStyle;
  /** Effect per zone, key = "col-row" */
  cells: Record<string, CellFx>;
}

export type Layer = ImageLayer | TextLayer | ShapeLayer | GridLayer;

export interface Background {
  type: 'solid' | 'linear' | 'radial';
  c1: string;
  c2: string;
  angle: number;
}

export interface Scene {
  bg: Background;
  layers: Layer[]; // index 0 = back
  vignette: number; // 0..1
}

export const THUMB_FONTS: { id: string; fa: string; en: string; css: string }[] = [
  { id: 'vazir', fa: 'وزیرمتن', en: 'Vazirmatn', css: '"Vazirmatn Thumb", Vazirmatn, "Segoe UI", Tahoma, sans-serif' },
  { id: 'segoe', fa: 'سگو (ویندوز)', en: 'Segoe UI', css: '"Segoe UI", Tahoma, sans-serif' },
  { id: 'tahoma', fa: 'تاهوما', en: 'Tahoma', css: 'Tahoma, "Segoe UI", sans-serif' },
  { id: 'impact', fa: 'ایمپکت (لاتین)', en: 'Impact', css: 'Impact, "Arial Black", "Vazirmatn Thumb", sans-serif' },
  { id: 'arial-black', fa: 'آریال بلک (لاتین)', en: 'Arial Black', css: '"Arial Black", Arial, "Vazirmatn Thumb", sans-serif' }
];
export const fontCss = (id: string) => (THUMB_FONTS.find(f => f.id === id) || THUMB_FONTS[0]).css;

// ---------- canvas factory (the editor uses the DOM; tests can plug in another one) ----------

export type AnyCanvas = HTMLCanvasElement;
let canvasFactory: (w: number, h: number) => AnyCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
export const setCanvasFactory = (f: (w: number, h: number) => AnyCanvas) => {
  canvasFactory = f;
};
export const makeCanvas = (w: number, h: number) => canvasFactory(w, h);

let measureCtx: CanvasRenderingContext2D | null = null;
export const getMeasureCtx = (): CanvasRenderingContext2D => {
  if (!measureCtx) measureCtx = makeCanvas(8, 8).getContext('2d') as CanvasRenderingContext2D;
  return measureCtx;
};

// ---------- ids / basics ----------

let idCounter = 0;
export const uid = (p = 'l') => `${p}_${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export const hasArabicScript = (s: string) => /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(s);
export const toFaDigits = (s: string) => s.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

const baseOf = (name: string, x: number, y: number, w: number, h: number): LayerBase => ({
  id: uid(),
  name,
  x,
  y,
  w,
  h,
  rot: 0,
  opacity: 1,
  visible: true,
  locked: false,
  blend: 'normal',
  shadow: null
});

export const defaultFilters = (): ImageFilters => ({ brightness: 100, contrast: 100, saturate: 100, blur: 0, gray: 0 });

/** One-click colour looks for pictures (they only set the existing filter sliders, so they stay fully editable). */
export const IMAGE_LOOKS: { id: string; fa: string; en: string; f: ImageFilters }[] = [
  { id: 'none', fa: 'بدون لوک', en: 'None', f: { brightness: 100, contrast: 100, saturate: 100, blur: 0, gray: 0 } },
  { id: 'pop', fa: 'رنگ‌های زنده', en: 'Vivid', f: { brightness: 105, contrast: 115, saturate: 145, blur: 0, gray: 0 } },
  { id: 'mc', fa: 'ماینکرافتی', en: 'Blocky pop', f: { brightness: 108, contrast: 122, saturate: 165, blur: 0, gray: 0 } },
  { id: 'cine', fa: 'سینمایی تیره', en: 'Cinematic', f: { brightness: 92, contrast: 130, saturate: 110, blur: 0, gray: 0 } },
  { id: 'bright', fa: 'روشن و شاد', en: 'Bright', f: { brightness: 116, contrast: 105, saturate: 125, blur: 0, gray: 0 } },
  { id: 'soft', fa: 'ملایم', en: 'Soft', f: { brightness: 104, contrast: 94, saturate: 92, blur: 0, gray: 0 } },
  { id: 'bw', fa: 'سیاه‌وسفید', en: 'Black & white', f: { brightness: 100, contrast: 125, saturate: 100, blur: 0, gray: 100 } }
];

export function newImage(assetId: string | null, w: number, h: number, name = 'عکس', placeholder = ''): ImageLayer {
  return {
    ...baseOf(name, (CW - w) / 2, (CH - h) / 2, w, h),
    kind: 'image',
    assetId,
    placeholder,
    ox: 0.5,
    oy: 0.5,
    zoom: 1,
    flipX: false,
    radius: 0,
    filters: defaultFilters(),
    borderColor: '#ffffff',
    borderWidth: 0
  };
}

export function newText(text: string, patch: Partial<TextLayer> = {}): TextLayer {
  const t: TextLayer = {
    ...baseOf('متن', CW / 2 - 300, CH / 2 - 70, 600, 140),
    kind: 'text',
    text,
    font: 'vazir',
    weight: 900,
    size: 110,
    color: '#ffffff',
    align: 'center',
    lineHeight: 1.15,
    strokeColor: '#000000',
    strokeWidth: 10,
    bg: '',
    bgPad: 18,
    bgRadius: 14,
    ...patch
  };
  if (t.shadow === null && !patch.shadow) t.shadow = { color: 'rgba(0,0,0,0.55)', blur: 14, x: 0, y: 6 };
  return fitText(t);
}

export function newShape(shape: ShapeKind, patch: Partial<ShapeLayer> = {}): ShapeLayer {
  const isLine = shape === 'line';
  return {
    ...baseOf(SHAPE_NAMES[shape], CW / 2 - 150, CH / 2 - (isLine ? 4 : 100), 300, isLine ? 8 : 200),
    kind: 'shape',
    shape,
    fill: '#4aa8ff',
    fill2: '#2b6cff',
    gradient: shape !== 'line',
    angle: 90,
    strokeColor: '#ffffff',
    strokeWidth: shape === 'ring' ? 18 : shape === 'line' ? 8 : 0,
    radius: 28,
    dash: false,
    ...patch
  };
}
export const SHAPE_NAMES: Record<ShapeKind, string> = {
  rect: 'مستطیل',
  rounded: 'مستطیل گرد',
  ellipse: 'دایره',
  triangle: 'مثلث',
  diamond: 'لوزی',
  star: 'ستاره',
  burst: 'انفجار',
  arrow: 'فلش',
  ring: 'حلقه',
  line: 'خط'
};

// ---------- text layout ----------

/** Splits the text into lines that fit the layer width (measured with the real font). */
export function layoutText(ctx: CanvasRenderingContext2D, t: TextLayer): string[] {
  ctx.font = fontString(t);
  const maxW = Math.max(20, t.w - (t.bg ? t.bgPad * 2 : 0));
  const out: string[] = [];
  for (const para of t.text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(test).width > maxW) {
        out.push(line);
        line = w;
      } else line = test;
    }
    out.push(line);
  }
  return out.length ? out : [''];
}
export const fontString = (t: Pick<TextLayer, 'weight' | 'size' | 'font'>) => `${t.weight} ${Math.round(t.size)}px ${fontCss(t.font)}`;
export const textLineHeightPx = (t: TextLayer) => t.size * t.lineHeight;

/** Recomputes the layer height from its text (text layers always hug their lines). */
export function fitText(t: TextLayer): TextLayer {
  const lines = layoutText(getMeasureCtx(), t);
  const pad = t.bg ? t.bgPad * 2 : 0;
  t.h = Math.max(t.size, lines.length * textLineHeightPx(t)) + pad;
  return t;
}

// ---------- grid geometry ----------

export interface Pt {
  x: number;
  y: number;
}
export interface Cell {
  col: number;
  row: number;
  key: string;
  quad: [Pt, Pt, Pt, Pt]; // tl, tr, br, bl
}
const vAvg = (l: VLine) => (l.x1 + l.x2) / 2;
const hAvg = (l: HLine) => (l.y1 + l.y2) / 2;
export const sortLines = (g: GridLayer): GridLayer => {
  g.vlines.sort((a, b) => vAvg(a) - vAvg(b));
  g.hlines.sort((a, b) => hAvg(a) - hAvg(b));
  return g;
};

/** Point where a vertical line (x = x1 + (x2-x1)*y) meets a horizontal line (y = y1 + (y2-y1)*x). Values 0..1. */
function meet(v: VLine, h: HLine): Pt {
  const s = h.y2 - h.y1;
  const dx = v.x2 - v.x1;
  const y = (h.y1 + s * v.x1) / (1 - s * dx);
  return { x: v.x1 + dx * y, y };
}

export function gridCells(g: GridLayer): Cell[] {
  const vs: VLine[] = [{ x1: 0, x2: 0 }, ...g.vlines, { x1: 1, x2: 1 }];
  const hs: HLine[] = [{ y1: 0, y2: 0 }, ...g.hlines, { y1: 1, y2: 1 }];
  const cells: Cell[] = [];
  for (let r = 0; r < hs.length - 1; r++) {
    for (let c = 0; c < vs.length - 1; c++) {
      const pts = [meet(vs[c], hs[r]), meet(vs[c + 1], hs[r]), meet(vs[c + 1], hs[r + 1]), meet(vs[c], hs[r + 1])].map(p => ({ x: p.x * CW, y: p.y * CH }));
      cells.push({ col: c, row: r, key: `${c}-${r}`, quad: pts as Cell['quad'] });
    }
  }
  return cells;
}
export function pointInQuad(p: Pt, q: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const a = q[i];
    const b = q[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export const noFx = (): CellFx => ({ mode: 'none', amount: 0.6, dir: 'down', color: '#000000' });

export function newGrid(presetId: string): GridLayer {
  const p = GRID_PRESETS.find(g => g.id === presetId) || GRID_PRESETS[0];
  return {
    ...baseOf('خط‌های تقسیم', 0, 0, CW, CH),
    kind: 'grid',
    vlines: clone(p.v),
    hlines: clone(p.h),
    color: '#ffffff',
    width: 7,
    style: 'solid',
    cells: {}
  };
}

export const GRID_PRESETS: { id: string; fa: string; en: string; v: VLine[]; h: HLine[] }[] = [
  { id: 'hash', fa: 'هشتگ (مثل نقاشی)', en: 'Hash (your sketch)', v: [{ x1: 0.27, x2: 0.33 }, { x1: 0.7, x2: 0.64 }], h: [{ y1: 0.38, y2: 0.3 }, { y1: 0.6, y2: 0.6 }] },
  { id: 'thirds', fa: 'قانون یک‌سوم', en: 'Rule of thirds', v: [{ x1: 1 / 3, x2: 1 / 3 }, { x1: 2 / 3, x2: 2 / 3 }], h: [{ y1: 1 / 3, y2: 1 / 3 }, { y1: 2 / 3, y2: 2 / 3 }] },
  { id: 'v2', fa: 'دو بخش', en: 'Two parts', v: [{ x1: 0.5, x2: 0.5 }], h: [] },
  { id: 'v3', fa: 'سه بخش', en: 'Three parts', v: [{ x1: 1 / 3, x2: 1 / 3 }, { x1: 2 / 3, x2: 2 / 3 }], h: [] },
  { id: 'h2', fa: 'دو ردیف', en: 'Two rows', v: [], h: [{ y1: 0.5, y2: 0.5 }] },
  { id: 'cross', fa: 'چهار قسمتی', en: 'Four parts', v: [{ x1: 0.5, x2: 0.5 }], h: [{ y1: 0.5, y2: 0.5 }] },
  { id: 'vs', fa: 'تقسیم کج (VS)', en: 'Slanted split (VS)', v: [{ x1: 0.58, x2: 0.42 }], h: [] },
  { id: 'vs3', fa: 'سه تکه‌ی کج', en: 'Three slanted', v: [{ x1: 0.36, x2: 0.28 }, { x1: 0.72, x2: 0.64 }], h: [] },
  { id: 'frame', fa: 'قاب دور سوژه', en: 'Frame', v: [{ x1: 0.18, x2: 0.18 }, { x1: 0.82, x2: 0.82 }], h: [{ y1: 0.14, y2: 0.14 }, { y1: 0.86, y2: 0.86 }] },
  { id: 'film', fa: 'نوار سینمایی', en: 'Cinema bars', v: [], h: [{ y1: 0.13, y2: 0.13 }, { y1: 0.87, y2: 0.87 }] }
];

// ---------- scene helpers ----------

export const defaultBg = (): Background => ({ type: 'linear', c1: '#0a1230', c2: '#1b2f6e', angle: 135 });
export const emptyScene = (): Scene => ({ bg: defaultBg(), layers: [], vignette: 0.35 });

/** Box of a layer after fitting (text layers recompute their height). */
export const layerCenter = (l: Layer): Pt => ({ x: l.x + l.w / 2, y: l.y + l.h / 2 });

export function rotatePoint(p: Pt, c: Pt, deg: number): Pt {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}
export function layerCorners(l: Layer): Pt[] {
  const c = layerCenter(l);
  return [
    { x: l.x, y: l.y },
    { x: l.x + l.w, y: l.y },
    { x: l.x + l.w, y: l.y + l.h },
    { x: l.x, y: l.y + l.h }
  ].map(p => rotatePoint(p, c, l.rot));
}
export function layerHit(l: Layer, p: Pt): boolean {
  const c = layerCenter(l);
  const q = rotatePoint(p, c, -l.rot);
  return q.x >= l.x && q.x <= l.x + l.w && q.y >= l.y && q.y <= l.y + l.h;
}
/** Axis-aligned bounding box of a layer (with rotation). */
export function layerBounds(l: Layer): { x: number; y: number; w: number; h: number } {
  if (l.kind === 'grid') return { x: 0, y: 0, w: CW, h: CH };
  const cs = layerCorners(l);
  const xs = cs.map(p => p.x);
  const ys = cs.map(p => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// ---------- templates ----------

const BRAND_BLUE = '#4aa8ff';
const BRAND_BLUE2 = '#2b6cff';

export interface TemplateInfo {
  id: string;
  fa: string;
  en: string;
  hintFa: string;
  hintEn: string;
  build: (episode: string) => Scene;
}

const BRAND_LOGO_NAME = 'لوگوی چنل';

/** The user's logo when set; otherwise a neutral round badge so the layout still looks complete. */
const brandMark = (x: number, y: number, size: number, rot = 0, flip = false): Layer => {
  if (getBranding().logo) {
    const l = newImage(LOGO_ASSET_ID, size, size, BRAND_LOGO_NAME);
    l.x = x;
    l.y = y;
    l.rot = rot;
    l.flipX = flip;
    l.filters = { ...defaultFilters() };
    return l;
  }
  return newShape('ring', { name: 'نشان چنل', x, y, w: size, h: size, rot, fill: '#ffffff', strokeColor: BRAND_BLUE, strokeWidth: 14 });
};
const channelName = () => getBranding().name.trim() || 'نام چنل';
const episodeText = (ep: string) => {
  const label = getBranding().episodeLabel;
  return ep ? `${label}${toFaDigits(ep)}` : `${label}۱۲۳`;
};

export const TEMPLATES: TemplateInfo[] = [
  {
    id: 'clean',
    fa: 'ساده و خنثی',
    en: 'Clean (neutral)',
    hintFa: 'یک عکس بزرگ با متن درشت پایین؛ بدون برند',
    hintEn: 'One big photo with a bold line of text; no branding',
    build: () => {
      const photo = newImage(null, CW, CH, 'عکس اصلی', 'عکس را اینجا بنداز یا بچسبون');
      photo.x = 0;
      photo.y = 0;
      const shade = newShape('rect', { name: 'سایه‌ی پایین', x: 0, y: 360, w: CW, h: 360, fill: '#000000', fill2: '#000000', gradient: true, angle: 0 });
      shade.opacity = 0.55;
      const t = newText('عنوان کوتاه و درشت', { name: 'متن اصلی', x: 60, y: 470, w: 900, size: 120, align: 'left', strokeWidth: 10 });
      return { bg: { type: 'linear', c1: '#101828', c2: '#2a3350', angle: 135 }, layers: [photo, shade, t], vignette: 0.3 };
    }
  },
  {
    id: 'sef',
    fa: 'قاب حرفی',
    en: 'Letter frames',
    hintFa: 'عکس‌ها داخل حرف‌های S و F؛ شماره‌ی قسمت بالای S؛ لوگو و اسم چنل از تنظیمات برندینگ',
    hintEn: 'Photos inside the letters S and F; episode number above the S; logo and name from the branding settings',
    build: ep => {
      const layers: Layer[] = [];
      const left = newImage(null, 500, 520, 'قاب حرف S', 'عکس ۱');
      left.x = 70;
      left.y = 160;
      left.clip = 'S';
      left.borderColor = BRAND_BLUE;
      left.borderWidth = 10;
      left.shadow = { color: 'rgba(0,0,0,0.6)', blur: 28, x: 0, y: 12 };
      const right = newImage(null, 470, 520, 'قاب حرف F', 'عکس ۲');
      right.x = 740;
      right.y = 160;
      right.clip = 'F';
      right.borderColor = BRAND_BLUE;
      right.borderWidth = 10;
      right.shadow = { color: 'rgba(0,0,0,0.6)', blur: 28, x: 0, y: 12 };
      layers.push(left, right, brandMark(560, 290, 160));
      layers.push(
        newText(episodeText(ep), { name: 'شماره قسمت', x: 70, y: 22, w: 500, size: 104, align: 'left', color: '#ffd23f', strokeWidth: 9 }),
        newText(channelName(), { name: 'اسم', x: 640, y: 40, w: 600, size: 84, align: 'right', color: '#ffffff', strokeWidth: 9 })
      );
      return { bg: { type: 'radial', c1: '#1d3a8f', c2: '#060b1f', angle: 0 }, layers, vignette: 0.4 };
    }
  },
  {
    id: 'bowtie',
    fa: 'پاپیون کلاسیک',
    en: 'Classic bow-tie',
    hintFa: 'عکس وسط، پاپیون لوگو دورش، اسم بالا-چپ و شماره بالا-راست',
    hintEn: 'Photo in the middle, logo bow-tie around it, name top-left, episode top-right',
    build: ep => {
      const layers: Layer[] = [];
      // bow-tie: two triangles pointing at the photo, logo on each wing
      const wing = { fill: '#0d2260', fill2: '#1d49c4', angle: 90, strokeColor: BRAND_BLUE, strokeWidth: 7 };
      const triL = newShape('triangle', { name: 'پاپیون چپ', x: 40, y: 190, w: 380, h: 340, rot: 90, ...wing });
      const triR = newShape('triangle', { name: 'پاپیون راست', x: 860, y: 190, w: 380, h: 340, rot: -90, ...wing });
      layers.push(triL, triR);
      layers.push(brandMark(70, 270, 180, -6), brandMark(1030, 270, 180, 6, true));
      const photo = newImage(null, 760, 428, 'عکس کلیپ', 'عکس کلیپ را اینجا بنداز یا بچسبون');
      photo.x = (CW - 760) / 2;
      photo.y = 226;
      photo.radius = 26;
      photo.borderColor = '#ffffff';
      photo.borderWidth = 8;
      photo.shadow = { color: 'rgba(0,0,0,0.6)', blur: 30, x: 0, y: 12 };
      layers.push(photo);
      layers.push(
        newText(channelName(), { name: 'اسم', x: 40, y: 28, w: 640, size: 92, align: 'left', color: '#ffffff', strokeWidth: 9 }),
        newText(episodeText(ep), { name: 'شماره قسمت', x: CW - 40 - 360, y: 28, w: 360, size: 104, align: 'right', color: '#ffd23f', strokeWidth: 9 })
      );
      return { bg: { type: 'radial', c1: '#1d3a8f', c2: '#060b1f', angle: 0 }, layers, vignette: 0.4 };
    }
  },
  {
    id: 'vs',
    fa: 'مقابله‌ی دو نفر (VS)',
    en: 'Versus split',
    hintFa: 'دو عکس با خط کج وسط و بج VS',
    hintEn: 'Two photos split by a slanted line with a VS badge',
    build: () => {
      const a = newImage(null, 760, 720, 'عکس راست', 'عکس ۱');
      a.x = 0;
      a.y = 0;
      const b = newImage(null, 760, 720, 'عکس چپ', 'عکس ۲');
      b.x = 520;
      b.y = 0;
      const grid = newGrid('vs');
      grid.width = 12;
      grid.color = '#ffd23f';
      grid.style = 'neon';
      const vs = newShape('burst', { name: 'VS', x: CW / 2 - 110, y: CH / 2 - 110, w: 220, h: 220, fill: '#ff3b3b', fill2: '#ff8a00', strokeColor: '#ffffff', strokeWidth: 8 });
      const t = newText('VS', { name: 'متن VS', x: CW / 2 - 100, y: CH / 2 - 62, w: 200, size: 110, strokeWidth: 8 });
      return { bg: defaultBg(), layers: [a, b, grid, vs, t], vignette: 0.3 };
    }
  },
  {
    id: 'bigtext',
    fa: 'متن درشت + سوژه',
    en: 'Big text + subject',
    hintFa: 'متن درشت سمت راست، عکس سوژه سمت چپ، فلش جلب توجه',
    hintEn: 'Large text on the right, subject photo on the left, attention arrow',
    build: () => {
      const photo = newImage(null, 640, 720, 'سوژه', 'عکس سوژه');
      photo.x = 0;
      photo.y = 0;
      const shade = newShape('rect', { name: 'سایه‌ی پشت متن', x: 560, y: 0, w: 720, h: 720, fill: '#000000', fill2: '#000000', gradient: false });
      shade.opacity = 0.55;
      const t = newText('باورت نمی‌شه!', { name: 'متن اصلی', x: 640, y: 190, w: 600, size: 130, color: '#ffe14a', strokeWidth: 12 });
      const arrow = newShape('arrow', { name: 'فلش', x: 470, y: 480, w: 260, h: 150, rot: -18, fill: '#ff3b3b', fill2: '#ff7a00', strokeColor: '#ffffff', strokeWidth: 8 });
      return { bg: { type: 'solid', c1: '#101010', c2: '#101010', angle: 0 }, layers: [photo, shade, t, arrow], vignette: 0.25 };
    }
  },
  {
    id: 'hashgrid',
    fa: 'شبکه‌ی هشتگ (چند عکس)',
    en: 'Hash grid (multi photo)',
    hintFa: 'خط‌های هشتگ مثل نقاشی روی یک عکس بزرگ، با بخش‌های قابل محو شدن',
    hintEn: 'Your sketch-style hash lines over one big photo with fadeable zones',
    build: () => {
      const photo = newImage(null, CW, CH, 'عکس پس‌زمینه', 'عکس بزرگ');
      photo.x = 0;
      photo.y = 0;
      const grid = newGrid('hash');
      grid.cells['0-0'] = { mode: 'dark', amount: 0.7, dir: 'down', color: '#000000' };
      grid.cells['2-2'] = { mode: 'blur', amount: 0.7, dir: 'down', color: '#000000' };
      const t = newText('عنوان کوتاه', { name: 'متن', x: 380, y: 270, w: 520, size: 120, strokeWidth: 12 });
      return { bg: defaultBg(), layers: [photo, grid, t], vignette: 0.2 };
    }
  },
  {
    id: 'blank',
    fa: 'بوم خالی',
    en: 'Blank canvas',
    hintFa: 'از صفر شروع کن',
    hintEn: 'Start from scratch',
    build: () => emptyScene()
  }
];

export const BRAND_BLUE_COLORS = { a: BRAND_BLUE, b: BRAND_BLUE2 };

/** These two templates use the channel name/logo, so they are listed only after the branding is filled in. */
export const BRANDED_TEMPLATE_IDS = ['sef', 'bowtie'];

/** Templates shown in the menu: the 5 neutral ones, plus the branded ones once the channel name or logo is set. */
export const visibleTemplates = (): TemplateInfo[] => {
  const b = getBranding();
  const branded = !!(b.name.trim() || b.logo);
  return branded ? TEMPLATES : TEMPLATES.filter(t => !BRANDED_TEMPLATE_IDS.includes(t.id));
};
