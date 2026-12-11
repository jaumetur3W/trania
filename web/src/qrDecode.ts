import jsQR from "jsqr";

/** Lector de QR del navegador (Chrome/Android/Safari recientes). Si no existe se usa jsQR, que funciona en cualquiera. */
interface NativeDetector { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> }
declare global {
  interface Window { BarcodeDetector?: new (opts: { formats: string[] }) => NativeDetector }
}

let native: NativeDetector | null | undefined;
function nativeDetector(): NativeDetector | null {
  if (native === undefined) {
    try { native = typeof window !== "undefined" && window.BarcodeDetector ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null; }
    catch { native = null; }
  }
  return native;
}

const MAX_SIDE = 1280;

function toImageData(source: HTMLVideoElement | HTMLImageElement): ImageData | null {
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!w || !h) return null;
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Devuelve el texto del primer QR que aparezca en el fotograma o la imagen, o null. */
export async function decodeQr(source: HTMLVideoElement | HTMLImageElement): Promise<string | null> {
  const detector = nativeDetector();
  if (detector) {
    try {
      const found = await detector.detect(source);
      if (found[0]?.rawValue) return found[0].rawValue;
    } catch { /* se prueba con jsQR */ }
  }
  const data = toImageData(source);
  if (!data) return null;
  return jsQR(data.data, data.width, data.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

/** Lee el QR de un archivo de imagen (foto o captura). */
export async function decodeQrFile(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await decodeQr(img);
  } finally { URL.revokeObjectURL(url); }
}
