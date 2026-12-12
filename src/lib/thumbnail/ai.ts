/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getAiProviderConfig, getAiProxyUrl, getGeminiKey } from '../utils';
import { CW, CH, makeCanvas } from './model';
import type { ProjectMeta } from './store';

// The optional AI part of the Thumbnail Creator. It uses the key and provider already set in Settings (AI Assistant).

export function aiAvailable(): boolean {
  return !!(window as any).corelyDesktop?.ai?.generate;
}
export function aiConfigured(): boolean {
  const cfg = getAiProviderConfig();
  if (cfg.provider === 'openai') return !!(cfg.baseUrl && cfg.apiKey && cfg.model);
  return !!getGeminiKey();
}

export async function askAi(system: string, prompt: string, imageDataUrl?: string): Promise<string> {
  const api = (window as any).corelyDesktop?.ai?.generate;
  if (!api) throw new Error('هوش مصنوعی فقط در نسخه‌ی دسکتاپ کار می‌کند. / The AI works only in the desktop app.');
  const cfg = getAiProviderConfig();
  const res = await api({
    system,
    prompt,
    imageDataUrl,
    aiProvider: cfg.provider,
    geminiApiKey: getGeminiKey(),
    openaiBaseUrl: cfg.baseUrl,
    openaiApiKey: cfg.apiKey,
    openaiModel: cfg.model,
    aiProxyUrl: getAiProxyUrl()
  });
  return (res && res.text) || '';
}

/** Pulls the first JSON object out of an AI answer (it may be wrapped in text or code fences). */
export function parseJson<T>(text: string): T | null {
  if (!text) return null;
  const cleaned = text.replace(/```json|```/gi, '');
  const a = cleaned.indexOf('{');
  const b = cleaned.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(cleaned.slice(a, b + 1)) as T;
  } catch {
    return null;
  }
}

/** Small JPEG of the thumbnail for the AI (optionally with the bottom half covered). */
export function toAiImage(src: HTMLCanvasElement, coverBottom = false): string {
  const w = 960;
  const h = 540;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(src, 0, 0, w, h);
  if (coverBottom) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, h / 2, w, h / 2);
  }
  return c.toDataURL('image/jpeg', 0.82);
}

const SYSTEM = `تو یک طراح و استراتژیست حرفه‌ای تامنیل یوتیوب هستی که برای مخاطب فارسی‌زبان کار می‌کنی.
همیشه فارسی، ساده و مشخص جواب بده. فقط و فقط یک شیء JSON معتبر برگردان، بدون هیچ متن اضافه و بدون بلاک کد.
تصویر تامنیل ۱۶:۹ است. موقع نقد به این اصول نگاه کن: یک نقطه‌ی تمرکز، حداکثر ۳ تا ۵ کلمه متن درشت، کنتراست بالا، چهره/احساس واضح، خوانایی در سایز کوچک موبایل، و اینکه تامنیل با عنوان یک واحد باشد و تکرار عنوان نباشد.`;

const ctxLine = (m: ProjectMeta) =>
  `اطلاعات ویدیو: عنوان: «${m.title || 'نامشخص'}» | موضوع/ژانر: «${m.niche || 'نامشخص'}» | پیام مورد نظر تامنیل: «${m.message || 'نامشخص'}»`;

/** Added to the prompts when the thumbnail is a ready-made imported picture (see isFlatImportScene). */
const FLAT_CRITIQUE = 'این تامنیل یک تصویر آماده‌ی واردشده است (مثلاً ساخته‌شده در فوتوشاپ)؛ متن داخل تصویر بخشی از خود تصویره و لایه‌ی جدا نداره. متن رو از روی خود تصویر بخون و قضاوت کن — خوانایی، کنتراست، اندازه و تعداد کلمات رو از روی همون چیزی که می‌بینی نمره بده، و نمره رو به‌خاطر نداشتن لایه‌ی متن کم نکن.';
const FLAT_BLIND = 'عنوان داخل تصویر هست ولی نادیده‌ش بگیر؛ فقط از روی خود تصویر (سوژه، فضا، احساس) حدس بزن ویدیو درباره‌ی چیست.';
const FLAT_FIX = 'لایه‌ی متنی قابل ویرایش وجود ندارد؛ متنِ داخل تصویر را نمی‌شود جابه‌جا، بزرگ یا رنگش را عوض کرد. فقط می‌توانی لایه‌ی جدید (متن یا شکل) روی تصویر اضافه کنی، یا خود لایه‌ی عکس را جابه‌جا/تغییر اندازه بدهی.';

export interface Critique {
  message?: string;
  scores?: { clarity?: number; emotion?: number; contrast?: number; curiosity?: number; branding?: number };
  strengths?: string[];
  problems?: string[];
  suggestions?: string[];
}
export async function aiCritique(img: string, meta: ProjectMeta, flat = false): Promise<Critique | null> {
  const text = await askAi(
    SYSTEM,
    `${ctxLine(meta)}${flat ? `\n${FLAT_CRITIQUE}` : ''}
این تامنیل را نقد کن. JSON با این کلیدها:
{"message":"در یک جمله بگو این تامنیل به نظرت چه چیزی را می‌رساند","scores":{"clarity":0-10,"emotion":0-10,"contrast":0-10,"curiosity":0-10,"branding":0-10},"strengths":["حداکثر ۳ نقطه قوت"],"problems":["حداکثر ۴ مشکل مشخص"],"suggestions":["حداکثر ۵ پیشنهاد اجرایی و دقیق، مثلاً کدام عنصر را کجا ببرم یا چه رنگی کنم"]}`,
    img
  );
  return parseJson<Critique>(text);
}

export interface BlindResult {
  guess?: string;
  works?: boolean;
  why?: string;
  fix?: string;
}
/** Shows the thumbnail without any title (or with the bottom half covered) and asks what the AI understands. */
export async function aiBlindTest(img: string, meta: ProjectMeta, mode: 'notitle' | 'bottom', flat = false): Promise<BlindResult | null> {
  const what = mode === 'notitle' ? (flat ? FLAT_BLIND : 'این تامنیل بدون هیچ عنوانی نشان داده می‌شود.') : 'نیمه‌ی پایین این تامنیل با خاکستری پوشانده شده است (مثل وقتی برچسب‌ها و رابط یوتیوب آن را می‌پوشانند).';
  const text = await askAi(
    SYSTEM,
    `${what}
فقط از روی خود تصویر حدس بزن این ویدیو درباره‌ی چیست. پیام مورد نظر سازنده این است: «${meta.message || 'نامشخص'}» (موضوع: «${meta.niche || 'نامشخص'}»).
JSON: {"guess":"حدس تو در یک جمله","works":true یا false (آیا حدس تو با پیام مورد نظر نزدیک است؟),"why":"دلیل کوتاه","fix":"اگر نمی‌رسد، یک اصلاح مشخص"}`,
    img
  );
  return parseJson<BlindResult>(text);
}

export async function aiTextIdeas(meta: ProjectMeta, img?: string): Promise<string[]> {
  const text = await askAi(
    SYSTEM,
    `${ctxLine(meta)}
۸ ایده برای متن روی تامنیل بده؛ هر کدام حداکثر ۴ کلمه، تحریک‌کننده‌ی کنجکاوی، بدون تکرار عنوان، با زبان محاوره‌ای مناسب یوتیوب فارسی.
JSON: {"ideas":["...","..."]}`,
    img
  );
  const j = parseJson<{ ideas?: string[] }>(text);
  return (j?.ideas || []).filter(s => typeof s === 'string' && s.trim()).slice(0, 8);
}

export const AI_CANVAS = { CW, CH };

// ---------- colour score ----------

export interface ColorAdvice {
  score: number; // 0..100
  summary: string;
  suggestions: { what: string; why: string }[];
}
export async function aiColorScore(img: string, meta: ProjectMeta, palette: { hex: string; pct: number }[], stats: string): Promise<ColorAdvice | null> {
  const text = await askAi(
    SYSTEM,
    `${ctxLine(meta)}
رنگ‌های اصلی تامنیل (از روی پیکسل‌ها): ${palette.map(p => `${p.hex} (${p.pct}%)`).join('، ')}. ${stats}
فقط درباره‌ی رنگ نظر بده: هماهنگی، کنتراست متن، اشباع، و اینکه رنگ‌ها با ژانر ویدیو جور هستند یا نه.
JSON: {"score":0-100,"summary":"یک جمله","suggestions":[{"what":"تنظیم رنگی مشخص، مثلاً رنگ متن را #ffe14a کن یا اشباع پس‌زمینه را کمی کم کن","why":"دلیل خیلی کوتاه"}]} (حداکثر ۴ پیشنهاد)`,
    img
  );
  const j = parseJson<{ score?: unknown; summary?: unknown; suggestions?: unknown }>(text);
  const score = typeof j?.score === 'number' ? j.score : typeof j?.score === 'string' ? Number(j.score) : NaN;
  if (!j || !Number.isFinite(score)) return null;
  const sug = Array.isArray(j.suggestions) ? j.suggestions : [];
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    summary: typeof j.summary === 'string' ? j.summary : '',
    suggestions: sug
      .filter((s): s is { what: string; why?: string } => !!s && typeof (s as { what?: unknown }).what === 'string')
      .slice(0, 4)
      .map(s => ({ what: s.what, why: typeof s.why === 'string' ? s.why : '' }))
  };
}

// ---------- apply the suggestions ----------

const FIX_OPS = `دستورهای مجاز (فقط همین‌ها، id باید از لیست بالا باشد، رنگ‌ها فقط hex شش‌رقمی مثل #ffe14a):
{"op":"move","id":"...","x":عدد,"y":عدد}
{"op":"resize","id":"...","w":عدد,"h":عدد}
{"op":"color","id":"...","color":"#rrggbb"}   (رنگ متن یا رنگ شکل)
{"op":"text","id":"...","text":"متن جدید کوتاه"}
{"op":"delete","id":"..."}
{"op":"addText","text":"...","x":عدد,"y":عدد,"size":عدد,"color":"#rrggbb"}
{"op":"addShape","shape":"rect|rounded|ellipse|triangle|diamond|star|burst|arrow|ring|line","x":عدد,"y":عدد,"w":عدد,"h":عدد,"color":"#rrggbb"}
خروجی: {"summary":"یک یا دو جمله: چه چیزهایی را درست کردی و چرا","fixes":[...]}`;

/** Asks for machine-readable corrections for the current scene. Returns the raw text; the caller validates it (validateFixes). */
export async function aiFixesRaw(img: string, meta: ProjectMeta, sceneJson: string, flat = false): Promise<string> {
  return askAi(
    SYSTEM,
    `${ctxLine(meta)}${flat ? `\n${FLAT_FIX}` : ''}
این تامنیل را بررسی کن و فقط اصلاحاتی که واقعاً لازم است را به صورت دستورهای قابل اجرا بده (حداکثر ۸ دستور).
صحنه (لایه‌ها با شناسه، مختصات روی بوم ${CW}×${CH}):
${sceneJson}
${FIX_OPS}
اگر چیزی لازم نیست اصلاح شود، fixes را آرایه‌ی خالی بگذار. هیچ چیز را حدس نزن.`,
    img
  );
}

/** Same commands as aiFixesRaw, but built from the critique the user has just read (instead of looking for problems from scratch). */
export async function aiFixesFromCritique(img: string, meta: ProjectMeta, sceneJson: string, critique: Critique, flat = false): Promise<string> {
  const list = (t: string, a?: string[]) => (a && a.length ? `${t}:\n${a.map(x => `- ${x}`).join('\n')}\n` : '');
  const text = `${critique.message ? `پیام: ${critique.message}\n` : ''}${list('نقطه‌های قوت', critique.strengths)}${list('مشکل‌ها', critique.problems)}${list('پیشنهادها', critique.suggestions)}`;
  return askAi(
    SYSTEM,
    `${ctxLine(meta)}${flat ? `\n${FLAT_FIX}` : ''}
این نقدی است که قبلاً برای همین تامنیل نوشته شد:
${text}
بر اساس همین نقد، پیشنهادهای قابل اجرا را به صورت دستورهای قابل اجرا بده تا تامنیل بهتر شود (حداکثر ۸ دستور). فقط چیزهایی را اجرا کن که با دستورهای مجاز ممکن است؛ بقیه را نادیده بگیر.
صحنه (لایه‌ها با شناسه، مختصات روی بوم ${CW}×${CH}):
${sceneJson}
${FIX_OPS}
اگر هیچ‌کدام از پیشنهادها با دستورهای مجاز قابل اجرا نیست، fixes را آرایه‌ی خالی بگذار. هیچ چیز را حدس نزن.`,
    img
  );
}

// ---------- picture edit (chat bar) ----------

const IPC_PREFIX = /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/;

/** Sends one picture + one instruction to Gemini's image model. Returns the edited picture as a data URL. Gemini only. */
export async function aiEditImage(instruction: string, imageDataUrl: string): Promise<string> {
  const cfg = getAiProviderConfig();
  if (cfg.provider === 'openai') throw new Error('ادیت عکس فقط با جمینای کار می‌کنه. توی تنظیمات، ارائه‌دهنده رو جمینای کن.');
  const api = (window as any).corelyDesktop?.ai?.editImage;
  if (!api) throw new Error('ادیت عکس با هوش مصنوعی فقط توی نسخه‌ی دسکتاپ کار می‌کنه.');
  const key = getGeminiKey();
  if (!key) throw new Error('اول کلید جمینای رو توی «تنظیمات ← دستیار هوشمند» وارد کن.');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('پاسخ خیلی طول کشید؛ دوباره امتحان کن.')), 135_000);
    });
    const res = await Promise.race([
      api({ instruction, imageDataUrl, aiProvider: cfg.provider, geminiApiKey: key, aiProxyUrl: getAiProxyUrl() }),
      timeout
    ]);
    const out = res && res.imageDataUrl;
    if (typeof out !== 'string' || !out.startsWith('data:image/')) throw new Error('مدل عکسی برنگردوند؛ دوباره امتحان کن.');
    return out;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(msg.replace(IPC_PREFIX, ''));
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** data: URL -> Blob without fetch() (so no network/CSP rules can get in the way). */
export function dataUrlToBlob(dataUrl: string): Blob {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error('عکس برگشتی خونده نشد.');
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}
