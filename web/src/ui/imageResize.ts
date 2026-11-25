/** Lado máximo que se envía al servidor (que luego recorta a 512 px). */
export const UPLOAD_MAX_SIDE = 1024;
const JPEG_QUALITY = 0.88;

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch { /* se prueba con <img> */ }
  }
  if (typeof Image === "undefined" || typeof URL.createObjectURL !== "function") return null;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

/**
 * Reduce la foto (lado máx. 1024 px) y la recodifica a JPEG en el navegador. Así las fotos de la
 * galería del móvil (varios MB) caben en el límite de subida, y se descartan EXIF/GPS antes de enviar.
 * Si el navegador no puede procesarla devuelve el archivo original (el servidor vuelve a validar).
 */
export async function downscaleImage(file: File, maxSide = UPLOAD_MAX_SIDE): Promise<File> {
  try {
    const decoded = await decode(file);
    if (!decoded || !decoded.width || !decoded.height) return file;
    const scale = Math.min(1, maxSide / Math.max(decoded.width, decoded.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(decoded.width * scale));
    canvas.height = Math.max(1, Math.round(decoded.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) { decoded.release(); return file; }
    ctx.fillStyle = "#fff"; // JPEG no tiene transparencia: igual que el servidor, se compone sobre blanco
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
    decoded.release();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
