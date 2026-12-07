/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CW,
  CH,
  Background,
  Cell,
  CellFx,
  GridLayer,
  ImageLayer,
  Layer,
  Scene,
  ShapeLayer,
  TextLayer,
  fontString,
  getMeasureCtx,
  gridCells,
  hasArabicScript,
  layerCenter,
  layoutText,
  makeCanvas,
  textLineHeightPx
} from './model';

export type DrawableImage = CanvasImageSource & { width: number; height: number };
export type AssetMap = Map<string, DrawableImage>;

export interface RenderOpts {
  assets: AssetMap;
  /** Show empty photo frames and "loading" boxes (editor only) */
  editing?: boolean;
  /** Layer ids that must not be drawn (used by the checks) */
  hideIds?: Set<string>;
}

const BLEND: Record<string, GlobalCompositeOperation> = {
  normal: 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  lighten: 'lighten',
  'soft-light': 'soft-light'
};

type Ctx = CanvasRenderingContext2D;

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

/** Start/end points of a CSS-like gradient line (angle 90 = to the right, 180 = down) across a box. */
function gradLine(cx: number, cy: number, w: number, h: number, angle: number) {
  const a = ((angle - 90) * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return { x0: cx - dx * half, y0: cy - dy * half, x1: cx + dx * half, y1: cy + dy * half };
}

function drawBackground(ctx: Ctx, bg: Background) {
  if (bg.type === 'solid') {
    ctx.fillStyle = bg.c1;
  } else if (bg.type === 'radial') {
    const g = ctx.createRadialGradient(CW / 2, CH / 2, 0, CW / 2, CH / 2, Math.hypot(CW, CH) / 2);
    g.addColorStop(0, bg.c1);
    g.addColorStop(1, bg.c2);
    ctx.fillStyle = g;
  } else {
    const l = gradLine(CW / 2, CH / 2, CW, CH, bg.angle);
    const g = ctx.createLinearGradient(l.x0, l.y0, l.x1, l.y1);
    g.addColorStop(0, bg.c1);
    g.addColorStop(1, bg.c2);
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, CW, CH);
}

function applyShadow(ctx: Ctx, l: Layer) {
  if (!l.shadow) return;
  ctx.shadowColor = l.shadow.color;
  ctx.shadowBlur = l.shadow.blur;
  ctx.shadowOffsetX = l.shadow.x;
  ctx.shadowOffsetY = l.shadow.y;
}
const noShadow = (ctx: Ctx) => {
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
};

// ---------- letter frames ----------

const LETTER_FONT = '900 600px Impact, "Arial Black", "Vazirmatn Thumb", sans-serif';

/** Moves and scales the context so that the glyph of `ch` exactly fills the box (x, y, w, h). False when the glyph has no size. */
function letterBox(ctx: Ctx, ch: string, x: number, y: number, w: number, h: number): number {
  ctx.font = LETTER_FONT;
  const m = ctx.measureText(ch);
  const gw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const gh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  if (!(gw > 0) || !(gh > 0)) return 0;
  ctx.translate(x, y);
  ctx.scale(w / gw, h / gh);
  ctx.translate(m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return (w / gw + h / gh) / 2;
}
function fillLetter(ctx: Ctx, ch: string, x: number, y: number, w: number, h: number) {
  ctx.save();
  if (letterBox(ctx, ch, x, y, w, h)) ctx.fillText(ch, 0, 0);
  ctx.restore();
}
function strokeLetter(ctx: Ctx, ch: string, x: number, y: number, w: number, h: number, lineWidth: number) {
  ctx.save();
  const k = letterBox(ctx, ch, x, y, w, h);
  if (k) {
    ctx.lineWidth = lineWidth / k;
    ctx.lineJoin = 'round';
    ctx.strokeText(ch, 0, 0);
  }
  ctx.restore();
}

// ---------- image ----------

function drawImageLayer(ctx: Ctx, l: ImageLayer, opts: RenderOpts) {
  const img = l.assetId ? opts.assets.get(l.assetId) : undefined;
  const x = -l.w / 2;
  const y = -l.h / 2;
  if (!img) {
    if (!opts.editing) return;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    if (l.clip) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      fillLetter(ctx, l.clip, x, y, l.w, l.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.setLineDash([16, 12]);
      strokeLetter(ctx, l.clip, x, y, l.w, l.h, 4);
      ctx.setLineDash([]);
    } else {
      rr(ctx, x, y, l.w, l.h, l.radius);
      ctx.fill();
      ctx.setLineDash([16, 12]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const label = l.assetId ? '…' : l.placeholder || 'عکس';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `700 ${Math.max(18, Math.min(34, l.w / 14))}px "Vazirmatn Thumb", Vazirmatn, Tahoma, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (hasArabicScript(label)) ctx.direction = 'rtl';
    ctx.fillText(label, 0, 0, Math.max(40, l.w * (l.clip ? 0.5 : 1) - 30));
    ctx.restore();
    return;
  }
  const iw = img.width;
  const ih = img.height;
  const scale = Math.max(l.w / iw, l.h / ih) * l.zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const f = l.filters;
  const filter: string[] = [];
  if (f.brightness !== 100) filter.push(`brightness(${f.brightness}%)`);
  if (f.contrast !== 100) filter.push(`contrast(${f.contrast}%)`);
  if (f.saturate !== 100) filter.push(`saturate(${f.saturate}%)`);
  if (f.gray > 0) filter.push(`grayscale(${f.gray}%)`);
  if (f.blur > 0) filter.push(`blur(${f.blur}px)`);

  // The picture is cropped into its own frame first, so the shadow follows the real shape (also for cut-out PNGs)
  const fw = Math.max(1, Math.ceil(l.w));
  const fh = Math.max(1, Math.ceil(l.h));
  const off = makeCanvas(fw, fh);
  const o = off.getContext('2d') as Ctx;
  o.save();
  if (l.radius > 0) rr(o, 0, 0, l.w, l.h, l.radius);
  else {
    o.beginPath();
    o.rect(0, 0, l.w, l.h);
  }
  o.clip();
  if (filter.length) o.filter = filter.join(' ');
  if (l.flipX) {
    o.translate(l.w, 0);
    o.scale(-1, 1);
  }
  o.drawImage(img, (l.w - dw) * l.ox, (l.h - dh) * l.oy, dw, dh);
  o.restore();
  if (l.clip) {
    // the picture only exists inside the letter: border first (inner half only survives), then cut to the letter shape
    o.save();
    if (l.borderWidth > 0) {
      o.strokeStyle = l.borderColor;
      strokeLetter(o, l.clip, 0, 0, l.w, l.h, l.borderWidth * 2);
    }
    o.globalCompositeOperation = 'destination-in';
    o.fillStyle = '#000';
    fillLetter(o, l.clip, 0, 0, l.w, l.h);
    o.restore();
  }
  ctx.save();
  applyShadow(ctx, l);
  ctx.drawImage(off, x, y, l.w, l.h);
  ctx.restore();
  if (l.borderWidth > 0 && !l.clip) {
    ctx.save();
    noShadow(ctx);
    ctx.lineWidth = l.borderWidth;
    ctx.strokeStyle = l.borderColor;
    rr(ctx, x + l.borderWidth / 2, y + l.borderWidth / 2, l.w - l.borderWidth, l.h - l.borderWidth, Math.max(0, l.radius - l.borderWidth / 2));
    ctx.stroke();
    ctx.restore();
  }
}

// ---------- text ----------

function drawTextLayer(ctx: Ctx, l: TextLayer) {
  const m = getMeasureCtx();
  const lines = layoutText(m, l);
  const pad = l.bg ? l.bgPad : 0;
  const x0 = -l.w / 2;
  const y0 = -l.h / 2;
  if (l.bg) {
    ctx.save();
    noShadow(ctx);
    ctx.fillStyle = l.bg;
    rr(ctx, x0, y0, l.w, l.h, l.bgRadius);
    ctx.fill();
    ctx.restore();
  }
  ctx.font = fontString(l);
  ctx.textBaseline = 'middle';
  ctx.textAlign = l.align;
  ctx.direction = hasArabicScript(l.text) ? 'rtl' : 'ltr';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const lh = textLineHeightPx(l);
  const ax = l.align === 'left' ? x0 + pad : l.align === 'right' ? x0 + l.w - pad : 0;
  lines.forEach((line, i) => {
    const y = y0 + pad + (i + 0.5) * lh;
    if (l.strokeWidth > 0) {
      ctx.save();
      applyShadow(ctx, l);
      ctx.lineWidth = l.strokeWidth * 2;
      ctx.strokeStyle = l.strokeColor;
      ctx.strokeText(line, ax, y);
      ctx.restore();
      ctx.fillStyle = l.color;
      ctx.fillText(line, ax, y);
    } else {
      ctx.save();
      applyShadow(ctx, l);
      ctx.fillStyle = l.color;
      ctx.fillText(line, ax, y);
      ctx.restore();
    }
  });
  ctx.direction = 'ltr';
}

// ---------- shapes ----------

function polyStar(ctx: Ctx, w: number, h: number, points: number, inner: number) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 1 : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    const px = Math.cos(a) * r * (w / 2);
    const py = Math.sin(a) * r * (h / 2);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function shapePath(ctx: Ctx, l: ShapeLayer) {
  const w = l.w;
  const h = l.h;
  switch (l.shape) {
    case 'rect':
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, h);
      break;
    case 'rounded':
      rr(ctx, -w / 2, -h / 2, w, h, l.radius);
      break;
    case 'line':
      rr(ctx, -w / 2, -h / 2, w, h, h / 2);
      break;
    case 'ellipse':
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case 'ring': {
      const inset = l.strokeWidth / 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(1, w / 2 - inset), Math.max(1, h / 2 - inset), 0, 0, Math.PI * 2);
      break;
    }
    case 'triangle':
      ctx.beginPath();
      ctx.moveTo(0, -h / 2);
      ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(-w / 2, h / 2);
      ctx.closePath();
      break;
    case 'diamond':
      ctx.beginPath();
      ctx.moveTo(0, -h / 2);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(0, h / 2);
      ctx.lineTo(-w / 2, 0);
      ctx.closePath();
      break;
    case 'star':
      polyStar(ctx, w, h, 5, 0.45);
      break;
    case 'burst':
      polyStar(ctx, w, h, 14, 0.78);
      break;
    case 'arrow': {
      const shaft = h * 0.38;
      const headX = w * 0.12;
      ctx.beginPath();
      ctx.moveTo(-w / 2, -shaft / 2);
      ctx.lineTo(headX, -shaft / 2);
      ctx.lineTo(headX, -h / 2);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(headX, h / 2);
      ctx.lineTo(headX, shaft / 2);
      ctx.lineTo(-w / 2, shaft / 2);
      ctx.closePath();
      break;
    }
  }
}

function drawShapeLayer(ctx: Ctx, l: ShapeLayer) {
  shapePath(ctx, l);
  applyShadow(ctx, l);
  if (l.shape === 'ring') {
    ctx.lineWidth = Math.max(1, l.strokeWidth);
    ctx.strokeStyle = l.strokeColor;
    if (l.dash) ctx.setLineDash([l.strokeWidth * 1.6, l.strokeWidth * 1.2]);
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }
  if (l.gradient) {
    const g = gradLine(0, 0, l.w, l.h, l.angle);
    const grad = ctx.createLinearGradient(g.x0, g.y0, g.x1, g.y1);
    grad.addColorStop(0, l.fill);
    grad.addColorStop(1, l.fill2);
    ctx.fillStyle = grad;
  } else ctx.fillStyle = l.fill;
  ctx.fill();
  if (l.strokeWidth > 0 && l.shape !== 'line') {
    noShadow(ctx);
    ctx.lineJoin = 'round';
    ctx.lineWidth = l.strokeWidth;
    ctx.strokeStyle = l.strokeColor;
    if (l.dash) ctx.setLineDash([l.strokeWidth * 1.6, l.strokeWidth * 1.2]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// ---------- grid dividers + zone effects ----------

function quadPath(ctx: Ctx, c: Cell) {
  ctx.beginPath();
  c.quad.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

function applyCellFx(ctx: Ctx, snap: CanvasImageSource, cell: Cell, fx: CellFx) {
  if (fx.mode === 'none' || fx.amount <= 0) return;
  const a = fx.amount;
  ctx.save();
  quadPath(ctx, cell);
  ctx.clip();
  if (fx.mode === 'blur') {
    ctx.drawImage(snap, 0, 0);
    ctx.filter = `blur(${Math.round(2 + a * 26)}px)`;
    ctx.drawImage(snap, 0, 0);
    ctx.filter = 'none';
  } else if (fx.mode === 'gray') {
    ctx.filter = `grayscale(${Math.round(a * 100)}%)`;
    ctx.drawImage(snap, 0, 0);
    ctx.filter = 'none';
  } else if (fx.mode === 'fade') {
    const xs = cell.quad.map(p => p.x);
    const ys = cell.quad.map(p => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    // transparent at the start edge, full colour at the far edge
    let g: CanvasGradient;
    if (fx.dir === 'down') g = ctx.createLinearGradient(0, y0, 0, y1);
    else if (fx.dir === 'up') g = ctx.createLinearGradient(0, y1, 0, y0);
    else if (fx.dir === 'right') g = ctx.createLinearGradient(x0, 0, x1, 0);
    else g = ctx.createLinearGradient(x1, 0, x0, 0);
    ctx.globalAlpha = Math.min(1, a * 1.1);
    g.addColorStop(0, hexA(fx.color, 0));
    g.addColorStop(1, fx.color);
    ctx.fillStyle = g;
    ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
  } else {
    ctx.globalAlpha = fx.mode === 'color' ? a * 0.85 : a * 0.9;
    ctx.fillStyle = fx.mode === 'dark' ? '#000000' : fx.mode === 'light' ? '#ffffff' : fx.color;
    ctx.fillRect(0, 0, CW, CH);
  }
  ctx.restore();
}

function hexA(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function strokeLine(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, g: GridLayer) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const draw = (off: number, w: number) => {
    ctx.beginPath();
    ctx.moveTo(x0 + nx * off, y0 + ny * off);
    ctx.lineTo(x1 + nx * off, y1 + ny * off);
    ctx.lineWidth = w;
    ctx.stroke();
  };
  ctx.lineCap = g.style === 'dashed' ? 'butt' : 'round';
  ctx.strokeStyle = g.color;
  if (g.style === 'dashed') ctx.setLineDash([g.width * 3, g.width * 2]);
  if (g.style === 'neon') {
    ctx.shadowColor = g.color;
    ctx.shadowBlur = 26;
    draw(0, g.width);
    draw(0, g.width);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    draw(0, Math.max(2, g.width * 0.35));
  } else if (g.style === 'double') {
    draw(-g.width * 0.9, Math.max(2, g.width * 0.5));
    draw(g.width * 0.9, Math.max(2, g.width * 0.5));
  } else draw(0, g.width);
  ctx.setLineDash([]);
}

function drawGridLayer(ctx: Ctx, l: GridLayer) {
  const cells = gridCells(l);
  const active = cells.filter(c => l.cells[c.key] && l.cells[c.key].mode !== 'none');
  if (active.length) {
    const snap = makeCanvas(CW, CH);
    (snap.getContext('2d') as Ctx).drawImage(ctx.canvas, 0, 0);
    for (const c of active) applyCellFx(ctx, snap, c, l.cells[c.key]);
  }
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, ctx.globalAlpha));
  const ext = 40;
  for (const v of l.vlines) {
    const sx = (v.x2 - v.x1) * CW;
    const x0 = v.x1 * CW - (sx / CH) * ext;
    const x1 = v.x2 * CW + (sx / CH) * ext;
    strokeLine(ctx, x0, -ext, x1, CH + ext, l);
  }
  for (const h of l.hlines) {
    const sy = (h.y2 - h.y1) * CH;
    const y0 = h.y1 * CH - (sy / CW) * ext;
    const y1 = h.y2 * CH + (sy / CW) * ext;
    strokeLine(ctx, -ext, y0, CW + ext, y1, l);
  }
  ctx.restore();
}

// ---------- scene ----------

export function drawLayer(ctx: Ctx, l: Layer, opts: RenderOpts) {
  ctx.save();
  ctx.globalAlpha = l.opacity;
  ctx.globalCompositeOperation = BLEND[l.blend] || 'source-over';
  if (l.kind === 'grid') {
    drawGridLayer(ctx, l);
    ctx.restore();
    return;
  }
  const c = layerCenter(l);
  ctx.translate(c.x, c.y);
  ctx.rotate((l.rot * Math.PI) / 180);
  if (l.kind === 'image') drawImageLayer(ctx, l, opts);
  else if (l.kind === 'text') drawTextLayer(ctx, l);
  else drawShapeLayer(ctx, l);
  ctx.restore();
}

export function renderScene(ctx: Ctx, scene: Scene, opts: RenderOpts) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, CW, CH);
  drawBackground(ctx, scene.bg);
  if (scene.vignette > 0) {
    const g = ctx.createRadialGradient(CW / 2, CH / 2, CH * 0.35, CW / 2, CH / 2, Math.hypot(CW, CH) / 2);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${scene.vignette})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CW, CH);
  }
  for (const l of scene.layers) {
    if (!l.visible) continue;
    if (opts.hideIds && opts.hideIds.has(l.id)) continue;
    drawLayer(ctx, l, opts);
  }
  ctx.restore();
}

/** Renders the whole scene to a new canvas of the given size (default full 1280x720). */
export function renderToCanvas(scene: Scene, assets: AssetMap, w = CW, h = CH, hideIds?: Set<string>): HTMLCanvasElement {
  const full = makeCanvas(CW, CH);
  renderScene(full.getContext('2d') as Ctx, scene, { assets, hideIds });
  if (w === CW && h === CH) return full;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d') as Ctx;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // step down in halves for a cleaner small preview (like the real feed)
  let src: HTMLCanvasElement = full;
  let cw = CW;
  let ch = CH;
  while (cw / 2 > w * 1.0001) {
    const nw = Math.round(cw / 2);
    const nh = Math.round(ch / 2);
    const tmp = makeCanvas(nw, nh);
    const tctx = tmp.getContext('2d') as Ctx;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(src, 0, 0, nw, nh);
    src = tmp;
    cw = nw;
    ch = nh;
  }
  ctx.drawImage(src, 0, 0, w, h);
  return out;
}
