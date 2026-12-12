/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FlipHorizontal, ImagePlus, Plus, Trash2, Eraser } from 'lucide-react';
import { Background, CellFx, FadeDir, FxMode, GRID_PRESETS, GridLayer, GridStyle, IMAGE_LOOKS, ImageLayer, Layer, ShapeLayer, TextLayer, THUMB_FONTS, Scene, VLine, HLine, gridCells, noFx, sortLines, CW, CH } from '../../lib/thumbnail/model';
import { Btn, ColorPick, Num, Row, Section, Seg, inputCls } from './ui';

type Tx = (fa: string, en: string) => string;

export interface InspectorProps {
  tx: Tx;
  isEn: boolean;
  scene: Scene;
  layer: Layer | null;
  selCell: string | null;
  onSelectCell: (key: string | null) => void;
  onPatch: (patch: Record<string, unknown>, key?: string) => void;
  onGrid: (change: (g: GridLayer) => GridLayer, key?: string) => void;
  onBg: (patch: Partial<Background>) => void;
  onVignette: (v: number) => void;
  onReplaceImage: () => void;
  textRef: React.RefObject<HTMLTextAreaElement | null>;
}

export function PresetPreview({ v, h, active }: { v: VLine[]; h: HLine[]; active?: boolean }) {
  const W = 64;
  const H = 36;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className={`rounded-md border ${active ? 'border-violet-500' : 'border-[var(--border)]'} bg-[var(--input-bg)]`}>
      {v.map((l, i) => (
        <line key={`v${i}`} x1={l.x1 * W} y1={0} x2={l.x2 * W} y2={H} stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="text-violet-400" />
      ))}
      {h.map((l, i) => (
        <line key={`h${i}`} x1={0} y1={l.y1 * H} x2={W} y2={l.y2 * H} stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="text-violet-400" />
      ))}
    </svg>
  );
}

const FX_MODES: { v: FxMode; fa: string; en: string }[] = [
  { v: 'none', fa: 'هیچ', en: 'None' },
  { v: 'dark', fa: 'تیره', en: 'Dark' },
  { v: 'light', fa: 'روشن', en: 'Light' },
  { v: 'blur', fa: 'تار', en: 'Blur' },
  { v: 'gray', fa: 'سیاه‌وسفید', en: 'B&W' },
  { v: 'color', fa: 'رنگی', en: 'Tint' },
  { v: 'fade', fa: 'محو تدریجی', en: 'Fade' }
];

function GridInspector({ tx, isEn, layer, selCell, onSelectCell, onGrid, onPatch }: InspectorProps & { layer: GridLayer }) {
  const cells = gridCells(layer);
  const fx: CellFx = (selCell && layer.cells[selCell]) || noFx();
  const setFx = (patch: Partial<CellFx>) => {
    if (!selCell) return;
    onGrid(g => {
      const cur = g.cells[selCell] || { ...noFx(), mode: 'dark' as FxMode };
      return { ...g, cells: { ...g.cells, [selCell]: { ...cur, ...patch } } };
    }, `fx-${selCell}`);
  };
  const applyPreset = (id: string) => {
    const p = GRID_PRESETS.find(x => x.id === id);
    if (!p) return;
    onGrid(g => ({ ...g, vlines: JSON.parse(JSON.stringify(p.v)), hlines: JSON.parse(JSON.stringify(p.h)), cells: {} }));
    onSelectCell(null);
  };
  const addV = () => onGrid(g => sortLines({ ...g, vlines: [...g.vlines, { x1: 0.5, x2: 0.5 }], cells: {} }));
  const addH = () => onGrid(g => sortLines({ ...g, hlines: [...g.hlines, { y1: 0.5, y2: 0.5 }], cells: {} }));
  return (
    <>
      <Section title={tx('مدل‌های آماده‌ی تقسیم', 'Divider presets')}>
        <div className="grid grid-cols-3 gap-2">
          {GRID_PRESETS.map(p => (
            <button key={p.id} type="button" onClick={() => applyPreset(p.id)} title={isEn ? p.en : p.fa} className="flex flex-col items-center gap-1 p-1 rounded-lg hover:bg-violet-500/10 transition cursor-pointer">
              <PresetPreview v={p.v} h={p.h} />
              <span className="text-[10px] font-bold text-[var(--text2)] leading-tight text-center">{isEn ? p.en : p.fa}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Btn onClick={addV}>
            <Plus className="w-3.5 h-3.5" />
            {tx('خط عمودی', 'Vertical line')}
          </Btn>
          <Btn onClick={addH}>
            <Plus className="w-3.5 h-3.5" />
            {tx('خط افقی', 'Horizontal line')}
          </Btn>
        </div>
        <p className="text-[10px] text-[var(--text3)]">{tx('سر هر خط روی بوم یه نقطه هست؛ بکشش تا خط کج بشه. وسط خط رو بکش تا کل خط جابه‌جا بشه.', 'Each line has dots on the canvas; drag an end to slant it, drag the middle to move it.')}</p>
      </Section>

      <Section title={tx('ظاهر خط‌ها', 'Line style')}>
        <Row label={tx('نوع', 'Type')}>
          <Seg<GridStyle>
            value={layer.style}
            onChange={v => onPatch({ style: v })}
            options={[
              { v: 'solid', label: tx('ساده', 'Solid') },
              { v: 'dashed', label: tx('نقطه‌چین', 'Dashed') },
              { v: 'neon', label: tx('نئون', 'Neon') },
              { v: 'double', label: tx('دوخط', 'Double') }
            ]}
          />
        </Row>
        <ColorPick label={tx('رنگ', 'Colour')} value={layer.color} onChange={v => onPatch({ color: v })} />
        <Num label={tx('ضخامت', 'Width')} value={layer.width} min={1} max={40} onChange={v => onPatch({ width: v }, 'gw')} />
      </Section>

      <Section
        title={tx('محو کردن بخش‌ها', 'Fade zones')}
        right={
          Object.keys(layer.cells).length > 0 && (
            <button type="button" onClick={() => onGrid(g => ({ ...g, cells: {} }))} className="flex items-center gap-1 text-[10px] font-bold text-red-400 hover:text-red-500 cursor-pointer">
              <Eraser className="w-3 h-3" />
              {tx('پاک کردن همه', 'Clear all')}
            </button>
          )
        }
      >
        <p className="text-[10px] text-[var(--text3)]">{tx('روی یک بخش از بوم کلیک کن (یا از پایین انتخاب کن) و افکتش رو بذار.', 'Click a zone on the canvas (or pick below) and choose an effect.')}</p>
        <div className="flex flex-wrap gap-1">
          {cells.map(c => {
            const has = layer.cells[c.key] && layer.cells[c.key].mode !== 'none';
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => onSelectCell(c.key)}
                className={`w-7 h-7 rounded-md text-[10px] font-black border transition cursor-pointer ${selCell === c.key ? 'bg-violet-600 text-white border-violet-600' : has ? 'bg-violet-500/20 text-violet-400 border-violet-500/40' : 'bg-[var(--input-bg)] text-[var(--text2)] border-[var(--input-border)]'}`}
              >
                {c.row * (layer.vlines.length + 1) + c.col + 1}
              </button>
            );
          })}
        </div>
        {selCell ? (
          <>
            <div className="flex flex-wrap gap-1">
              {FX_MODES.map(m => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setFx({ mode: m.v })}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold border transition cursor-pointer ${fx.mode === m.v ? 'bg-violet-600 text-white border-violet-600' : 'bg-[var(--input-bg)] text-[var(--text2)] border-[var(--input-border)] hover:text-violet-500'}`}
                >
                  {isEn ? m.en : m.fa}
                </button>
              ))}
            </div>
            {fx.mode !== 'none' && <Num label={tx('شدت', 'Strength')} value={fx.amount} min={0} max={1} step={0.05} onChange={v => setFx({ amount: v })} />}
            {(fx.mode === 'color' || fx.mode === 'fade') && <ColorPick label={tx('رنگ', 'Colour')} value={fx.color} onChange={v => setFx({ color: v })} />}
            {fx.mode === 'fade' && (
              <Row label={tx('جهت', 'Direction')}>
                <Seg<FadeDir>
                  value={fx.dir}
                  onChange={v => setFx({ dir: v })}
                  options={[
                    { v: 'up', label: '↑' },
                    { v: 'down', label: '↓' },
                    { v: 'left', label: '←' },
                    { v: 'right', label: '→' }
                  ]}
                />
              </Row>
            )}
          </>
        ) : (
          <p className="text-[10px] text-amber-500">{tx('هنوز بخشی انتخاب نشده.', 'No zone selected yet.')}</p>
        )}
      </Section>

      {(layer.vlines.length > 0 || layer.hlines.length > 0) && (
        <Section title={tx('خط‌ها', 'Lines')}>
          {layer.vlines.map((_, i) => (
            <div key={`v${i}`} className="flex items-center gap-2 text-[11px] text-[var(--text2)]">
              <span className="flex-1">{tx(`خط عمودی ${i + 1}`, `Vertical ${i + 1}`)}</span>
              <button type="button" onClick={() => onGrid(g => ({ ...g, vlines: g.vlines.filter((__, k) => k !== i), cells: {} }))} className="p-1 rounded hover:bg-red-500/10 text-red-400 cursor-pointer" title={tx('حذف خط', 'Delete line')}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {layer.hlines.map((_, i) => (
            <div key={`h${i}`} className="flex items-center gap-2 text-[11px] text-[var(--text2)]">
              <span className="flex-1">{tx(`خط افقی ${i + 1}`, `Horizontal ${i + 1}`)}</span>
              <button type="button" onClick={() => onGrid(g => ({ ...g, hlines: g.hlines.filter((__, k) => k !== i), cells: {} }))} className="p-1 rounded hover:bg-red-500/10 text-red-400 cursor-pointer" title={tx('حذف خط', 'Delete line')}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </Section>
      )}
    </>
  );
}

export default function Inspector(props: InspectorProps) {
  const { tx, isEn, scene, layer, onPatch, onBg, onVignette, onReplaceImage, textRef } = props;

  if (!layer) {
    const bg = scene.bg;
    return (
      <Section title={tx('پس‌زمینه‌ی بوم', 'Canvas background')}>
        <Row label={tx('نوع', 'Type')}>
          <Seg<Background['type']>
            value={bg.type}
            onChange={v => onBg({ type: v })}
            options={[
              { v: 'solid', label: tx('ساده', 'Solid') },
              { v: 'linear', label: tx('گرادیانت', 'Linear') },
              { v: 'radial', label: tx('دایره‌ای', 'Radial') }
            ]}
          />
        </Row>
        <ColorPick label={tx('رنگ ۱', 'Colour 1')} value={bg.c1} onChange={v => onBg({ c1: v })} />
        {bg.type !== 'solid' && <ColorPick label={tx('رنگ ۲', 'Colour 2')} value={bg.c2} onChange={v => onBg({ c2: v })} />}
        {bg.type === 'linear' && <Num label={tx('زاویه', 'Angle')} value={bg.angle} min={0} max={360} onChange={v => onBg({ angle: v })} />}
        <Num label={tx('حاشیه‌تاریک', 'Vignette')} value={scene.vignette} min={0} max={0.8} step={0.05} onChange={onVignette} />
        <p className="text-[10px] text-[var(--text3)]">{tx(`بوم ${CW}×${CH} (۱۶:۹). یه لایه رو انتخاب کن تا ویژگی‌هاش بیاد.`, `Canvas ${CW}×${CH} (16:9). Select a layer to edit it.`)}</p>
      </Section>
    );
  }

  if (layer.kind === 'grid') return <GridInspector {...props} layer={layer} />;

  const common = (
    <>
      <Section title={tx('جای و اندازه', 'Position & size')}>
        <Num label="X" value={layer.x} min={-CW} max={CW * 2} onChange={v => onPatch({ x: v }, 'x')} />
        <Num label="Y" value={layer.y} min={-CH} max={CH * 2} onChange={v => onPatch({ y: v }, 'y')} />
        {layer.kind !== 'text' && <Num label={tx('عرض', 'Width')} value={layer.w} min={10} max={CW * 2} onChange={v => onPatch({ w: v }, 'w')} />}
        {layer.kind !== 'text' && <Num label={tx('ارتفاع', 'Height')} value={layer.h} min={4} max={CH * 2} onChange={v => onPatch({ h: v }, 'h')} />}
        <Num label={tx('چرخش', 'Rotate')} value={layer.rot} min={-180} max={180} onChange={v => onPatch({ rot: v }, 'rot')} unit="°" />
        <Num label={tx('شفافیت', 'Opacity')} value={layer.opacity} min={0} max={1} step={0.05} onChange={v => onPatch({ opacity: v }, 'op')} />
        <Row label={tx('ترکیب', 'Blend')}>
          <select value={layer.blend} onChange={e => onPatch({ blend: e.target.value })} className={`${inputCls} flex-1`}>
            {['normal', 'multiply', 'screen', 'overlay', 'lighten', 'soft-light'].map(b => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </Row>
      </Section>
      <Section
        title={tx('سایه / درخشش', 'Shadow / glow')}
        right={
          <button type="button" onClick={() => onPatch({ shadow: layer.shadow ? null : { color: 'rgba(0,0,0,0.55)', blur: 18, x: 0, y: 8 } })} className={`text-[10px] font-bold px-2 py-0.5 rounded-md cursor-pointer ${layer.shadow ? 'bg-violet-600 text-white' : 'bg-[var(--input-bg)] text-[var(--text2)]'}`}>
            {layer.shadow ? tx('روشن', 'On') : tx('خاموش', 'Off')}
          </button>
        }
      >
        {layer.shadow && (
          <>
            <ColorPick label={tx('رنگ', 'Colour')} value={layer.shadow.color} alpha onChange={v => onPatch({ shadow: { ...layer.shadow!, color: v } }, 'sc')} />
            <Num label={tx('پخش', 'Blur')} value={layer.shadow.blur} min={0} max={80} onChange={v => onPatch({ shadow: { ...layer.shadow!, blur: v } }, 'sb')} />
            <Num label="X" value={layer.shadow.x} min={-60} max={60} onChange={v => onPatch({ shadow: { ...layer.shadow!, x: v } }, 'sx')} />
            <Num label="Y" value={layer.shadow.y} min={-60} max={60} onChange={v => onPatch({ shadow: { ...layer.shadow!, y: v } }, 'sy')} />
          </>
        )}
      </Section>
    </>
  );

  if (layer.kind === 'text') {
    const t: TextLayer = layer;
    return (
      <>
        <Section title={tx('متن', 'Text')}>
          <textarea
            ref={textRef as React.RefObject<HTMLTextAreaElement>}
            value={t.text}
            onChange={e => onPatch({ text: e.target.value }, 'text')}
            rows={2}
            className={`${inputCls} w-full resize-none text-sm`}
            dir="auto"
          />
          <Row label={tx('فونت', 'Font')}>
            <select value={t.font} onChange={e => onPatch({ font: e.target.value })} className={`${inputCls} flex-1`}>
              {THUMB_FONTS.map(f => (
                <option key={f.id} value={f.id}>
                  {isEn ? f.en : f.fa}
                </option>
              ))}
            </select>
          </Row>
          <Row label={tx('ضخامت', 'Weight')}>
            <Seg<number> value={t.weight} onChange={v => onPatch({ weight: v })} options={[{ v: 400, label: tx('معمولی', 'Regular') }, { v: 700, label: tx('ضخیم', 'Bold') }, { v: 900, label: tx('خیلی ضخیم', 'Black') }]} />
          </Row>
          <Num label={tx('اندازه', 'Size')} value={t.size} min={16} max={320} onChange={v => onPatch({ size: v }, 'size')} unit="px" />
          <Num label={tx('عرض کادر', 'Box width')} value={t.w} min={60} max={CW} onChange={v => onPatch({ w: v }, 'tw')} />
          <Row label={tx('چینش', 'Align')}>
            <Seg<TextLayer['align']> value={t.align} onChange={v => onPatch({ align: v })} options={[{ v: 'left', label: '⇤' }, { v: 'center', label: '↔' }, { v: 'right', label: '⇥' }]} />
          </Row>
          <Num label={tx('فاصله‌ی خط', 'Line gap')} value={t.lineHeight} min={0.8} max={2} step={0.05} onChange={v => onPatch({ lineHeight: v }, 'lh')} />
          <ColorPick label={tx('رنگ متن', 'Text colour')} value={t.color} onChange={v => onPatch({ color: v })} />
        </Section>
        <Section title={tx('کانتور و پس‌زمینه', 'Outline & plate')}>
          <ColorPick label={tx('رنگ کانتور', 'Outline')} value={t.strokeColor} onChange={v => onPatch({ strokeColor: v })} />
          <Num label={tx('ضخامت کانتور', 'Outline width')} value={t.strokeWidth} min={0} max={30} onChange={v => onPatch({ strokeWidth: v }, 'sw')} />
          <Row label={tx('پس‌زمینه', 'Plate')}>
            <Btn active={!!t.bg} onClick={() => onPatch({ bg: t.bg ? '' : 'rgba(0,0,0,0.6)' })}>
              {t.bg ? tx('روشن', 'On') : tx('خاموش', 'Off')}
            </Btn>
          </Row>
          {t.bg && (
            <>
              <ColorPick label={tx('رنگ', 'Colour')} value={t.bg} alpha onChange={v => onPatch({ bg: v }, 'bgc')} />
              <Num label={tx('فاصله', 'Padding')} value={t.bgPad} min={0} max={60} onChange={v => onPatch({ bgPad: v }, 'bgp')} />
              <Num label={tx('گردی', 'Radius')} value={t.bgRadius} min={0} max={60} onChange={v => onPatch({ bgRadius: v }, 'bgr')} />
            </>
          )}
        </Section>
        {common}
      </>
    );
  }

  if (layer.kind === 'image') {
    const im: ImageLayer = layer;
    const setF = (k: keyof ImageLayer['filters'], v: number) => onPatch({ filters: { ...im.filters, [k]: v } }, `f-${k}`);
    return (
      <>
        <Section title={tx('تصویر', 'Picture')}>
          <div className="flex gap-2">
            <Btn onClick={onReplaceImage} className="flex-1">
              <ImagePlus className="w-3.5 h-3.5" />
              {im.assetId ? tx('عوض کردن عکس', 'Replace picture') : tx('انتخاب عکس', 'Choose picture')}
            </Btn>
            <Btn active={im.flipX} onClick={() => onPatch({ flipX: !im.flipX })} title={tx('برعکس کردن افقی', 'Flip horizontally')}>
              <FlipHorizontal className="w-3.5 h-3.5" />
              {tx('برعکس', 'Flip')}
            </Btn>
          </div>
          <Num label={tx('زوم', 'Zoom')} value={im.zoom} min={1} max={4} step={0.05} onChange={v => onPatch({ zoom: v }, 'zoom')} />
        </Section>
        <Section
          title={tx('رنگ و نور', 'Colour & light')}
          right={
            <button type="button" onClick={() => onPatch({ filters: { ...IMAGE_LOOKS[0].f } }, 'look')} className="text-[11px] font-bold text-[var(--text3)] hover:text-violet-500 cursor-pointer">
              {tx('برگردون به اصلی', 'Reset')}
            </button>
          }
        >
          <div className="text-[11px] text-[var(--text3)]">{tx('یه لوک رو بزن، بعد با اسلایدرها دقیق‌ترش کن.', 'Pick a look, then fine-tune with the sliders.')}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {IMAGE_LOOKS.map(lk => {
              const f = im.filters;
              const on = f.brightness === lk.f.brightness && f.contrast === lk.f.contrast && f.saturate === lk.f.saturate && f.gray === lk.f.gray && f.blur === lk.f.blur;
              return (
                <Btn key={lk.id} active={on} onClick={() => onPatch({ filters: { ...lk.f } }, 'look')}>
                  {isEn ? lk.en : lk.fa}
                </Btn>
              );
            })}
          </div>
          <Num label={tx('روشنایی', 'Brightness')} value={im.filters.brightness} min={30} max={200} onChange={v => setF('brightness', v)} />
          <Num label={tx('کنتراست', 'Contrast')} value={im.filters.contrast} min={30} max={220} onChange={v => setF('contrast', v)} />
          <Num label={tx('اشباع رنگ', 'Saturation')} value={im.filters.saturate} min={0} max={300} onChange={v => setF('saturate', v)} />
          <Num label={tx('سیاه‌وسفید', 'Grayscale')} value={im.filters.gray} min={0} max={100} onChange={v => setF('gray', v)} />
          <Num label={tx('تاری', 'Blur')} value={im.filters.blur} min={0} max={30} onChange={v => setF('blur', v)} />
        </Section>
        <Section title={tx('جای عکس و قاب', 'Position & border')}>
          <Num label={tx('جای افقی', 'Pan X')} value={im.ox} min={0} max={1} step={0.01} onChange={v => onPatch({ ox: v }, 'ox')} />
          <Num label={tx('جای عمودی', 'Pan Y')} value={im.oy} min={0} max={1} step={0.01} onChange={v => onPatch({ oy: v }, 'oy')} />
          <Num label={tx('گردی گوشه', 'Corners')} value={im.radius} min={0} max={200} onChange={v => onPatch({ radius: v }, 'rad')} />
          <ColorPick label={tx('رنگ قاب', 'Border')} value={im.borderColor} onChange={v => onPatch({ borderColor: v })} />
          <Num label={tx('ضخامت قاب', 'Border width')} value={im.borderWidth} min={0} max={40} onChange={v => onPatch({ borderWidth: v }, 'bw')} />
        </Section>
        {common}
      </>
    );
  }

  const sh: ShapeLayer = layer;
  return (
    <>
      <Section title={tx('شکل', 'Shape')}>
        <ColorPick label={tx('رنگ', 'Colour')} value={sh.fill} onChange={v => onPatch({ fill: v })} />
        {sh.shape !== 'ring' && (
          <Row label={tx('گرادیانت', 'Gradient')}>
            <Btn active={sh.gradient} onClick={() => onPatch({ gradient: !sh.gradient })}>
              {sh.gradient ? tx('روشن', 'On') : tx('خاموش', 'Off')}
            </Btn>
          </Row>
        )}
        {sh.gradient && sh.shape !== 'ring' && (
          <>
            <ColorPick label={tx('رنگ ۲', 'Colour 2')} value={sh.fill2} onChange={v => onPatch({ fill2: v })} />
            <Num label={tx('زاویه', 'Angle')} value={sh.angle} min={0} max={360} onChange={v => onPatch({ angle: v }, 'ang')} />
          </>
        )}
        <ColorPick label={sh.shape === 'ring' ? tx('رنگ حلقه', 'Ring colour') : tx('رنگ قاب', 'Stroke')} value={sh.strokeColor} onChange={v => onPatch({ strokeColor: v })} />
        {sh.shape !== 'line' && <Num label={tx('ضخامت قاب', 'Stroke width')} value={sh.strokeWidth} min={0} max={60} onChange={v => onPatch({ strokeWidth: v }, 'ssw')} />}
        {sh.shape === 'rounded' && <Num label={tx('گردی', 'Radius')} value={sh.radius} min={0} max={200} onChange={v => onPatch({ radius: v }, 'srad')} />}
        {(sh.shape === 'ring' || sh.strokeWidth > 0) && (
          <Row label={tx('نقطه‌چین', 'Dashed')}>
            <Btn active={sh.dash} onClick={() => onPatch({ dash: !sh.dash })}>
              {sh.dash ? tx('روشن', 'On') : tx('خاموش', 'Off')}
            </Btn>
          </Row>
        )}
      </Section>
      {common}
    </>
  );
}
