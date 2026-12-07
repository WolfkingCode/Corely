/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CW, CH, Layer, Scene, ShapeKind, SHAPE_NAMES, clamp, fitText, newShape, newText } from './model';

// Structured corrections the AI can ask for. Everything it returns is checked here; anything unknown or out of range is dropped (never guessed).

export type AiFix =
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'resize'; id: string; w: number; h: number }
  | { op: 'color'; id: string; color: string }
  | { op: 'text'; id: string; text: string }
  | { op: 'delete'; id: string }
  | { op: 'addText'; text: string; x: number; y: number; size: number; color: string }
  | { op: 'addShape'; shape: ShapeKind; x: number; y: number; w: number; h: number; color: string };

export interface FixParse {
  fixes: AiFix[];
  rejected: number;
  summary: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const MAX_FIXES = 12;

/** A compact description of the scene for the AI: ids, kinds, boxes, colours and texts. */
export function sceneForAi(scene: Scene): string {
  const list = scene.layers
    .filter(l => l.kind !== 'grid')
    .map(l => {
      const base: Record<string, unknown> = { id: l.id, name: l.name, kind: l.kind, x: Math.round(l.x), y: Math.round(l.y), w: Math.round(l.w), h: Math.round(l.h), visible: l.visible, locked: l.locked };
      if (l.kind === 'text') Object.assign(base, { text: l.text, color: l.color, size: l.size });
      if (l.kind === 'shape') Object.assign(base, { shape: l.shape, color: l.fill });
      if (l.kind === 'image') Object.assign(base, { hasPicture: !!l.assetId });
      return base;
    });
  return JSON.stringify({ canvas: { w: CW, h: CH }, layers: list });
}

/** Reads the AI's answer. Returns null when it is not the expected JSON at all (the caller must then change nothing and say so). */
export function validateFixes(raw: unknown, scene: Scene): FixParse | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { fixes?: unknown; summary?: unknown };
  if (!Array.isArray(obj.fixes)) return null;
  const byId = new Map<string, Layer>(scene.layers.map(l => [l.id, l]));
  const fixes: AiFix[] = [];
  let rejected = 0;
  for (const it of obj.fixes.slice(0, MAX_FIXES + 20)) {
    if (fixes.length >= MAX_FIXES) {
      rejected++;
      continue;
    }
    const f = it as Record<string, unknown>;
    const op = f && typeof f === 'object' ? f.op : null;
    const target = typeof f?.id === 'string' ? byId.get(f.id) : undefined;
    const editable = !!target && target.kind !== 'grid' && !target.locked;
    if (op === 'move' && editable) {
      const x = num(f.x);
      const y = num(f.y);
      if (x === null || y === null) rejected++;
      else fixes.push({ op, id: target!.id, x: clamp(x, -200, CW), y: clamp(y, -200, CH) });
    } else if (op === 'resize' && editable) {
      const w = num(f.w);
      const h = num(f.h);
      if (w === null || h === null) rejected++;
      else fixes.push({ op, id: target!.id, w: clamp(w, 20, CW * 1.5), h: clamp(h, 20, CH * 1.5) });
    } else if (op === 'color' && editable && (target!.kind === 'text' || target!.kind === 'shape') && typeof f.color === 'string' && HEX.test(f.color.trim())) {
      fixes.push({ op, id: target!.id, color: f.color.trim().toLowerCase() });
    } else if (op === 'text' && editable && target!.kind === 'text' && typeof f.text === 'string' && f.text.trim() && f.text.length <= 80) {
      fixes.push({ op, id: target!.id, text: f.text.trim() });
    } else if (op === 'delete' && editable) {
      fixes.push({ op, id: target!.id });
    } else if (op === 'addText' && typeof f.text === 'string' && f.text.trim() && f.text.length <= 80) {
      const x = num(f.x) ?? 60;
      const y = num(f.y) ?? 60;
      const size = clamp(num(f.size) ?? 100, 30, 220);
      const color = typeof f.color === 'string' && HEX.test(f.color.trim()) ? f.color.trim().toLowerCase() : '#ffffff';
      fixes.push({ op, text: f.text.trim(), x: clamp(x, 0, CW - 100), y: clamp(y, 0, CH - 60), size, color });
    } else if (op === 'addShape' && typeof f.shape === 'string' && f.shape in SHAPE_NAMES) {
      const x = num(f.x) ?? 100;
      const y = num(f.y) ?? 100;
      const w = clamp(num(f.w) ?? 200, 20, CW);
      const h = clamp(num(f.h) ?? 200, 8, CH);
      const color = typeof f.color === 'string' && HEX.test(f.color.trim()) ? f.color.trim().toLowerCase() : '#ff3b3b';
      fixes.push({ op, shape: f.shape as ShapeKind, x: clamp(x, 0, CW - 20), y: clamp(y, 0, CH - 8), w, h, color });
    } else rejected++;
  }
  return { fixes, rejected, summary: typeof obj.summary === 'string' ? obj.summary.slice(0, 300) : '' };
}

/** Applies validated fixes to a scene (pure: returns a new scene). `applied` counts the fixes that changed something. */
export function applyAiFixes(scene: Scene, fixes: AiFix[]): { scene: Scene; applied: number } {
  let layers = scene.layers.slice();
  let applied = 0;
  const patch = (id: string, fn: (l: Layer) => Layer | null) => {
    const i = layers.findIndex(l => l.id === id);
    if (i < 0) return;
    const out = fn(layers[i]);
    if (out === null) return;
    layers[i] = out;
    applied++;
  };
  for (const f of fixes) {
    if (f.op === 'move') patch(f.id, l => ({ ...l, x: Math.round(f.x), y: Math.round(f.y) }) as Layer);
    else if (f.op === 'resize') patch(f.id, l => (l.kind === 'text' ? fitText({ ...l, w: Math.round(f.w) }) : ({ ...l, w: Math.round(f.w), h: Math.round(f.h) } as Layer)));
    else if (f.op === 'color') patch(f.id, l => (l.kind === 'text' ? { ...l, color: f.color } : l.kind === 'shape' ? { ...l, fill: f.color, fill2: f.color, gradient: false } : null));
    else if (f.op === 'text') patch(f.id, l => (l.kind === 'text' ? fitText({ ...l, text: f.text }) : null));
    else if (f.op === 'delete') {
      const before = layers.length;
      layers = layers.filter(l => l.id !== f.id);
      if (layers.length < before) applied++;
    } else if (f.op === 'addText') {
      layers.push(newText(f.text, { x: Math.round(f.x), y: Math.round(f.y), size: Math.round(f.size), color: f.color }));
      applied++;
    } else if (f.op === 'addShape') {
      layers.push(newShape(f.shape, { x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h), fill: f.color, fill2: f.color, gradient: false }));
      applied++;
    }
  }
  return { scene: { ...scene, layers }, applied };
}

export const describeFix = (f: AiFix, scene: Scene, tx: (fa: string, en: string) => string): string => {
  const name = 'id' in f ? scene.layers.find(l => l.id === f.id)?.name || '' : '';
  switch (f.op) {
    case 'move': return tx(`جابه‌جایی «${name}»`, `Move "${name}"`);
    case 'resize': return tx(`تغییر اندازه‌ی «${name}»`, `Resize "${name}"`);
    case 'color': return tx(`تغییر رنگ «${name}» به ${f.color}`, `Recolour "${name}" to ${f.color}`);
    case 'text': return tx(`تغییر متن «${name}» به «${f.text}»`, `Change text of "${name}" to "${f.text}"`);
    case 'delete': return tx(`حذف «${name}»`, `Delete "${name}"`);
    case 'addText': return tx(`اضافه کردن متن «${f.text}»`, `Add text "${f.text}"`);
    case 'addShape': return tx(`اضافه کردن شکل (${SHAPE_NAMES[f.shape]})`, `Add shape (${SHAPE_NAMES[f.shape]})`);
  }
};
