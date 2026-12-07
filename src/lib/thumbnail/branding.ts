/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Channel branding and the Thumbnail Creator settings. They live in Settings (not in the project), so a fresh install is neutral.

export interface Branding {
  name: string; // channel name
  logo: string; // data URL of the user's logo ('' = none)
  episodeLabel: string; // prefix of the episode number, e.g. "#" or "قسمت"
}

export const BRANDING_KEY = 'v3_thumb_branding';
export const AUTOSAVE_KEY = 'v3_thumb_autosave';
export const TOUR_KEY = 'v3_thumb_tour_done';
export const BRAND_MIGRATED_KEY = 'v3_thumb_brand_migrated';
export const THUMB_SETTINGS_EVENT = 'corely-thumb-settings';

export const emptyBranding = (): Branding => ({ name: '', logo: '', episodeLabel: '#' });

export function getBranding(): Branding {
  try {
    const raw = localStorage.getItem(BRANDING_KEY);
    if (!raw) return emptyBranding();
    const j = JSON.parse(raw) as Partial<Branding>;
    return {
      name: typeof j.name === 'string' ? j.name : '',
      logo: typeof j.logo === 'string' && j.logo.startsWith('data:image/') ? j.logo : '',
      episodeLabel: typeof j.episodeLabel === 'string' ? j.episodeLabel : '#'
    };
  } catch {
    return emptyBranding();
  }
}

/** Saves the branding. Returns false when the browser storage is full (a big logo can do that). */
export function setBranding(b: Branding): boolean {
  try {
    localStorage.setItem(BRANDING_KEY, JSON.stringify(b));
    window.dispatchEvent(new Event(THUMB_SETTINGS_EVENT));
    return true;
  } catch {
    return false;
  }
}
export const hasBranding = (b: Branding = getBranding()) => !!(b.name.trim() || b.logo);

/** Auto-save is on unless the user turned it off. */
export function getAutosave(): boolean {
  try {
    return localStorage.getItem(AUTOSAVE_KEY) !== '0';
  } catch {
    return true;
  }
}
export function setAutosave(on: boolean) {
  try {
    localStorage.setItem(AUTOSAVE_KEY, on ? '1' : '0');
    window.dispatchEvent(new Event(THUMB_SETTINGS_EVENT));
  } catch {
    /* ignore */
  }
}

/** Shrinks a picture to a small PNG data URL (so it fits in the settings storage). */
export function fileToLogoDataUrl(file: Blob, max = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    img.src = url;
  });
}
