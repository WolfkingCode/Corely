/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Scene } from './model';
import type { AssetMap } from './render';
import { ProjectMeta, makeThumb, putProject } from './store';
import { getAutosave } from './branding';

// Unsaved Thumbnail Creator work lives here (not in the React component), so it survives leaving the panel
// and so the desktop app can ask about it when the user really quits (tray > Exit).

export const CURRENT_KEY = 'v3_thumb_current';

export interface PendingProject {
  id: string;
  name: string;
  scene: Scene;
  meta: ProjectMeta;
  assets: AssetMap;
}

let pending: PendingProject | null = null;

export const setPending = (p: PendingProject | null) => {
  pending = p;
};
export const getPending = () => pending;

/** Writes the waiting project to storage. True when there was nothing to save or it was saved. */
export async function flushPending(): Promise<boolean> {
  const p = pending;
  if (!p) return true;
  try {
    await putProject({ id: p.id, name: p.name, updatedAt: Date.now(), scene: p.scene, thumb: makeThumb(p.scene, p.assets), meta: p.meta });
    try {
      localStorage.setItem(CURRENT_KEY, p.id);
    } catch {
      /* ignore */
    }
    if (pending === p) pending = null;
    return true;
  } catch {
    return false;
  }
}

// The Electron main process asks these through executeJavaScript when the user really exits the app.
if (typeof window !== 'undefined') {
  const w = window as unknown as Record<string, unknown>;
  w.__corelyThumbQuitState = () => ({ pending: !!pending, autosave: getAutosave() });
  w.__corelyThumbSave = () => flushPending();
}
