/**
 * 🛡️ فحص الملفات قبل الرفع — نوع حقيقي، تلف، صورة فارغة/سوداء، وبصمة SHA-256.
 * لا يعتمد على امتداد الاسم وحده، ويفشل برسالة عربية واضحة.
 */

export const FILE_LIMITS = {
  image: 5 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  pdf: 10 * 1024 * 1024,
  document: 10 * 1024 * 1024,
} as const;

export type FileKind = keyof typeof FILE_LIMITS;

export interface FileCheck {
  ok: boolean;
  error?: string;
  kind: FileKind;
  mime: string;
}

function kindOf(file: File): FileKind {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (type.startsWith("image/") || /\.(jpe?g|png|webp)$/.test(name)) return "image";
  if (type.startsWith("video/") || /\.mp4$/.test(name)) return "video";
  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  return "document";
}

function acceptedMime(file: File, kind: FileKind): boolean {
  const type = file.type.toLowerCase();
  if (kind === "image") return ["image/jpeg", "image/png", "image/webp"].includes(type);
  if (kind === "video") return type === "video/mp4";
  if (kind === "pdf") return type === "application/pdf";
  return (
    type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    type === ""
  );
}

async function firstBytes(file: File, count = 8): Promise<Uint8Array> {
  const buf = await file.slice(0, count).arrayBuffer();
  return new Uint8Array(buf);
}

async function validateImage(file: File): Promise<string | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file);
    if (bitmap.width < 16 || bitmap.height < 16) {
      bitmap.close?.();
      return "الصورة صغيرة جداً أو غير واضحة";
    }
    const canvas = document.createElement("canvas");
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      bitmap.close?.();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0, 24, 24);
    bitmap.close?.();
    const data = ctx.getImageData(0, 0, 24, 24).data;
    let sum = 0;
    let sumSq = 0;
    let alpha = 0;
    const pixels = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const l = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      sum += l;
      sumSq += l * l;
      alpha += data[i + 3];
    }
    const avg = sum / pixels;
    const variance = Math.max(0, sumSq / pixels - avg * avg);
    const std = Math.sqrt(variance);
    if (alpha / pixels < 4) return "الصورة فارغة أو شفافة بالكامل";
    if (avg < 5 && std < 4) return "الصورة سوداء أو فارغة — اختر صورة واضحة";
    return null;
  } catch {
    return "الصورة تالفة أو لا يمكن فتحها";
  }
}

async function validateVideo(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<string | null>((resolve) => {
      const video = document.createElement("video");
      const timer = window.setTimeout(() => {
        cleanup();
        resolve("تعذّر قراءة الفيديو — قد يكون تالفاً");
      }, 6000);
      function cleanup() {
        window.clearTimeout(timer);
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
      }
      video.preload = "metadata";
      video.onloadedmetadata = () => {
        const ok = Number.isFinite(video.duration) && video.duration > 0.3;
        cleanup();
        resolve(ok ? null : "الفيديو فارغ أو مدته غير صالحة");
      };
      video.onerror = () => {
        cleanup();
        resolve("الفيديو تالف أو غير مدعوم");
      };
      video.src = url;
    });
  } catch {
    URL.revokeObjectURL(url);
    return "تعذّر فحص الفيديو";
  }
}

export async function validateFile(file: File): Promise<FileCheck> {
  const kind = kindOf(file);
  const mime = file.type.toLowerCase();
  if (file.size <= 0) return { ok: false, error: "الملف فارغ أو تالف", kind, mime };
  if (!acceptedMime(file, kind)) {
    return {
      ok: false,
      error: "نوع الملف غير مسموح — المسموح: JPG, PNG, WebP, MP4, PDF, DOCX",
      kind,
      mime,
    };
  }
  if (file.size > FILE_LIMITS[kind]) {
    const mb = Math.round(FILE_LIMITS[kind] / 1024 / 1024);
    return { ok: false, error: `الملف يتجاوز الحد المسموح (${mb}MB)`, kind, mime };
  }
  if (kind === "image") {
    const err = await validateImage(file);
    if (err) return { ok: false, error: err, kind, mime };
  }
  if (kind === "video") {
    const err = await validateVideo(file);
    if (err) return { ok: false, error: err, kind, mime };
  }
  if (kind === "pdf") {
    const head = new TextDecoder().decode(await firstBytes(file, 5));
    if (head !== "%PDF-") return { ok: false, error: "ملف PDF تالف أو غير صالح", kind, mime };
  }
  if (kind === "document") {
    const head = await firstBytes(file, 2);
    if (head[0] !== 0x50 || head[1] !== 0x4b) {
      return { ok: false, error: "ملف DOCX تالف أو غير صالح", kind, mime };
    }
  }
  return { ok: true, kind, mime: mime || "application/octet-stream" };
}

/** بصمة SHA-256 للمحتوى الفعلي (بعد الضغط) — null على المتصفحات القديمة. */
export async function sha256Blob(blob: Blob): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
