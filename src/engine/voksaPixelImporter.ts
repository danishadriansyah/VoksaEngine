import JSZip from 'jszip';
import type {
  AssetRecord,
  AudioAsset,
  Model3DAsset,
  SpritesheetAsset,
  TextureAsset,
  VoksaSpritesheetFrame,
  VoksaSpritesheetMetadata,
  VoksaSpritesheetTag,
} from '../types/project';
import { generateId } from './commandDispatcher';

export interface FrameUvRect {
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
}

export function validateVoksaSpritesheetMetadata(
  raw: unknown
): VoksaSpritesheetMetadata {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid spritesheet.json: expected a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  const meta = obj.meta as Record<string, unknown> | undefined;
  if (!meta || typeof meta !== 'object') {
    throw new Error('Invalid spritesheet.json: missing "meta" object.');
  }

  const tileWidth = Number(meta.tileWidth);
  const tileHeight = Number(meta.tileHeight);
  const columns = Number(meta.columns);
  const totalFrames = Number(meta.totalFrames);
  const padding = Number(meta.padding ?? 0);
  const image = typeof meta.image === 'string' ? meta.image : 'spritesheet.png';

  if (!Number.isFinite(tileWidth) || tileWidth <= 0) {
    throw new Error('Invalid spritesheet.json: meta.tileWidth must be > 0.');
  }
  if (!Number.isFinite(tileHeight) || tileHeight <= 0) {
    throw new Error('Invalid spritesheet.json: meta.tileHeight must be > 0.');
  }
  if (!Number.isFinite(columns) || columns <= 0) {
    throw new Error('Invalid spritesheet.json: meta.columns must be > 0.');
  }
  if (!Number.isFinite(totalFrames) || totalFrames <= 0) {
    throw new Error('Invalid spritesheet.json: meta.totalFrames must be > 0.');
  }
  if (!Array.isArray(obj.frames) || obj.frames.length === 0) {
    throw new Error('Invalid spritesheet.json: "frames" array is empty.');
  }

  const frames: VoksaSpritesheetFrame[] = obj.frames.map((f, idx) => {
    const frameObj = f as Record<string, unknown>;
    return {
      index: Number.isFinite(Number(frameObj.index)) ? Number(frameObj.index) : idx,
      x: Number(frameObj.x ?? 0),
      y: Number(frameObj.y ?? 0),
      w: Number(frameObj.w ?? tileWidth),
      h: Number(frameObj.h ?? tileHeight),
      durationMs: Math.max(16, Number(frameObj.durationMs ?? 125)),
    };
  });

  const tags: VoksaSpritesheetTag[] = Array.isArray(obj.tags)
    ? obj.tags
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .map((t) => {
          const from = Math.max(0, Math.min(frames.length - 1, Math.trunc(Number(t.from ?? 0))));
          const to = Math.max(from, Math.min(frames.length - 1, Math.trunc(Number(t.to ?? from))));
          return {
            name: String(t.name ?? 'clip').trim() || 'clip',
            from,
            to,
          };
        })
    : [];

  return {
    meta: {
      image,
      tileWidth,
      tileHeight,
      columns,
      totalFrames,
      padding: Math.max(0, padding),
    },
    frames,
    tags,
  };
}

export function inferSheetDimensionsFromMetadata(
  metadata: VoksaSpritesheetMetadata
): { width: number; height: number } {
  const { tileWidth, tileHeight, columns, totalFrames, padding } = metadata.meta;
  const rows = Math.max(1, Math.ceil(totalFrames / Math.max(1, columns)));
  let maxX = padding + columns * (tileWidth + padding);
  let maxY = padding + rows * (tileHeight + padding);
  for (const frame of metadata.frames) {
    maxX = Math.max(maxX, frame.x + frame.w + padding);
    maxY = Math.max(maxY, frame.y + frame.h + padding);
  }
  return { width: maxX, height: maxY };
}

export function resolveTagFrameRange(
  metadata: VoksaSpritesheetMetadata,
  tagName: string
): { from: number; to: number } {
  const maxIndex = Math.max(0, metadata.frames.length - 1);
  if (tagName) {
    const found = metadata.tags.find(
      (t) => t.name.toLowerCase() === tagName.toLowerCase()
    );
    if (found) {
      return {
        from: Math.max(0, Math.min(maxIndex, found.from)),
        to: Math.max(0, Math.min(maxIndex, found.to)),
      };
    }
  }
  return { from: 0, to: maxIndex };
}

/**
 * Converts Voksa Pixel top-left pixel coordinates (x, y, w, h) into Three.js
 * bottom-left UV repeat/offset values (supports crisp NearestFilter slicing + flipX/flipY).
 */
export function computeFrameUv(
  frame: VoksaSpritesheetFrame,
  sheetWidth: number,
  sheetHeight: number,
  flipX = false,
  flipY = false
): FrameUvRect {
  const safeW = Math.max(1, sheetWidth);
  const safeH = Math.max(1, sheetHeight);
  const u0 = frame.x / safeW;
  const uSpan = frame.w / safeW;
  const vBottom = 1 - (frame.y + frame.h) / safeH;
  const vSpan = frame.h / safeH;

  return {
    repeatX: flipX ? -uSpan : uSpan,
    repeatY: flipY ? -vSpan : vSpan,
    offsetX: flipX ? u0 + uSpan : u0,
    offsetY: flipY ? vBottom + vSpan : vBottom,
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read file as data URL.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function measureImageDataUrl(
  dataUrl: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('Image measurement unavailable in headless environment.'));
      return;
    }
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Failed to decode PNG spritesheet image.'));
    img.src = dataUrl;
  });
}

function cleanAssetName(filename: string): string {
  return (
    filename
      .replace(/\.[^.]+$/, '')
      .replace(/_engine$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Imported Asset'
  );
}

export async function importVoksaPixelZip(
  fileOrBuffer: File | Blob | ArrayBuffer | Uint8Array,
  filename = 'voksa_sprite_engine.zip'
): Promise<SpritesheetAsset> {
  const zip = await JSZip.loadAsync(fileOrBuffer);
  const entries = Object.values(zip.files).filter((f) => !f.dir);

  const jsonEntry =
    entries.find((e) => e.name.toLowerCase().endsWith('spritesheet.json')) ??
    entries.find((e) => e.name.toLowerCase().endsWith('.json'));

  if (!jsonEntry) {
    throw new Error('ZIP archive does not contain a spritesheet.json file.');
  }

  const rawJsonText = await jsonEntry.async('text');
  const metadata = validateVoksaSpritesheetMetadata(JSON.parse(rawJsonText));

  const targetImgName = metadata.meta.image.toLowerCase();
  const isNormalPng = (name: string) =>
    /(?:^|[_/-])(normal|nrm)\.png$/i.test(name);

  const pngEntry =
    entries.find((e) => e.name.toLowerCase().endsWith(targetImgName)) ??
    entries.find((e) => e.name.toLowerCase().endsWith('.png') && !isNormalPng(e.name)) ??
    entries.find((e) => e.name.toLowerCase().endsWith('.png'));

  if (!pngEntry) {
    throw new Error(
      `ZIP archive is missing '${metadata.meta.image}' (no PNG image found).`
    );
  }

  const base64 = await pngEntry.async('base64');
  const imageDataUrl = `data:image/png;base64,${base64}`;

  const normalEntry = entries.find(
    (e) =>
      e !== pngEntry &&
      (e.name.toLowerCase().endsWith('spritesheet_normal.png') ||
        isNormalPng(e.name))
  );
  const normalMapDataUrl = normalEntry
    ? `data:image/png;base64,${await normalEntry.async('base64')}`
    : undefined;

  let sheetWidth = 0;
  let sheetHeight = 0;
  try {
    const dims = await measureImageDataUrl(imageDataUrl);
    sheetWidth = dims.width;
    sheetHeight = dims.height;
  } catch {
    const inferred = inferSheetDimensionsFromMetadata(metadata);
    sheetWidth = inferred.width;
    sheetHeight = inferred.height;
  }

  return {
    id: generateId('sprite'),
    name: cleanAssetName(filename),
    kind: 'spritesheet',
    imageDataUrl,
    ...(normalMapDataUrl ? { normalMapDataUrl } : {}),
    sheetWidth,
    sheetHeight,
    metadata,
    sourceFilename: filename,
    importedAt: Date.now(),
  };
}

export async function importVoksaPixelPair(
  pngFile: File,
  jsonFile: File
): Promise<SpritesheetAsset> {
  const rawJson = await jsonFile.text();
  const metadata = validateVoksaSpritesheetMetadata(JSON.parse(rawJson));
  const imageDataUrl = await blobToDataUrl(pngFile);

  let sheetWidth = 0;
  let sheetHeight = 0;
  try {
    const dims = await measureImageDataUrl(imageDataUrl);
    sheetWidth = dims.width;
    sheetHeight = dims.height;
  } catch {
    const inferred = inferSheetDimensionsFromMetadata(metadata);
    sheetWidth = inferred.width;
    sheetHeight = inferred.height;
  }

  return {
    id: generateId('sprite'),
    name: cleanAssetName(pngFile.name),
    kind: 'spritesheet',
    imageDataUrl,
    sheetWidth,
    sheetHeight,
    metadata,
    sourceFilename: `${pngFile.name} + ${jsonFile.name}`,
    importedAt: Date.now(),
  };
}

export async function importTextureFile(file: File): Promise<TextureAsset> {
  const imageDataUrl = await blobToDataUrl(file);
  const dims = await measureImageDataUrl(imageDataUrl).catch(() => ({
    width: 64,
    height: 64,
  }));
  return {
    id: generateId('tex'),
    name: cleanAssetName(file.name),
    kind: 'texture',
    imageDataUrl,
    width: dims.width,
    height: dims.height,
    sourceFilename: file.name,
    importedAt: Date.now(),
  };
}

export async function importModel3DFile(file: File): Promise<Model3DAsset> {
  const lower = file.name.toLowerCase();
  const format = lower.endsWith('.gltf') ? 'gltf' : 'glb';
  const dataUrl = await blobToDataUrl(file);
  return {
    id: generateId('model'),
    name: cleanAssetName(file.name),
    kind: 'model3d',
    dataUrl,
    format,
    sourceFilename: file.name,
    importedAt: Date.now(),
  };
}

export async function importAudioFile(file: File): Promise<AudioAsset> {
  const dataUrl = await blobToDataUrl(file);
  return {
    id: generateId('audio'),
    name: cleanAssetName(file.name),
    kind: 'audio',
    dataUrl,
    mimeType: file.type || 'audio/mpeg',
    sourceFilename: file.name,
    importedAt: Date.now(),
  };
}

/**
 * Smart multi-file importer: detects Voksa Pixel `.zip`, paired `.png` + `.json`,
 * standalone textures, `.glb`/`.gltf` 3D models, and `.wav`/`.ogg`/`.mp3` audio.
 */
export async function importAssetFiles(files: File[]): Promise<{
  assets: AssetRecord[];
  errors: string[];
}> {
  const assets: AssetRecord[] = [];
  const errors: string[] = [];

  const pngFiles = files.filter((f) => f.name.toLowerCase().endsWith('.png'));
  const jsonFiles = files.filter((f) => f.name.toLowerCase().endsWith('.json'));
  const consumed = new Set<File>();

  // Pair spritesheet.png + spritesheet.json if both dropped/selected together
  if (pngFiles.length > 0 && jsonFiles.length > 0) {
    for (const jsonFile of jsonFiles) {
      const base = jsonFile.name.replace(/\.json$/i, '').toLowerCase();
      const matchedPng =
        pngFiles.find(
          (p) =>
            !consumed.has(p) &&
            p.name.replace(/\.png$/i, '').toLowerCase() === base
        ) ?? pngFiles.find((p) => !consumed.has(p));

      if (matchedPng) {
        try {
          const sprite = await importVoksaPixelPair(matchedPng, jsonFile);
          assets.push(sprite);
          consumed.add(matchedPng);
          consumed.add(jsonFile);
        } catch (err) {
          errors.push(
            `${jsonFile.name}: ${err instanceof Error ? err.message : 'Failed to parse spritesheet'}`
          );
        }
      }
    }
  }

  for (const file of files) {
    if (consumed.has(file)) continue;
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.zip')) {
        assets.push(await importVoksaPixelZip(file, file.name));
      } else if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
        assets.push(await importModel3DFile(file));
      } else if (
        lower.endsWith('.wav') ||
        lower.endsWith('.ogg') ||
        lower.endsWith('.mp3')
      ) {
        assets.push(await importAudioFile(file));
      } else if (
        lower.endsWith('.png') ||
        lower.endsWith('.webp') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg')
      ) {
        assets.push(await importTextureFile(file));
      } else {
        errors.push(`Unsupported file type: ${file.name}`);
      }
    } catch (err) {
      errors.push(
        `${file.name}: ${err instanceof Error ? err.message : 'Import failed'}`
      );
    }
  }

  return { assets, errors };
}
