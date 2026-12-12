/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ImagePlus, Type, Shapes, Grid3x3, Eye, EyeOff, Lock, Unlock, Trash2, Copy, ChevronUp, ChevronDown, Undo2, Redo2, ZoomIn, ZoomOut, Download,
  ClipboardCopy, FolderOpen, LayoutTemplate, Frame, Clock, Palette, ArrowUpToLine, ArrowDownToLine, Image as ImageIcon, Square, Stamp, SlidersHorizontal, ShieldCheck, Bot, Check, Save, HelpCircle
} from 'lucide-react';
import { AppSettings } from '../types';
import {
  CW, CH, GRID_PRESETS, defaultFilters, makeCanvas, LOGO_ASSET_ID, TEMPLATES, visibleTemplates, TIMESTAMP_ZONE, Layer, Scene, ShapeKind, SHAPE_NAMES, TextLayer, ImageLayer, GridLayer, Pt,
  clamp, clone, fitText, gridCells, layerCenter, layerHit, newGrid, newImage, newShape, newText, pointInQuad, rotatePoint, sortLines, toFaDigits, uid
} from '../lib/thumbnail/model';
import { AssetMap, DrawableImage, renderScene, renderToCanvas } from '../lib/thumbnail/render';
import {
  ProjectMeta, ProjectRecord, canvasToBlob, deleteProject, getAsset, loadImageFromBlob, emptyMeta, getProject, importImage, jpegUnderLimit, listProjects, loadLegacySefLogoDataUrl, loadLogo, loadSceneAssets, loadThumbFonts, makeThumb, putProject, SIZE_LIMIT_BYTES
} from '../lib/thumbnail/store';
import { BRAND_MIGRATED_KEY, THUMB_SETTINGS_EVENT, TOUR_KEY, getAutosave, getBranding, hasBranding, setBranding } from '../lib/thumbnail/branding';
import { CURRENT_KEY, flushPending, getPending, setPending } from '../lib/thumbnail/pending';
import { AiFix, applyAiFixes } from '../lib/thumbnail/fixes';
import Tour from './thumbnail/Tour';
import type { Fix } from '../lib/thumbnail/analysis';
import Inspector, { PresetPreview } from './thumbnail/Inspector';
import ChecksPanel, { MockupsModal } from './thumbnail/ChecksPanel';
import AiTab from './thumbnail/AiTab';
import AiEditBar from './thumbnail/AiEditBar';
import { aiEditImage, dataUrlToBlob } from '../lib/thumbnail/ai';
import ProjectsModal from './thumbnail/ProjectsModal';
import { Btn, inputCls } from './thumbnail/ui';

const SHAPES: ShapeKind[] = ['rect', 'rounded', 'ellipse', 'triangle', 'diamond', 'star', 'burst', 'arrow', 'ring', 'line'];

type DragState =
  | { type: 'move'; id: string; start: Pt; orig: { x: number; y: number }; key: string }
  | { type: 'resize'; id: string; h: string; orig: Layer; key: string; lock: boolean }
  | { type: 'rotate'; id: string; key: string }
  | { type: 'pan'; id: string; start: Pt; orig: { ox: number; oy: number }; key: string }
  | { type: 'vline'; i: number; part: 'top' | 'bottom' | 'mid'; key: string; start: Pt; orig: { x1: number; x2: number } }
  | { type: 'hline'; i: number; part: 'left' | 'right' | 'mid'; key: string; start: Pt; orig: { y1: number; y2: number } };

const KIND_ICON = (l: Layer) => (l.kind === 'text' ? <Type className="w-3.5 h-3.5" /> : l.kind === 'image' ? (l.assetId === LOGO_ASSET_ID ? <Stamp className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />) : l.kind === 'grid' ? <Grid3x3 className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />);

/** First run after the branding update: an install that already has work keeps its look (the old logo moves into the branding settings). */
async function migrateLegacyBranding() {
  try {
    if (localStorage.getItem(BRAND_MIGRATED_KEY)) return;
    const b = getBranding();
    if (b.logo) {
      localStorage.setItem(BRAND_MIGRATED_KEY, '1');
      return;
    }
    const hadWork = !!localStorage.getItem(CURRENT_KEY) || (await listProjects()).length > 0;
    if (!hadWork) {
      localStorage.setItem(BRAND_MIGRATED_KEY, '1');
      return;
    }
    const logo = await loadLegacySefLogoDataUrl();
    // no default name: an empty name stays empty; only the logo moves, and only if its file exists
    if (logo) {
      setBranding({ name: b.name, logo, episodeLabel: b.episodeLabel || '#' });
      localStorage.setItem(BRAND_MIGRATED_KEY, '1');
    }
  } catch {
    /* ignore */
  }
}

export default function ThumbnailCreatorPanel({ settings }: { settings: AppSettings }) {
  const isEn = settings.language === 'en';
  const tx = useCallback((fa: string, en: string) => (isEn ? en : fa), [isEn]);

  // ---------- scene + history ----------
  const [scene, setScene] = useState<Scene>(() => TEMPLATES[0].build(''));
  const sceneRef = useRef<Scene>(scene);
  const hist = useRef<{ past: Scene[]; future: Scene[]; key: string; t: number }>({ past: [], future: [], key: '', t: 0 });
  const [histTick, setHistTick] = useState(0);
  const [selId, setSelId] = useState<string | null>(null);
  const [selCell, setSelCell] = useState<string | null>(null);
  const assetsRef = useRef<AssetMap>(new Map());
  const [tick, setTick] = useState(0);
  const [meta, setMeta] = useState<ProjectMeta>(emptyMeta());
  const [name, setName] = useState(isEn ? 'New thumbnail' : 'تامنیل جدید');
  const [projectId, setProjectId] = useState<string>(() => {
    const waiting = getPending();
    if (waiting) return waiting.id;
    try {
      return localStorage.getItem(CURRENT_KEY) || uid('proj');
    } catch {
      return uid('proj');
    }
  });
  const [loaded, setLoaded] = useState(false);
  const [autosave, setAutosaveState] = useState<boolean>(() => getAutosave());
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setDirty(true);
  }, []);
  const [tourOpen, setTourOpen] = useState(false);
  const [tab, setTab] = useState<'props' | 'checks' | 'ai'>('props');
  const [menu, setMenu] = useState<null | 'template' | 'export' | 'shape' | 'grid'>(null);
  const [zoom, setZoom] = useState(1);
  const [guides, setGuides] = useState({ safe: false, time: true });
  const [snapGuide, setSnapGuide] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [message, setMessage] = useState('');
  const [mockups, setMockups] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projectsKey, setProjectsKey] = useState(0);
  const [boxSize, setBoxSize] = useState({ w: 800, h: 450 });
  const [compare, setCompare] = useState(false);
  // the scene as it was right before the last AI change (chat edit or "apply suggestions")
  const [aiSnap, setAiSnap] = useState<Scene | null>(null);
  const [snapShow, setSnapShow] = useState(false);
  const [aiKey, setAiKey] = useState(0);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);

  const stageBoxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileModeRef = useRef<'new' | 'replace'>('new');
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback((text: string) => {
    setMessage(text);
    if (msgTimer.current) clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMessage(''), 4500);
  }, []);

  const commit = useCallback((fn: (s: Scene) => Scene, key?: string) => {
    const prev = sceneRef.current;
    const next = fn(prev);
    if (next === prev) return;
    const h = hist.current;
    const now = Date.now();
    const merge = !!key && h.key === key && (key.startsWith('drag') || now - h.t < 800);
    if (!merge) {
      h.past.push(prev);
      if (h.past.length > 100) h.past.shift();
    }
    h.future = [];
    h.key = key || '';
    h.t = now;
    sceneRef.current = next;
    setScene(next);
    setHistTick(n => n + 1);
    markDirty();
  }, [markDirty]);

  const undo = useCallback(() => {
    const h = hist.current;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(sceneRef.current);
    h.key = '';
    sceneRef.current = prev;
    setScene(prev);
    setHistTick(n => n + 1);
    markDirty();
  }, [markDirty]);
  const redo = useCallback(() => {
    const h = hist.current;
    const next = h.future.pop();
    if (!next) return;
    h.past.push(sceneRef.current);
    h.key = '';
    sceneRef.current = next;
    setScene(next);
    setHistTick(n => n + 1);
    markDirty();
  }, [markDirty]);

  const applyPatch = (l: Layer, patch: Record<string, unknown>): Layer => {
    const n = { ...l, ...patch } as Layer;
    return n.kind === 'text' ? fitText({ ...n }) : n;
  };
  const patchLayer = useCallback(
    (id: string, patch: Record<string, unknown>, key?: string) => commit(s => ({ ...s, layers: s.layers.map(l => (l.id === id ? applyPatch(l, patch) : l)) }), key ? `${key}:${id}` : undefined),
    [commit]
  );
  const sel = scene.layers.find(l => l.id === selId) || null;

  // ---------- loading ----------
  const refit = () => {
    const s = sceneRef.current;
    if (!s.layers.some(l => l.kind === 'text')) return;
    const next = { ...s, layers: s.layers.map(l => (l.kind === 'text' ? fitText({ ...l }) : l)) };
    sceneRef.current = next;
    setScene(next);
  };

  const loadAssetsFor = useCallback(async (s: Scene) => {
    if (await loadSceneAssets(s, assetsRef.current)) setTick(n => n + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      await loadThumbFonts();
      migrateLegacyBranding(); // runs on the side; when it finishes the settings event refreshes the logo
      const waiting = getPending();
      let rec: ProjectRecord | null = null;
      try {
        rec = waiting && waiting.id === projectId ? null : await getProject(projectId);
      } catch {
        rec = null;
      }
      if (!alive) return;
      let s = rec ? rec.scene : sceneRef.current;
      if (waiting && waiting.id === projectId) {
        // unsaved work from before the panel was left (auto-save off): bring it back as it was
        waiting.assets.forEach((v, k) => assetsRef.current.set(k, v));
        sceneRef.current = waiting.scene;
        setScene(waiting.scene);
        setMeta({ ...emptyMeta(), ...waiting.meta });
        setName(waiting.name);
        dirtyRef.current = true;
        setDirty(true);
        s = waiting.scene;
      }
      if (rec) {
        sceneRef.current = rec.scene;
        setScene(rec.scene);
        setMeta({ ...emptyMeta(), ...rec.meta });
        setName(rec.name);
      }
      await loadAssetsFor(s);
      if (!alive) return;
      refit();
      setLoaded(true);
      setTick(n => n + 1);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- saving ----------
  const persist = useCallback(async () => {
    try {
      localStorage.setItem(CURRENT_KEY, projectId);
    } catch {
      /* ignore */
    }
    await putProject({ id: projectId, name, updatedAt: Date.now(), scene: sceneRef.current, thumb: makeThumb(sceneRef.current, assetsRef.current), meta });
    if (getPending()?.id === projectId) setPending(null);
    dirtyRef.current = false;
    setDirty(false);
  }, [projectId, name, meta]);

  // what is not saved yet stays reachable (also after leaving the panel, and for the "save before exit?" question of the desktop app)
  useEffect(() => {
    if (!loaded || !dirtyRef.current) return;
    setPending({ id: projectId, name, scene: sceneRef.current, meta, assets: assetsRef.current });
  }, [scene, meta, name, loaded, projectId, dirty]);

  // auto-save (a setting; on by default): about 0.9 s after the last change
  useEffect(() => {
    if (!loaded || !autosave) return;
    const t = setTimeout(() => {
      persist();
    }, 900);
    return () => clearTimeout(t);
  }, [scene, meta, name, loaded, autosave, tick, persist]);

  // leaving the panel with auto-save on must not lose the last 0.9 s
  useEffect(
    () => () => {
      if (dirtyRef.current && getAutosave()) flushPending();
    },
    []
  );

  const saveManual = async () => {
    try {
      await persist();
      flash(tx('ذخیره شد.', 'Saved.'));
    } catch {
      flash(tx('ذخیره نشد.', 'Could not save.'));
    }
  };

  // Settings changed (auto-save switch, channel logo)
  useEffect(() => {
    const on = () => {
      setAutosaveState(getAutosave());
      assetsRef.current.delete(LOGO_ASSET_ID);
      loadAssetsFor(sceneRef.current);
      setTick(n => n + 1);
    };
    window.addEventListener(THUMB_SETTINGS_EVENT, on);
    return () => window.removeEventListener(THUMB_SETTINGS_EVENT, on);
  }, [loadAssetsFor]);

  // first-visit tour
  useEffect(() => {
    if (!loaded) return;
    try {
      if (localStorage.getItem(TOUR_KEY)) return;
    } catch {
      return;
    }
    const t = setTimeout(() => setTourOpen(true), 700);
    return () => clearTimeout(t);
  }, [loaded]);
  const closeTour = useCallback(() => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_KEY, '1');
    } catch {
      /* ignore */
    }
  }, []);

  // ---------- stage size ----------
  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBoxSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const fit = Math.max(0.1, Math.min((boxSize.w - 16) / CW, (boxSize.h - 16) / CH));
  const s = fit * zoom;

  // ---------- drawing ----------
  const rafRef = useRef(0);
  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const c = canvasRef.current;
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return;
      // while the "original" button is held, pictures are drawn without their colour settings
      const shown = snapShow && aiSnap ? aiSnap : compare ? { ...scene, layers: scene.layers.map(l => (l.kind === 'image' ? { ...l, filters: defaultFilters() } : l)) } : scene;
      renderScene(ctx, shown, { assets: assetsRef.current, editing: true });
    });
    return () => cancelAnimationFrame(rafRef.current);
  }, [scene, tick, compare, snapShow, aiSnap]);

  // ---------- adding things ----------
  const addLayer = useCallback(
    (layer: Layer) => {
      commit(st => ({ ...st, layers: [...st.layers, layer] }));
      setSelId(layer.id);
      setSelCell(null);
      setTab('props');
    },
    [commit]
  );

  const addText = (text: string) => {
    const t = newText(text, { y: 90 });
    addLayer(t);
  };
  const addLogo = async () => {
    if (!getBranding().logo) {
      flash(tx('اول لوگوی چنل رو توی «تنظیمات ← عمومی ← تامنیل کریتور» آپلود کن.', 'Upload your channel logo first: Settings › General › Thumbnail Creator.'));
      return;
    }
    if (!assetsRef.current.has(LOGO_ASSET_ID)) {
      const logo = await loadLogo();
      if (logo) assetsRef.current.set(LOGO_ASSET_ID, logo as DrawableImage);
      setTick(n => n + 1);
    }
    const l = newImage(LOGO_ASSET_ID, 200, 200, tx('لوگوی چنل', 'Channel logo'));
    addLayer(l);
  };
  const addShape = (k: ShapeKind) => {
    addLayer(newShape(k, k === 'ring' ? { strokeColor: '#ff3b3b', w: 260, h: 260 } : k === 'arrow' ? { fill: '#ff3b3b', fill2: '#ff7a00', strokeColor: '#ffffff', strokeWidth: 8 } : {}));
    setMenu(null);
  };
  const addGrid = (presetId: string) => {
    const existing = sceneRef.current.layers.find(l => l.kind === 'grid') as GridLayer | undefined;
    if (existing) {
      const p = GRID_PRESETS.find(g => g.id === presetId)!;
      patchLayer(existing.id, { vlines: clone(p.v), hlines: clone(p.h), cells: {} });
      setSelId(existing.id);
      setSelCell(null);
      setTab('props');
    } else addLayer(newGrid(presetId));
    setMenu(null);
  };

  const handleBlob = useCallback(
    async (blob: Blob, mode: 'new' | 'replace' = 'new', targetId?: string) => {
      try {
        const { id, img } = await importImage(blob);
        assetsRef.current.set(id, img as DrawableImage);
        setTick(n => n + 1);
        const st = sceneRef.current;
        const cur = st.layers.find(l => l.id === selId);
        let target: ImageLayer | undefined;
        if (targetId) target = st.layers.find(l => l.id === targetId && l.kind === 'image') as ImageLayer | undefined;
        else if (mode === 'replace' && cur && cur.kind === 'image') target = cur;
        else if (cur && cur.kind === 'image' && !cur.assetId) target = cur;
        else target = st.layers.find(l => l.kind === 'image' && !l.assetId && l.visible) as ImageLayer | undefined;
        if (target) {
          patchLayer(target.id, { assetId: id, ox: 0.5, oy: 0.5, zoom: 1 });
          setSelId(target.id);
        } else {
          const k = Math.min((CW * 0.7) / img.naturalWidth, (CH * 0.8) / img.naturalHeight);
          addLayer(newImage(id, Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k), 'عکس'));
        }
      } catch {
        flash(tx('این فایل به‌عنوان عکس خونده نشد.', 'This file could not be read as a picture.'));
      }
    },
    [selId, patchLayer, addLayer, flash, tx]
  );

  const pickImage = (mode: 'new' | 'replace') => {
    fileModeRef.current = mode;
    fileRef.current?.click();
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files || []).find(x => x.type.startsWith('image/'));
      if (f) {
        e.preventDefault();
        handleBlob(f, 'new');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleBlob]);

  // ---------- layer operations ----------
  const removeLayer = useCallback(
    (id: string) => {
      commit(st => ({ ...st, layers: st.layers.filter(l => l.id !== id) }));
      setSelId(null);
    },
    [commit]
  );
  const duplicate = useCallback(
    (id: string) => {
      const l = sceneRef.current.layers.find(x => x.id === id);
      if (!l) return;
      const c = { ...clone(l), id: uid(), name: `${l.name} ۲`, x: l.x + 28, y: l.y + 28 } as Layer;
      commit(st => ({ ...st, layers: [...st.layers.slice(0, st.layers.indexOf(l) + 1), c, ...st.layers.slice(st.layers.indexOf(l) + 1)] }));
      setSelId(c.id);
    },
    [commit]
  );
  const reorder = useCallback(
    (id: string, to: 'up' | 'down' | 'front' | 'back') => {
      commit(st => {
        const i = st.layers.findIndex(l => l.id === id);
        if (i < 0) return st;
        const arr = st.layers.slice();
        const [it] = arr.splice(i, 1);
        const j = to === 'front' ? arr.length : to === 'back' ? 0 : to === 'up' ? Math.min(arr.length, i + 1) : Math.max(0, i - 1);
        arr.splice(j, 0, it);
        return { ...st, layers: arr };
      });
    },
    [commit]
  );

  const applyTemplate = async (id: string) => {
    const t = TEMPLATES.find(x => x.id === id);
    if (!t) return;
    const next = t.build(meta.episode);
    commit(() => next);
    setSelId(null);
    setSelCell(null);
    setMenu(null);
    await loadAssetsFor(next);
  };

  /** AI fixes: the current version is saved exactly as it is, the result becomes a NEW version (Undo still works). */
  /** Applies the AI's fixes inside the SAME project (no new version); the scene before them is kept in aiSnap. */
  const applyAi = async (fixes: AiFix[]): Promise<{ applied: number; versionName: string }> => {
    const before = sceneRef.current;
    const { scene: next, applied } = applyAiFixes(before, fixes);
    if (applied === 0) return { applied: 0, versionName: '' };
    setAiSnap(before);
    commit(() => next);
    return { applied, versionName: name };
  };

  const revertAi = () => {
    if (!aiSnap) return;
    const snap = aiSnap;
    commit(() => snap);
    setAiSnap(null);
    setSnapShow(false);
    flash(tx('به قبل از AI برگشت (با آن‌دو هم می‌شه جلو رفت).', 'Back to before the AI change (Redo works too).'));
  };

  /** Picture edit from the AI bar: edits the selected picture (or the only one), inside the current project. */
  const runAiEdit = async (instruction: string) => {
    const st = sceneRef.current;
    const usable = (l: Layer): l is ImageLayer => l.kind === 'image' && !!l.assetId && l.assetId !== LOGO_ASSET_ID;
    const cur = st.layers.find(l => l.id === selId);
    let target: ImageLayer | null = cur && usable(cur) ? cur : null;
    if (!target) {
      const pics = st.layers.filter((l): l is ImageLayer => usable(l) && l.visible);
      if (pics.length === 1) target = pics[0];
    }
    if (!target) throw new Error(tx('اول یه عکس رو انتخاب کن.', 'Select a picture first.'));
    const src = assetsRef.current.get(target.assetId as string) as (CanvasImageSource & { width: number; height: number; naturalWidth?: number; naturalHeight?: number }) | undefined;
    if (!src) throw new Error(tx('عکس هنوز بارگذاری نشده؛ چند لحظه بعد دوباره امتحان کن.', 'The picture is not loaded yet; try again in a moment.'));
    const iw = src.naturalWidth || src.width;
    const ih = src.naturalHeight || src.height;
    const original = await getAsset(target.assetId as string);
    const keepAlpha = !!original && /png|webp/i.test(original.type);

    // the layer's own picture, at good quality (long side at most ~1536px)
    const k = Math.min(1, 1536 / Math.max(iw, ih));
    const send = makeCanvas(Math.max(1, Math.round(iw * k)), Math.max(1, Math.round(ih * k)));
    send.getContext('2d')!.drawImage(src, 0, 0, send.width, send.height);
    const edited = await aiEditImage(instruction, send.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.92));

    // the result goes back into the same frame: same aspect ratio as the original picture, so the layout does not move
    let blob = dataUrlToBlob(edited);
    const res = await loadImageFromBlob(blob);
    const rw = res.naturalWidth;
    const rh = res.naturalHeight;
    const wantAr = iw / ih;
    if (Math.abs(rw / rh - wantAr) / wantAr > 0.01) {
      let cw = rw;
      let ch = Math.round(rw / wantAr);
      if (ch > rh) {
        ch = rh;
        cw = Math.round(rh * wantAr);
      }
      const c = makeCanvas(cw, ch);
      c.getContext('2d')!.drawImage(res, (rw - cw) / 2, (rh - ch) / 2, cw, ch, 0, 0, cw, ch);
      const out = await canvasToBlob(c, keepAlpha ? 'image/png' : 'image/jpeg', 0.95);
      if (out) blob = out;
    }
    const { id, img } = await importImage(blob);
    assetsRef.current.set(id, img as DrawableImage);
    setTick(n => n + 1);

    const now = sceneRef.current;
    if (!now.layers.some(l => l.id === target!.id)) throw new Error(tx('لایه‌ی عکس تو این بین پاک شد؛ چیزی عوض نشد.', 'The picture layer was removed meanwhile; nothing was changed.'));
    setAiSnap(now);
    setSnapShow(false);
    commit(sc => ({ ...sc, layers: sc.layers.map(l => (l.id === target!.id && l.kind === 'image' ? { ...l, assetId: id } : l)) }));
    setSelId(target.id);
  };

  const applyFix = (fix: Fix) => {
    patchLayer(fix.layerId, fix.patch);
    setSelId(fix.layerId);
    flash(tx('پیشنهاد اعمال شد (با آن‌دو برمی‌گرده).', 'Suggestion applied (Undo works).'));
  };

  const setEpisode = (v: string) => {
    setMeta(m => ({ ...m, episode: v }));
    markDirty();
    commit(st => ({
      ...st,
      layers: st.layers.map(l => (l.kind === 'text' && l.name === 'شماره قسمت' ? fitText({ ...l, text: `${getBranding().episodeLabel}${v ? toFaDigits(v) : ''}` }) : l))
    }), 'episode');
  };

  // ---------- pointer interaction ----------
  const toScene = (e: { clientX: number; clientY: number }): Pt => {
    const r = overlayRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * CW, y: ((e.clientY - r.top) / r.height) * CH };
  };

  const pickLayer = (p: Pt, selectedGrid: GridLayer | null): Layer | null => {
    const layers = sceneRef.current.layers;
    const gridIdx = selectedGrid ? layers.indexOf(selectedGrid) : -1;
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (!l.visible) continue;
      if (selectedGrid && i <= gridIdx) break; // with the grid selected, only layers above it can be picked
      if (l.kind === 'grid') {
        const near = 12 / s;
        const hit =
          l.vlines.some(v => {
            const xAt = (v.x1 + (v.x2 - v.x1) * (p.y / CH)) * CW;
            return Math.abs(xAt - p.x) < near;
          }) ||
          l.hlines.some(h => {
            const yAt = (h.y1 + (h.y2 - h.y1) * (p.x / CW)) * CH;
            return Math.abs(yAt - p.y) < near;
          });
        if (hit && !l.locked) return l;
        continue;
      }
      if (l.locked) continue;
      if (layerHit(l, p)) return l;
    }
    return null;
  };

  const startWindowDrag = (move: (e: PointerEvent) => void) => {
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      dragRef.current = null;
      setSnapGuide({ x: null, y: null });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toScene(e);
    const layers = sceneRef.current.layers;
    if (d.type === 'move') {
      const l = layers.find(x => x.id === d.id);
      if (!l || l.kind === 'grid') return;
      let nx = d.orig.x + (p.x - d.start.x);
      let ny = d.orig.y + (p.y - d.start.y);
      let gx: number | null = null;
      let gy: number | null = null;
      if (!e.altKey) {
        const th = 9 / s;
        for (const off of [0, l.w / 2, l.w]) for (const t of [0, CW / 2, CW]) if (Math.abs(nx + off - t) < th && gx === null) { nx = t - off; gx = t; }
        for (const off of [0, l.h / 2, l.h]) for (const t of [0, CH / 2, CH]) if (Math.abs(ny + off - t) < th && gy === null) { ny = t - off; gy = t; }
      }
      setSnapGuide({ x: gx, y: gy });
      patchLayer(d.id, { x: Math.round(nx), y: Math.round(ny) }, d.key);
    } else if (d.type === 'pan') {
      const l = layers.find(x => x.id === d.id);
      const img = l && l.kind === 'image' && l.assetId ? assetsRef.current.get(l.assetId) : null;
      if (!l || l.kind !== 'image' || !img) return;
      const sc = Math.max(l.w / img.width, l.h / img.height) * l.zoom;
      const slackX = l.w - img.width * sc;
      const slackY = l.h - img.height * sc;
      const a = (-l.rot * Math.PI) / 180;
      const dx0 = p.x - d.start.x;
      const dy0 = p.y - d.start.y;
      const rx = dx0 * Math.cos(a) - dy0 * Math.sin(a);
      const ry = dx0 * Math.sin(a) + dy0 * Math.cos(a);
      const dx = l.flipX ? -rx : rx;
      patchLayer(d.id, { ox: Math.abs(slackX) > 1 ? clamp(d.orig.ox + dx / slackX, 0, 1) : d.orig.ox, oy: Math.abs(slackY) > 1 ? clamp(d.orig.oy + ry / slackY, 0, 1) : d.orig.oy }, d.key);
    } else if (d.type === 'rotate') {
      const l = layers.find(x => x.id === d.id);
      if (!l || l.kind === 'grid') return;
      const c = layerCenter(l);
      let deg = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90;
      if (deg > 180) deg -= 360;
      if (e.shiftKey || Math.abs(deg % 15) < 3 || Math.abs(Math.abs(deg % 15) - 15) < 3) deg = Math.round(deg / 15) * 15;
      patchLayer(d.id, { rot: Math.round(deg) }, d.key);
    } else if (d.type === 'resize') {
      const o = d.orig;
      if (o.kind === 'grid') return;
      const c0 = layerCenter(o);
      const q = rotatePoint(p, c0, -o.rot);
      const q0 = { x: q.x - c0.x, y: q.y - c0.y };
      let L = -o.w / 2;
      let R = o.w / 2;
      let T = -o.h / 2;
      let B = o.h / 2;
      const hx = d.h.includes('l') ? -1 : d.h.includes('r') ? 1 : 0;
      const hy = d.h.includes('t') ? -1 : d.h.includes('b') ? 1 : 0;
      const minW = 24;
      const minH = o.kind === 'shape' && o.shape === 'line' ? 4 : 16;
      if (hx === 1) R = Math.max(L + minW, q0.x);
      if (hx === -1) L = Math.min(R - minW, q0.x);
      if (hy === 1) B = Math.max(T + minH, q0.y);
      if (hy === -1) T = Math.min(B - minH, q0.y);
      let nw = R - L;
      let nh = B - T;
      const corner = hx !== 0 && hy !== 0;
      if (corner && (d.lock || o.kind === 'image' || o.kind === 'text')) {
        const k = Math.max(nw / o.w, nh / o.h);
        nw = o.w * k;
        nh = o.h * k;
        if (hx === 1) R = L + nw; else L = R - nw;
        if (hy === 1) B = T + nh; else T = B - nh;
      }
      const lc = { x: (L + R) / 2, y: (T + B) / 2 };
      const wc = rotatePoint({ x: c0.x + lc.x, y: c0.y + lc.y }, c0, o.rot);
      if (o.kind === 'text') {
        const k = nw / o.w;
        const patch: Record<string, unknown> = { w: nw };
        if (corner) patch.size = clamp(Math.round(o.size * k), 12, 400);
        // the height follows the text; keep the same top-left feel by centring on the new width
        patchLayer(d.id, { ...patch, x: wc.x - nw / 2, y: wc.y - (o.h * (corner ? k : 1)) / 2 }, d.key);
      } else patchLayer(d.id, { w: nw, h: nh, x: wc.x - nw / 2, y: wc.y - nh / 2 }, d.key);
    } else if (d.type === 'vline') {
      const g = layers.find(l => l.kind === 'grid') as GridLayer | undefined;
      if (!g) return;
      const dx = (p.x - d.start.x) / CW;
      const cl = (v: number) => clamp(v, 0.03, 0.97);
      const v = { ...d.orig };
      if (d.part === 'top') v.x1 = cl(d.orig.x1 + dx);
      else if (d.part === 'bottom') v.x2 = cl(d.orig.x2 + dx);
      else {
        v.x1 = cl(d.orig.x1 + dx);
        v.x2 = cl(d.orig.x2 + dx);
      }
      patchLayer(g.id, { vlines: g.vlines.map((x, i) => (i === d.i ? v : x)) }, d.key);
    } else if (d.type === 'hline') {
      const g = layers.find(l => l.kind === 'grid') as GridLayer | undefined;
      if (!g) return;
      const dy = (p.y - d.start.y) / CH;
      const cl = (v: number) => clamp(v, 0.03, 0.97);
      const h = { ...d.orig };
      if (d.part === 'left') h.y1 = cl(d.orig.y1 + dy);
      else if (d.part === 'right') h.y2 = cl(d.orig.y2 + dy);
      else {
        h.y1 = cl(d.orig.y1 + dy);
        h.y2 = cl(d.orig.y2 + dy);
      }
      patchLayer(g.id, { hlines: g.hlines.map((x, i) => (i === d.i ? h : x)) }, d.key);
    }
  };

  const onStageDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const p = toScene(e);
    const selGrid = sel && sel.kind === 'grid' ? sel : null;
    const hit = pickLayer(p, selGrid);
    if (hit) {
      setSelId(hit.id);
      setSelCell(null);
      if (hit.kind !== 'grid') {
        // letter frames: a plain drag moves the PICTURE inside the letter (Shift moves the frame); Ctrl+drag does that for any picture frame
        const panIt = hit.kind === 'image' && !!hit.assetId && assetsRef.current.has(hit.assetId) && (hit.clip ? !e.shiftKey : e.ctrlKey);
        dragRef.current = panIt
          ? { type: 'pan', id: hit.id, start: p, orig: { ox: (hit as ImageLayer).ox, oy: (hit as ImageLayer).oy }, key: `drag-pan-${Date.now()}` }
          : { type: 'move', id: hit.id, start: p, orig: { x: hit.x, y: hit.y }, key: `drag-move-${Date.now()}` };
        startWindowDrag(onMove);
      }
      return;
    }
    if (selGrid) {
      const cell = gridCells(selGrid).find(c => pointInQuad(p, c.quad));
      if (cell) {
        setSelCell(cell.key);
        return;
      }
    }
    setSelId(null);
    setSelCell(null);
  };

  const startResize = (e: React.PointerEvent, h: string) => {
    e.stopPropagation();
    if (!sel) return;
    dragRef.current = { type: 'resize', id: sel.id, h, orig: clone(sel), key: `drag-resize-${Date.now()}`, lock: e.shiftKey };
    startWindowDrag(onMove);
  };
  const startRotate = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!sel) return;
    dragRef.current = { type: 'rotate', id: sel.id, key: `drag-rot-${Date.now()}` };
    startWindowDrag(onMove);
  };
  const startLine = (e: React.PointerEvent, kind: 'v' | 'h', i: number, part: string) => {
    e.stopPropagation();
    if (!sel || sel.kind !== 'grid') return;
    const p = toScene(e);
    const key = `drag-line-${Date.now()}`;
    dragRef.current = kind === 'v' ? { type: 'vline', i, part: part as 'top' | 'bottom' | 'mid', key, start: p, orig: { ...sel.vlines[i] } } : { type: 'hline', i, part: part as 'left' | 'right' | 'mid', key, start: p, orig: { ...sel.hlines[i] } };
    startWindowDrag(onMove);
  };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      // e.code is the physical key, so it works with a Persian keyboard layout too (e.key would be a Persian letter)
      const isKey = (code: string, ch: string) => e.code === code || e.key.toLowerCase() === ch;
      if (ctrl && isKey('KeyZ', 'z')) {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (ctrl && isKey('KeyY', 'y')) {
        e.preventDefault();
        redo();
      } else if (ctrl && isKey('KeyD', 'd') && selId) {
        e.preventDefault();
        duplicate(selId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selId) {
        e.preventDefault();
        removeLayer(selId);
      } else if (e.key === 'Escape') {
        setSelId(null);
        setSelCell(null);
        setMenu(null);
      } else if (e.key.startsWith('Arrow') && selId) {
        const l = sceneRef.current.layers.find(x => x.id === selId);
        if (!l || l.kind === 'grid' || l.locked) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        patchLayer(l.id, { x: l.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0), y: l.y + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0) }, 'nudge');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selId, undo, redo, duplicate, removeLayer, patchLayer]);

  // ---------- export ----------
  const baseName = () => `thumbnail-${(name || 'thumbnail').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40)}-${new Date().toISOString().slice(0, 10)}`;
  const download = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const emptyFrames = scene.layers.filter(l => l.kind === 'image' && !l.assetId && l.visible).length;
  const exportAs = async (kind: 'png' | 'jpg' | 'copy') => {
    setMenu(null);
    await loadThumbFonts();
    const c = renderToCanvas(sceneRef.current, assetsRef.current);
    const warnEmpty = emptyFrames > 0 ? tx(` (${emptyFrames} قاب عکس خالیه و خالی خارج می‌شه)`, ` (${emptyFrames} empty photo frame(s) will be blank)`) : '';
    if (kind === 'png') {
      const b = await canvasToBlob(c, 'image/png');
      if (!b) return flash(tx('ساخت فایل نشد.', 'Could not build the file.'));
      download(b, `${baseName()}.png`);
      const mb = (b.size / 1048576).toFixed(2);
      flash(b.size > SIZE_LIMIT_BYTES ? tx(`PNG ذخیره شد (${mb} مگابایت)؛ از ۲ مگابایتِ یوتیوب بیشتره، «JPG زیر ۲ مگابایت» رو بزن.${warnEmpty}`, `PNG saved (${mb} MB); over YouTube's 2 MB, use "JPG under 2 MB".${warnEmpty}`) : tx(`PNG ذخیره شد (${mb} مگابایت).${warnEmpty}`, `PNG saved (${mb} MB).${warnEmpty}`));
    } else if (kind === 'jpg') {
      const b = await jpegUnderLimit(c);
      if (!b) return flash(tx('ساخت فایل نشد.', 'Could not build the file.'));
      download(b, `${baseName()}.jpg`);
      flash(tx(`JPG ذخیره شد (${(b.size / 1048576).toFixed(2)} مگابایت).${warnEmpty}`, `JPG saved (${(b.size / 1048576).toFixed(2)} MB).${warnEmpty}`));
    } else {
      try {
        const b = await canvasToBlob(c, 'image/png');
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': b! })]);
        flash(tx('تصویر کپی شد؛ هرجا خواستی Ctrl+V بزن.', 'Image copied; press Ctrl+V anywhere.'));
      } catch {
        flash(tx('کپی تصویر توی این محیط ممکن نشد؛ خروجی PNG بگیر.', 'Copying the image is not possible here; export a PNG.'));
      }
    }
  };

  // ---------- projects ----------
  const openProject = async (id: string) => {
    const rec = await getProject(id);
    if (!rec) return;
    if (dirtyRef.current) await persist(); // never drop unsaved work when switching
    hist.current = { past: [], future: [], key: '', t: 0 };
    sceneRef.current = rec.scene;
    setScene(rec.scene);
    setMeta({ ...emptyMeta(), ...rec.meta });
    setName(rec.name);
    setProjectId(id);
    setAiKey(k => k + 1);
    setAiSnap(null);
    setSnapShow(false);
    dirtyRef.current = false;
    setDirty(false);
    setSelId(null);
    setProjectsOpen(false);
    await loadAssetsFor(rec.scene);
    refit();
  };
  const newProject = async () => {
    if (dirtyRef.current) await persist();
    const t = TEMPLATES[0].build('');
    hist.current = { past: [], future: [], key: '', t: 0 };
    sceneRef.current = t;
    setScene(t);
    setMeta(emptyMeta());
    setName(tx('تامنیل جدید', 'New thumbnail'));
    setProjectId(uid('proj'));
    setAiKey(k => k + 1);
    setAiSnap(null);
    setSnapShow(false);
    dirtyRef.current = false;
    setDirty(false);
    setSelId(null);
    setProjectsOpen(false);
    await loadAssetsFor(t);
  };
  const duplicateProject = async (id: string) => {
    const rec = await getProject(id);
    if (!rec) return;
    await putProject({ ...clone(rec), id: uid('proj'), name: `${rec.name} (${tx('نسخه‌ی ۲', 'v2')})`, updatedAt: Date.now() });
    setProjectsKey(k => k + 1);
  };
  const removeProject = async (id: string) => {
    await deleteProject(id);
    setProjectsKey(k => k + 1);
    if (id === projectId) {
      const rest = (await listProjects()).filter(p => p.id !== id);
      if (rest[0]) await openProject(rest[0].id);
      else await newProject();
    }
  };

  // ---------- overlay pieces ----------
  const hs = 11 / s;
  const handle = (h: string, left: string, top: string, cursor: string) => (
    <div
      key={h}
      onPointerDown={e => startResize(e, h)}
      style={{ position: 'absolute', left, top, width: hs, height: hs, marginLeft: -hs / 2, marginTop: -hs / 2, background: '#fff', border: `${2 / s}px solid #7c3aed`, borderRadius: 3 / s, cursor, touchAction: 'none' }}
    />
  );
  const selBox = () => {
    if (!sel || sel.kind === 'grid' || !sel.visible) return null;
    const isText = sel.kind === 'text';
    return (
      <div style={{ position: 'absolute', left: sel.x, top: sel.y, width: sel.w, height: sel.h, transform: `rotate(${sel.rot}deg)`, transformOrigin: 'center', outline: `${2 / s}px solid #7c3aed`, pointerEvents: 'none' }}>
        <div style={{ pointerEvents: 'auto' }}>
          {!isText && handle('tl', '0%', '0%', 'nwse-resize')}
          {!isText && handle('tr', '100%', '0%', 'nesw-resize')}
          {handle('br', '100%', '100%', 'nwse-resize')}
          {handle('bl', '0%', '100%', 'nesw-resize')}
          {isText && handle('tl', '0%', '0%', 'nwse-resize')}
          {isText && handle('tr', '100%', '0%', 'nesw-resize')}
          {!isText && handle('t', '50%', '0%', 'ns-resize')}
          {!isText && handle('b', '50%', '100%', 'ns-resize')}
          {handle('l', '0%', '50%', 'ew-resize')}
          {handle('r', '100%', '50%', 'ew-resize')}
          <div style={{ position: 'absolute', left: '50%', top: -30 / s, width: 0, height: 0 }}>
            <div style={{ position: 'absolute', left: -(hs * 0.7), top: -(hs * 0.7), width: hs * 1.4, height: hs * 1.4, borderRadius: '50%', background: '#7c3aed', border: `${2 / s}px solid #fff`, cursor: 'grab', touchAction: 'none' }} onPointerDown={startRotate} />
          </div>
        </div>
      </div>
    );
  };
  const gridOverlay = () => {
    if (!sel || sel.kind !== 'grid') return null;
    const cells = gridCells(sel);
    const cs = cells.find(c => c.key === selCell);
    const dot = 16 / s;
    const D = (key: string, x: number, y: number, kind: 'v' | 'h', i: number, part: string, mid = false) => (
      <div
        key={key}
        onPointerDown={e => startLine(e, kind, i, part)}
        style={{ position: 'absolute', left: x, top: y, width: dot, height: dot, marginLeft: -dot / 2, marginTop: -dot / 2, borderRadius: '50%', background: mid ? '#ffffff' : '#7c3aed', border: `${3 / s}px solid ${mid ? '#7c3aed' : '#fff'}`, cursor: 'move', touchAction: 'none', boxShadow: '0 1px 6px rgba(0,0,0,.5)' }}
      />
    );
    return (
      <>
        {cs && (
          <svg width={CW} height={CH} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
            <polygon points={cs.quad.map(p => `${p.x},${p.y}`).join(' ')} fill="rgba(124,58,237,0.22)" stroke="#7c3aed" strokeWidth={3 / s} strokeDasharray={`${8 / s} ${6 / s}`} />
          </svg>
        )}
        {sel.vlines.map((v, i) => [D(`vt${i}`, v.x1 * CW, 0, 'v', i, 'top'), D(`vb${i}`, v.x2 * CW, CH, 'v', i, 'bottom'), D(`vm${i}`, ((v.x1 + v.x2) / 2) * CW, CH / 2, 'v', i, 'mid', true)])}
        {sel.hlines.map((h, i) => [D(`hl${i}`, 0, h.y1 * CH, 'h', i, 'left'), D(`hr${i}`, CW, h.y2 * CH, 'h', i, 'right'), D(`hm${i}`, CW / 2, ((h.y1 + h.y2) / 2) * CH, 'h', i, 'mid', true)])}
      </>
    );
  };

  const onDropStage = (e: React.DragEvent) => {
    e.preventDefault();
    const f = Array.from(e.dataTransfer.files).find(x => x.type.startsWith('image/'));
    if (!f) return;
    const p = toScene(e);
    const frame = [...sceneRef.current.layers].reverse().find(l => l.kind === 'image' && !l.assetId && l.visible && layerHit(l, p));
    handleBlob(f, 'new', frame?.id);
  };

  const canUndo = hist.current.past.length > 0;
  const canRedo = hist.current.future.length > 0;
  const ordered = scene.layers.slice().reverse();
  const tabs: { id: 'props' | 'checks' | 'ai'; fa: string; en: string; icon: React.ReactNode }[] = [
    { id: 'props', fa: 'ویژگی‌ها', en: 'Properties', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'checks', fa: 'چک تامنیل', en: 'Checks', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'ai', fa: 'هوش مصنوعی', en: 'AI', icon: <Bot className="w-3.5 h-3.5" /> }
  ];
  void histTick;
  // The tabs stay mounted (hidden) so a running AI request and its result survive switching tabs.
  // The checks tab is created on first visit and, while hidden, keeps its last scene so it does not recompute on every edit.
  const checksSeen = useRef(false);
  const checksView = useRef({ scene, tick });
  if (tab === 'checks') {
    checksSeen.current = true;
    checksView.current = { scene, tick };
  }

  return (
    <div className="h-full min-h-[560px] flex flex-col gap-3 p-1 sm:p-2 overflow-hidden" data-testid="thumb-panel">
      {/* top bar */}
      <div className="shrink-0 flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] px-3 py-2 relative z-30">
        <input value={name} onChange={e => { setName(e.target.value); markDirty(); }} className={`${inputCls} w-40 font-bold`} aria-label={tx('اسم پروژه', 'Project name')} />
        <div className="relative" data-tour="templates">
          <Btn onClick={() => setMenu(menu === 'template' ? null : 'template')} active={menu === 'template'}>
            <LayoutTemplate className="w-3.5 h-3.5" />
            {tx('قالب‌ها', 'Templates')}
          </Btn>
          {menu === 'template' && (
            <div className="absolute top-full mt-2 start-0 w-72 rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] shadow-2xl p-2 space-y-1 z-40" data-testid="template-menu">
              {visibleTemplates().map(t => (
                <button key={t.id} type="button" onClick={() => applyTemplate(t.id)} className="w-full text-start p-2.5 rounded-xl hover:bg-violet-500/10 transition cursor-pointer">
                  <div className="text-[12px] font-black text-[var(--text)]">{isEn ? t.en : t.fa}</div>
                  <div className="text-[10px] text-[var(--text3)] leading-4">{isEn ? t.hintEn : t.hintFa}</div>
                </button>
              ))}
            </div>
          )}
        </div>
        <Btn onClick={() => setProjectsOpen(true)}>
          <FolderOpen className="w-3.5 h-3.5" />
          {tx('نسخه‌ها', 'Versions')}
        </Btn>
        <div className="flex items-center gap-1">
          <Btn onClick={undo} disabled={!canUndo} title={tx('آن‌دو (Ctrl+Z)', 'Undo (Ctrl+Z)')}><Undo2 className="w-3.5 h-3.5" />{tx('برگردون', 'Undo')}</Btn>
          <Btn onClick={redo} disabled={!canRedo} title={tx('ری‌دو (Ctrl+Y)', 'Redo (Ctrl+Y)')}><Redo2 className="w-3.5 h-3.5" />{tx('جلو ببر', 'Redo')}</Btn>
        </div>
        <div className="ms-auto flex items-center gap-2 relative">
          {message && <span className="text-[11px] font-bold text-emerald-500 max-w-[420px] leading-4">{message}</span>}
          <Btn onClick={saveManual} active={dirty && !autosave} title={autosave ? tx('ذخیره (سیو خودکار روشنه)', 'Save (auto-save is on)') : tx('ذخیره‌ی دستی', 'Manual save')}>
            <Save className="w-3.5 h-3.5" />
            {dirty && !autosave ? tx('سیو *', 'Save *') : tx('سیو', 'Save')}
          </Btn>
          <Btn onClick={() => setTourOpen(true)} title={tx('راهنما', 'Help')}>
            <HelpCircle className="w-3.5 h-3.5" />
            {tx('راهنما', 'Help')}
          </Btn>
          <span data-tour="export" className="inline-flex">
            <Btn onClick={() => exportAs('png')} className="!bg-violet-600 !text-white !border-violet-600 hover:!bg-violet-500 !px-3.5 !py-2" title={`${CW}×${CH}`}>
            <Download className="w-4 h-4" />
            {tx('خروجی PNG', 'Export PNG')}
          </Btn>
          </span>
          <Btn onClick={() => setMenu(menu === 'export' ? null : 'export')} active={menu === 'export'} className="!py-2"><ChevronDown className="w-3.5 h-3.5" /></Btn>
          {menu === 'export' && (
            <div className="absolute top-full mt-2 end-0 w-60 rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] shadow-2xl p-2 space-y-1 z-40">
              <button type="button" onClick={() => exportAs('jpg')} className="w-full text-start p-2.5 rounded-xl hover:bg-violet-500/10 text-[12px] font-bold text-[var(--text)] cursor-pointer">{tx('خروجی JPG (زیر ۲ مگابایت)', 'Export JPG (under 2 MB)')}</button>
              <button type="button" onClick={() => exportAs('copy')} className="w-full text-start p-2.5 rounded-xl hover:bg-violet-500/10 text-[12px] font-bold text-[var(--text)] cursor-pointer flex items-center gap-2"><ClipboardCopy className="w-3.5 h-3.5" />{tx('کپی تصویر', 'Copy image')}</button>
            </div>
          )}
        </div>
      </div>
      {menu && <div className="fixed inset-0 z-20" onClick={() => setMenu(null)} />}

      <div className="flex-1 min-h-0 flex gap-3">
        {/* left: add + layers */}
        {leftOpen && (
          <div className="w-[196px] shrink-0 flex flex-col gap-3 min-h-0">
            <div data-tour="add" className="relative z-30 rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] p-3 space-y-2">
              <div className="text-[11px] font-black text-[var(--text)]">{tx('اضافه کن', 'Add')}</div>
              <div className="grid grid-cols-2 gap-1.5">
                <Btn onClick={() => pickImage('new')}><ImagePlus className="w-3.5 h-3.5" />{tx('عکس', 'Picture')}</Btn>
                <Btn onClick={() => addText(tx('متن جدید', 'New text'))}><Type className="w-3.5 h-3.5" />{tx('متن', 'Text')}</Btn>
                <Btn onClick={() => setMenu(menu === 'shape' ? null : 'shape')} active={menu === 'shape'}><Shapes className="w-3.5 h-3.5" />{tx('شکل', 'Shape')}</Btn>
                <Btn onClick={() => setMenu(menu === 'grid' ? null : 'grid')} active={menu === 'grid'}><Grid3x3 className="w-3.5 h-3.5" />{tx('خط تقسیم', 'Dividers')}</Btn>
                <Btn onClick={addLogo} className="col-span-2"><Stamp className="w-3.5 h-3.5" />{tx('لوگوی چنل', 'Channel logo')}</Btn>
                <Btn onClick={() => { setSelId(null); setSelCell(null); setTab('props'); }} className="col-span-2"><Palette className="w-3.5 h-3.5" />{tx('پس‌زمینه‌ی بوم', 'Canvas background')}</Btn>
              </div>
              {menu === 'shape' && (
                <div className="grid grid-cols-5 gap-1 pt-1" data-testid="shape-menu">
                  {SHAPES.map(k => (
                    <button key={k} type="button" title={SHAPE_NAMES[k]} onClick={() => addShape(k)} className="aspect-square rounded-lg bg-[var(--input-bg)] border border-[var(--input-border)] hover:border-violet-500 flex items-center justify-center cursor-pointer text-[9px] font-bold text-[var(--text2)] leading-3 text-center">
                      {SHAPE_NAMES[k]}
                    </button>
                  ))}
                </div>
              )}
              {menu === 'grid' && (
                <div className="grid grid-cols-2 gap-1.5 pt-1" data-testid="grid-menu">
                  {GRID_PRESETS.map(p => (
                    <button key={p.id} type="button" onClick={() => addGrid(p.id)} className="flex flex-col items-center gap-1 p-1 rounded-lg hover:bg-violet-500/10 cursor-pointer" title={isEn ? p.en : p.fa}>
                      <PresetPreview v={p.v} h={p.h} />
                      <span className="text-[9px] font-bold text-[var(--text2)] text-center leading-3">{isEn ? p.en : p.fa}</span>
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-[var(--text3)] leading-4">{tx('عکس رو بکش‌ورها کن یا Ctrl+V بزن.', 'Drop a picture here or press Ctrl+V.')}</p>
            </div>

            <div data-tour="layers" className="flex-1 min-h-0 rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] p-2 flex flex-col">
              <div className="text-[11px] font-black text-[var(--text)] px-1 pb-1.5">{tx('لایه‌ها', 'Layers')} ({scene.layers.length})</div>
              <div className="flex-1 min-h-0 overflow-y-auto space-y-1" data-testid="layers">
                {ordered.map(l => (
                  <div key={l.id} onClick={() => { setSelId(l.id); setSelCell(null); }} className={`group flex items-center gap-1.5 px-1.5 py-1.5 rounded-lg cursor-pointer border transition ${l.id === selId ? 'bg-violet-500/15 border-violet-500/50' : 'border-transparent hover:bg-[var(--input-bg)]'}`} data-testid="layer-row">
                    <span className="text-violet-400 shrink-0">{KIND_ICON(l)}</span>
                    <span className={`flex-1 min-w-0 truncate text-[11px] font-bold ${l.visible ? 'text-[var(--text)]' : 'text-[var(--text3)] line-through'}`}>{l.kind === 'text' ? l.text.split('\n')[0] || l.name : l.name}</span>
                    <button type="button" onClick={e => { e.stopPropagation(); patchLayer(l.id, { visible: !l.visible }); }} className="p-0.5 text-[var(--text3)] hover:text-violet-500 cursor-pointer" title={tx('نمایش/مخفی', 'Show/hide')}>{l.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}</button>
                    <button type="button" onClick={e => { e.stopPropagation(); patchLayer(l.id, { locked: !l.locked }); }} className="p-0.5 text-[var(--text3)] hover:text-violet-500 cursor-pointer" title={tx('قفل', 'Lock')}>{l.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}</button>
                  </div>
                ))}
                {ordered.length === 0 && <p className="text-[11px] text-[var(--text3)] p-2">{tx('بوم خالیه؛ یه قالب انتخاب کن یا چیزی اضافه کن.', 'The canvas is empty; pick a template or add something.')}</p>}
              </div>
              {sel && (
                <div className="grid grid-cols-5 gap-1 pt-2 border-t border-[var(--border)] mt-2" data-testid="layer-actions">
                  <Btn onClick={() => reorder(sel.id, 'up')} title={tx('یه لایه جلوتر', 'Forward')}><ChevronUp className="w-3.5 h-3.5" /></Btn>
                  <Btn onClick={() => reorder(sel.id, 'down')} title={tx('یه لایه عقب‌تر', 'Backward')}><ChevronDown className="w-3.5 h-3.5" /></Btn>
                  <Btn onClick={() => reorder(sel.id, 'front')} title={tx('بیار جلوی همه', 'Bring to front')}><ArrowUpToLine className="w-3.5 h-3.5" /></Btn>
                  <Btn onClick={() => reorder(sel.id, 'back')} title={tx('ببر پشت همه', 'Send to back')}><ArrowDownToLine className="w-3.5 h-3.5" /></Btn>
                  <Btn onClick={() => duplicate(sel.id)} title={tx('کپی (Ctrl+D)', 'Duplicate (Ctrl+D)')}><Copy className="w-3.5 h-3.5" /></Btn>
                  <Btn onClick={() => removeLayer(sel.id)} className="col-span-5 !text-red-400 hover:!text-red-500" title={tx('پاک کن (Delete)', 'Delete (Del)')}><Trash2 className="w-3.5 h-3.5" />{tx('پاک کردن لایه', 'Delete layer')}</Btn>
                </div>
              )}
            </div>
          </div>
        )}

        {/* center: stage */}
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="relative flex-1 min-h-0 flex flex-col">
          <div
            ref={stageBoxRef}
            data-tour="canvas"
            className="flex-1 min-h-0 rounded-2xl border border-[var(--border)] overflow-auto relative"
            style={{ background: 'repeating-conic-gradient(rgba(128,128,128,0.10) 0% 25%, transparent 0% 50%) 50% / 24px 24px' }}
            onDragOver={e => e.preventDefault()}
            onDrop={onDropStage}
          >
            <div className="min-w-full min-h-full flex items-center justify-center p-2">
              <div ref={overlayRef} className="relative shrink-0 shadow-2xl select-none" style={{ width: CW * s, height: CH * s, touchAction: 'none' }} onPointerDown={onStageDown} onDoubleClick={() => { if (sel?.kind === 'text') { setTab('props'); setTimeout(() => textRef.current?.focus(), 30); } }}>
                <canvas ref={canvasRef} width={CW} height={CH} style={{ width: CW * s, height: CH * s, display: 'block' }} />
                <div style={{ position: 'absolute', left: 0, top: 0, width: CW, height: CH, transform: `scale(${s})`, transformOrigin: '0 0', pointerEvents: 'none' }}>
                  {guides.safe && <div style={{ position: 'absolute', left: CW * 0.15, top: CH * 0.15, width: CW * 0.7, height: CH * 0.7, border: `${2 / s}px dashed rgba(34,211,238,.85)` }} />}
                  {guides.time && <div style={{ position: 'absolute', left: TIMESTAMP_ZONE.x, top: TIMESTAMP_ZONE.y, width: TIMESTAMP_ZONE.w, height: TIMESTAMP_ZONE.h, background: 'repeating-linear-gradient(45deg, rgba(239,68,68,.35) 0 10px, rgba(239,68,68,.12) 10px 20px)', border: `${2 / s}px solid rgba(239,68,68,.9)` }} />}
                  {snapGuide.x !== null && <div style={{ position: 'absolute', left: snapGuide.x - 1 / s, top: 0, width: 2 / s, height: CH, background: '#ff2bd6' }} />}
                  {snapGuide.y !== null && <div style={{ position: 'absolute', top: snapGuide.y - 1 / s, left: 0, height: 2 / s, width: CW, background: '#ff2bd6' }} />}
                  <div style={{ pointerEvents: 'auto', position: 'absolute', inset: 0 }}>
                    {selBox()}
                    {gridOverlay()}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <AiEditBar tx={tx} onSubmit={runAiEdit} />
          </div>
          <div className="shrink-0 flex flex-wrap items-center gap-2 px-1 text-[12px] text-[var(--text2)]">
            <div className="flex items-center gap-1">
              <Btn onClick={() => setZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)))} title={tx('کوچیک', 'Zoom out')}><ZoomOut className="w-3.5 h-3.5" /></Btn>
              <Btn onClick={() => setZoom(1)} title={tx('اندازه‌ی مناسب', 'Fit')} className="min-w-[52px]">{Math.round(zoom * 100)}%</Btn>
              <Btn onClick={() => setZoom(z => Math.min(3, +(z + 0.25).toFixed(2)))} title={tx('بزرگ', 'Zoom in')}><ZoomIn className="w-3.5 h-3.5" /></Btn>
            </div>
            <Btn active={guides.safe} onClick={() => setGuides(g => ({ ...g, safe: !g.safe }))} title={tx('ناحیه‌ی امن ۷۰٪', '70% safe zone')}>
              <Frame className="w-3.5 h-3.5" />
              {tx('ناحیه‌ی امن', 'Safe zone')}
            </Btn>
            <Btn active={guides.time} onClick={() => setGuides(g => ({ ...g, time: !g.time }))} title={tx('جای برچسب مدت ویدیو', 'Video-length label zone')}>
              <Clock className="w-3.5 h-3.5" />
              {tx('جای زمان ویدیو', 'Time label')}
            </Btn>
            <span
              onPointerDown={() => setCompare(true)}
              onPointerUp={() => setCompare(false)}
              onPointerLeave={() => setCompare(false)}
              onPointerCancel={() => setCompare(false)}
              className="inline-flex"
            >
              <Btn active={compare} title={tx('نگه دار تا عکس بدون افکت رنگ رو ببینی', 'Hold to see the picture without colour effects')}>
                <Eye className="w-3.5 h-3.5" />
                {tx('نگه دار: عکس اصلی', 'Hold: original')}
              </Btn>
            </span>
            {aiSnap && (
              <>
                <Btn onClick={revertAi} title={tx('صحنه رو دقیقاً به قبل از آخرین تغییر AI برمی‌گردونه', 'Restores the scene exactly as before the last AI change')}>
                  <Undo2 className="w-3.5 h-3.5" />
                  {tx('برگردون به قبل از AI', 'Revert AI change')}
                </Btn>
                <span
                  onPointerDown={() => setSnapShow(true)}
                  onPointerUp={() => setSnapShow(false)}
                  onPointerLeave={() => setSnapShow(false)}
                  onPointerCancel={() => setSnapShow(false)}
                  className="inline-flex"
                >
                  <Btn active={snapShow} title={tx('نگه دار تا نسخه‌ی قبل از AI رو ببینی', 'Hold to see the version before the AI change')}>
                    <Eye className="w-3.5 h-3.5" />
                    {tx('نگه دار: قبل از AI', 'Hold: before AI')}
                  </Btn>
                </span>
              </>
            )}
            <label className="flex items-center gap-1 font-bold">
              {tx('قسمت', 'Ep.')} #
              <input value={meta.episode} onChange={e => setEpisode(e.target.value.replace(/[^\d۰-۹]/g, '').replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x06f0)))} className={`${inputCls} w-14 text-center`} dir="ltr" inputMode="numeric" placeholder="123" />
            </label>
            <span className="text-[11px] text-[var(--text3)]" title={tx('فلش‌ها: جابه‌جایی • Shift: ۱۰ پیکسل • Alt: بدون چسبندگی • دابل‌کلیک روی متن: ویرایش', 'Arrows: nudge • Shift: 10px • Alt: no snapping • Double-click text: edit')}>{CW}×{CH}</span>
            <button type="button" onClick={() => setLeftOpen(v => !v)} className="ms-auto hover:text-violet-500 cursor-pointer">{leftOpen ? tx('بستن لایه‌ها', 'Hide layers') : tx('نمایش لایه‌ها', 'Show layers')}</button>
            <button type="button" onClick={() => setRightOpen(v => !v)} className="hover:text-violet-500 cursor-pointer">{rightOpen ? tx('بستن پنل', 'Hide panel') : tx('نمایش پنل', 'Show panel')}</button>
          </div>
        </div>

        {/* right: inspector / checks / ai */}
        {(
          <div className={`w-[292px] shrink-0 flex-col min-h-0 gap-2 ${rightOpen ? 'flex' : 'hidden'}`}>
            <div className="shrink-0 grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--card-bg)] border border-[var(--border)]">
              {tabs.map(t => (
                <button key={t.id} type="button" data-tour={`tab-${t.id}`} onClick={() => setTab(t.id)} className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-black transition cursor-pointer ${tab === t.id ? 'bg-violet-600 text-white' : 'text-[var(--text2)] hover:text-violet-500'}`} data-testid={`tab-${t.id}`}>
                  {t.icon}
                  {isEn ? t.en : t.fa}
                </button>
              ))}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-3 pe-1">
              <div className={tab === 'props' ? 'space-y-3' : 'hidden'}>
                <Inspector
                  tx={tx}
                  isEn={isEn}
                  scene={scene}
                  layer={sel}
                  selCell={selCell}
                  onSelectCell={setSelCell}
                  onPatch={(patch, key) => sel && patchLayer(sel.id, patch, key)}
                  onGrid={(change, key) => sel && sel.kind === 'grid' && commit(st => ({ ...st, layers: st.layers.map(l => (l.id === sel.id && l.kind === 'grid' ? sortLines(change({ ...l, vlines: l.vlines.map(v => ({ ...v })), hlines: l.hlines.map(h => ({ ...h })) })) : l)) }), key ? `${key}:${sel.id}` : undefined)}
                  onBg={patch => commit(st => ({ ...st, bg: { ...st.bg, ...patch } }), 'bg')}
                  onVignette={v => commit(st => ({ ...st, vignette: v }), 'vig')}
                  onReplaceImage={() => pickImage('replace')}
                  textRef={textRef}
                />
              </div>
              {checksSeen.current && <div className={tab === 'checks' ? 'space-y-3' : 'hidden'}><ChecksPanel tx={tx} isEn={isEn} scene={checksView.current.scene} assets={assetsRef.current} tick={checksView.current.tick} meta={meta} onMeta={p => { setMeta(m => ({ ...m, ...p })); markDirty(); }} onFix={applyFix} onOpenMockups={() => setMockups(true)} /></div>}
              <div className={tab === 'ai' ? 'space-y-3' : 'hidden'}><AiTab key={aiKey} tx={tx} isEn={isEn} scene={scene} assets={assetsRef.current} meta={meta} onAddText={addText} onApplyFixes={applyAi} onExport={() => exportAs('png')} hasSnapshot={!!aiSnap} onRevertAi={revertAi} /></div>
            </div>
          </div>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) handleBlob(f, fileModeRef.current);
          e.target.value = '';
        }}
      />
      {tourOpen && <Tour tx={tx} isEn={isEn} onClose={closeTour} />}
      {mockups && <MockupsModal tx={tx} isEn={isEn} scene={scene} assets={assetsRef.current} tick={tick} meta={meta} onClose={() => setMockups(false)} />}
      {projectsOpen && <ProjectsModal tx={tx} isEn={isEn} currentId={projectId} refreshKey={projectsKey} onClose={() => setProjectsOpen(false)} onOpen={openProject} onNew={newProject} onDuplicate={duplicateProject} onDelete={removeProject} />}
    </div>
  );
}

export { Check };
