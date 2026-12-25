export interface NormalMapOptions {
  /** Gradient strength multiplier (default 1.8) */
  strength?: number;
  /** Weight of silhouette alpha-bevel vs luminance height (0..1, default 0.65) */
  bevel?: number;
}

/**
 * Pure CPU Sobel + Alpha-Silhouette Bevel 2D Normal Map generator (zero DOM dependency).
 * Produces OpenGL / Three.js tangent-space normal RGBA pixels:
 * - Flat surface = (128, 128, 255)
 * - +X = right (R > 128), +Y = up (G > 128), +Z = out of sprite plane (B > 128)
 * - Preserves original alpha channel so transparent pixels stay A = 0.
 */
export function generateNormalMapPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: NormalMapOptions
): Uint8ClampedArray {
  const w = Math.max(0, Math.trunc(width));
  const h = Math.max(0, Math.trunc(height));
  const out = new Uint8ClampedArray(w * h * 4);
  if (w === 0 || h === 0 || rgba.length < w * h * 4) return out;

  const strength = Math.max(0.1, options?.strength ?? 1.8);
  const bevel = Math.max(0, Math.min(1, options?.bevel ?? 0.65));

  const alphaField = new Float32Array(w * h);
  const lumField = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const a = rgba[p + 3] / 255;
    alphaField[i] = a;
    if (a > 0.005) {
      lumField[i] =
        (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
    }
  }

  const sampleAlpha = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
    const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
    return alphaField[cy * w + cx];
  };

  // Build heightfield combining pixel luminance with a 3x3 silhouette bevel
  const heightField = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const a = alphaField[idx];
      if (a <= 0.005) {
        heightField[idx] = 0;
        continue;
      }

      const neighborAlphaAvg =
        (sampleAlpha(x - 1, y - 1) +
          sampleAlpha(x, y - 1) +
          sampleAlpha(x + 1, y - 1) +
          sampleAlpha(x - 1, y) +
          a +
          sampleAlpha(x + 1, y) +
          sampleAlpha(x - 1, y + 1) +
          sampleAlpha(x, y + 1) +
          sampleAlpha(x + 1, y + 1)) /
        9;

      const lum = lumField[idx];
      const relief = (1 - bevel) * lum + bevel * (0.42 * lum + 0.58 * neighborAlphaAvg);
      heightField[idx] = a * (0.25 + 0.75 * relief);
    }
  }

  const sampleH = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
    const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
    return heightField[cy * w + cx];
  };

  // 3x3 Sobel filter -> OpenGL tangent-space normal
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const srcAlpha = rgba[p + 3];

      if (srcAlpha === 0) {
        out[p] = 128;
        out[p + 1] = 128;
        out[p + 2] = 255;
        out[p + 3] = 0;
        continue;
      }

      const tl = sampleH(x - 1, y - 1);
      const tc = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y);
      const mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const bc = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * 0.25;

      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1.0;

      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      out[p] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[p + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      out[p + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      out[p + 3] = srcAlpha;
    }
  }

  return out;
}

const autoNormalCache = new Map<string, Promise<string>>();

/**
 * Generates a PNG data URL normal map from a diffuse image data URL using an offscreen Canvas.
 */
export async function generateNormalMapDataUrlFromImage(
  imageDataUrl: string,
  options?: NormalMapOptions
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Normal map canvas generation requires a browser DOM.');
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        reject(new Error('Source image has invalid dimensions.'));
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not obtain 2D canvas context.'));
        return;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      const srcData = ctx.getImageData(0, 0, w, h);
      const normalPixels = generateNormalMapPixels(srcData.data, w, h, options);
      const normalImageData = ctx.createImageData(w, h);
      normalImageData.data.set(normalPixels);
      ctx.putImageData(normalImageData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Failed to decode source image for normal map.'));
    img.src = imageDataUrl;
  });
}

/**
 * Memoized browser helper for runtime auto-normal generation when an asset
 * has not yet baked a dedicated `normalMapDataUrl`.
 */
export function getOrGenerateNormalMapDataUrl(
  imageDataUrl: string,
  options?: NormalMapOptions
): Promise<string> {
  const key = `${imageDataUrl.length}:${imageDataUrl.slice(-32)}:${options?.strength ?? 1.8}:${options?.bevel ?? 0.65}`;
  const existing = autoNormalCache.get(key);
  if (existing) return existing;

  const promise = generateNormalMapDataUrlFromImage(imageDataUrl, options).catch(
    (err) => {
      autoNormalCache.delete(key);
      throw err;
    }
  );
  autoNormalCache.set(key, promise);
  return promise;
}
