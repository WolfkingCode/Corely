/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CW, CH, LOGO_ASSET_ID, Scene, makeCanvas, migrateLegacyLogoId, uid } from './model';
import { renderToCanvas, AssetMap, DrawableImage } from './render';
import { getBranding } from './branding';

// Everything the Thumbnail Creator keeps on this computer: project list + pictures (IndexedDB, with an in-memory fallback).

export interface ProjectMeta {
  title: string; // the video title (used by the checks and the AI)
  episode: string;
  niche: string;
  message: string; // what the thumbnail should say (for the "no title" test)
  channel: string; // channel name shown in the mockups
}
export const emptyMeta = (): ProjectMeta => ({ title: '', episode: '', niche: '', message: '', channel: '' });
export interface ProjectRecord {
  id: string;
  name: string;
  updatedAt: number;
  scene: Scene;
  thumb: string; // small jpeg data URL
  meta: ProjectMeta;
}

const DB_NAME = 'corely-thumbnails';
const memAssets = new Map<string, Blob>();
const memProjects = new Map<string, ProjectRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise(resolve => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets');
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb().then(
    db =>
      new Promise<T | null>(resolve => {
        if (!db) return resolve(null);
        try {
          const req = run(db.transaction(store, mode).objectStore(store));
          req.onsuccess = () => resolve(req.result as T);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      })
  );
}

export async function putAsset(id: string, blob: Blob): Promise<void> {
  memAssets.set(id, blob);
  await tx('assets', 'readwrite', s => s.put(blob, id));
}
export async function getAsset(id: string): Promise<Blob | null> {
  const r = await tx<Blob>('assets', 'readonly', s => s.get(id));
  return r || memAssets.get(id) || null;
}
export async function putProject(rec: ProjectRecord): Promise<void> {
  memProjects.set(rec.id, rec);
  await tx('projects', 'readwrite', s => s.put(rec));
}
export async function getProject(id: string): Promise<ProjectRecord | null> {
  const r = (await tx<ProjectRecord>('projects', 'readonly', s => s.get(id))) || memProjects.get(id) || null;
  return r ? { ...r, scene: migrateLegacyLogoId(r.scene) } : null;
}
export async function listProjects(): Promise<ProjectRecord[]> {
  const r = await tx<ProjectRecord[]>('projects', 'readonly', s => s.getAll());
  const map = new Map<string, ProjectRecord>();
  for (const p of memProjects.values()) map.set(p.id, p);
  for (const p of r || []) map.set(p.id, p);
  return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function deleteProject(id: string): Promise<void> {
  memProjects.delete(id);
  await tx('projects', 'readwrite', s => s.delete(id));
}

// ---------- fonts ----------

const ARABIC_RANGE = 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC';
const LATIN_RANGE = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';

const baseUrl = () => {
  try {
    return (import.meta as any).env?.BASE_URL || '/';
  } catch {
    return '/';
  }
};

let fontsPromise: Promise<void> | null = null;
/** Loads the bundled Vazirmatn (400/700/900) so Persian text looks the same on every computer. */
export function loadThumbFonts(): Promise<void> {
  if (fontsPromise) return fontsPromise;
  fontsPromise = (async () => {
    try {
      if (typeof FontFace === 'undefined' || !document.fonts) return;
      const loads: Promise<unknown>[] = [];
      for (const weight of [400, 700, 900]) {
        for (const [subset, range] of [['arabic', ARABIC_RANGE], ['latin', LATIN_RANGE]] as const) {
          const face = new FontFace('Vazirmatn Thumb', `url(${baseUrl()}fonts/vazirmatn-${subset}-${weight}-normal.woff2) format("woff2")`, {
            weight: String(weight),
            unicodeRange: range
          });
          loads.push(
            face
              .load()
              .then(f => document.fonts.add(f))
              .catch(() => undefined)
          );
        }
      }
      await Promise.all(loads);
    } catch {
      /* the fallback fonts are used */
    }
  })();
  return fontsPromise;
}

// ---------- pictures ----------

export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    img.src = url;
  });
}

/** The user's own logo (from Settings > Thumbnail Creator > Channel branding). Null when none is set. */
export async function loadLogo(): Promise<HTMLImageElement | null> {
  const src = getBranding().logo;
  if (!src) return null;
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      // never leave the project waiting forever for the logo
      const t = setTimeout(() => reject(new Error('logo timeout')), 6000);
      img.onload = () => {
        clearTimeout(t);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(t);
        reject(new Error('logo'));
      };
      img.src = src;
    });
  } catch {
    return null;
  }
}

/** Old installs used the built-in SEF logo file; it is read once so it can move into the branding settings. */
export async function loadLegacySefLogoDataUrl(): Promise<string> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const t = setTimeout(() => reject(new Error('timeout')), 3000);
      el.onload = () => {
        clearTimeout(t);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(t);
        reject(new Error('logo'));
      };
      el.src = `${baseUrl()}sef-logo.png`;
    });
    const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = makeCanvas(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } catch {
    return '';
  }
}

const MAX_SIDE = 2560;
/** Reads a picture the user added; very large pictures are shrunk so the project stays light. */
export async function importImage(file: Blob): Promise<{ id: string; img: HTMLImageElement; blob: Blob }> {
  let img = await loadImageFromBlob(file);
  let blob: Blob = file;
  const big = Math.max(img.naturalWidth, img.naturalHeight) > MAX_SIDE;
  if (big || file.size > 6 * 1024 * 1024) {
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = makeCanvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const keepAlpha = /png|webp|gif/i.test(file.type);
    const out = await new Promise<Blob | null>(res => c.toBlob(res, keepAlpha ? 'image/png' : 'image/jpeg', 0.92));
    if (out) {
      blob = out;
      img = await loadImageFromBlob(out);
    }
  }
  const id = uid('img');
  await putAsset(id, blob);
  return { id, img, blob };
}

/** Loads every picture a scene uses into the asset map (missing ones are skipped). */
export async function loadSceneAssets(scene: Scene, assets: AssetMap): Promise<boolean> {
  let changed = false;
  for (const l of scene.layers) {
    if (l.kind !== 'image' || !l.assetId || assets.has(l.assetId)) continue;
    if (l.assetId === LOGO_ASSET_ID) {
      const logo = await loadLogo();
      if (logo) {
        assets.set(LOGO_ASSET_ID, logo as DrawableImage);
        changed = true;
      }
      continue;
    }
    const blob = await getAsset(l.assetId);
    if (!blob) continue;
    try {
      assets.set(l.assetId, (await loadImageFromBlob(blob)) as DrawableImage);
      changed = true;
    } catch {
      /* skip */
    }
  }
  return changed;
}

/** Small preview of a scene for the project list. */
export function makeThumb(scene: Scene, assets: AssetMap): string {
  try {
    return renderToCanvas(scene, assets, 320, 180).toDataURL('image/jpeg', 0.7);
  } catch {
    return '';
  }
}

export const SIZE_LIMIT_BYTES = 2 * 1024 * 1024;

/** PNG of the real 1280x720 canvas. */
export function canvasToBlob(c: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Blob | null> {
  return new Promise(res => c.toBlob(res, type, quality));
}

/** JPEG under 2 MB (YouTube's limit): lowers the quality step by step until it fits. */
export async function jpegUnderLimit(c: HTMLCanvasElement): Promise<Blob | null> {
  let best: Blob | null = null;
  for (const q of [0.95, 0.9, 0.85, 0.8, 0.72, 0.64, 0.55]) {
    best = await canvasToBlob(c, 'image/jpeg', q);
    if (best && best.size <= SIZE_LIMIT_BYTES - 20 * 1024) return best;
  }
  return best;
}

export { CW, CH };
