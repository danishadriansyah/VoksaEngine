import type { SpritesheetAsset, VoksaSpritesheetMetadata } from '../types/project';
import {
  importVoksaPixelZip,
  inferSheetDimensionsFromMetadata,
  validateVoksaSpritesheetMetadata,
} from './voksaPixelImporter';

export const VOKSA_SYNC_CHANNEL = 'voksa_ecosystem_sync';

export interface VoksaLiveSyncPayload {
  type: 'VOKSA_SPRITE_SYNC';
  assetId?: string;
  name: string;
  imageDataUrl: string;
  normalMapDataUrl?: string;
  metadata: VoksaSpritesheetMetadata;
  sheetWidth?: number;
  sheetHeight?: number;
}

interface WatchedZipEntry {
  assetId: string;
  filename: string;
  handle: FileSystemFileHandle;
  lastModified: number;
}

export interface LiveSyncCallbacks {
  onSpriteSynced: (asset: SpritesheetAsset, sourceLabel: string) => void;
  onStatusChange?: (status: {
    listening: boolean;
    watchedFiles: Array<{ assetId: string; filename: string }>;
  }) => void;
  onError?: (message: string) => void;
}

export function normalizeSyncedSpritePayload(
  payload: VoksaLiveSyncPayload
): SpritesheetAsset {
  const metadata = validateVoksaSpritesheetMetadata(payload.metadata);
  const inferred = inferSheetDimensionsFromMetadata(metadata);
  const stableId =
    payload.assetId?.trim() ||
    `sync_${payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'sprite'}`;

  return {
    id: stableId,
    name: payload.name.trim() || 'Voksa Pixel Live Sprite',
    kind: 'spritesheet',
    imageDataUrl: payload.imageDataUrl,
    ...(payload.normalMapDataUrl ? { normalMapDataUrl: payload.normalMapDataUrl } : {}),
    sheetWidth: payload.sheetWidth || inferred.width,
    sheetHeight: payload.sheetHeight || inferred.height,
    metadata,
    sourceFilename: `${payload.name} (Live Sync)`,
    importedAt: Date.now(),
  };
}

/**
 * Multi-transport Voksa Pixel <-> Voksa Engine Live Sync Service:
 * 1. File System Access API hot-reload watcher for exported `_engine.zip` files (works across ANY port/domain!)
 * 2. BroadcastChannel ('voksa_ecosystem_sync') for same-origin live pushes
 * 3. window.postMessage ('VOKSA_SPRITE_SYNC') for cross-port/cross-domain opener pushes
 */
export class VoksaLiveSyncService {
  private callbacks: LiveSyncCallbacks | null = null;
  private channel: BroadcastChannel | null = null;
  private watched = new Map<string, WatchedZipEntry>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private listening = false;

  start(callbacks: LiveSyncCallbacks): void {
    this.callbacks = callbacks;
    if (this.listening) return;
    this.listening = true;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(VOKSA_SYNC_CHANNEL);
        this.channel.onmessage = (e) => {
          this.handleIncomingPayload(e.data, 'BroadcastChannel');
        };
      } catch {
        // Ignore unsupported BroadcastChannel environments
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('message', this.handleWindowMessage);
      (window as unknown as Record<string, unknown>).voksaLiveSync = (
        payload: VoksaLiveSyncPayload
      ) => this.handleIncomingPayload(payload, 'Direct API');

      // Notify opener (e.g. Voksa Pixel) immediately when launched via "Send to Voksa Engine"
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({ type: 'VOKSA_ENGINE_READY' }, '*');
        }
      } catch {
        // Ignore cross-origin opener restriction
      }
    }

    this.pollTimer = setInterval(() => {
      void this.pollWatchedFiles();
    }, 1200);

    this.emitStatus();
  }

  stop(): void {
    this.listening = false;
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.handleWindowMessage);
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.watched.clear();
    this.emitStatus();
  }

  private handleWindowMessage = (e: MessageEvent): void => {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'VOKSA_ENGINE_PING') {
      try {
        (e.source as Window | null)?.postMessage(
          { type: 'VOKSA_ENGINE_READY' },
          '*'
        );
      } catch {
        // Ignore cross-origin reply errors
      }
      return;
    }
    if (e.data.type === 'VOKSA_SPRITE_SYNC') {
      const synced = this.handleIncomingPayload(
        e.data as VoksaLiveSyncPayload,
        'postMessage'
      );
      if (synced) {
        try {
          (e.source as Window | null)?.postMessage(
            {
              type: 'VOKSA_SYNC_ACK',
              assetId: synced.id,
              name: synced.name,
            },
            '*'
          );
        } catch {
          // Ignore cross-origin ACK errors
        }
      }
    }
  };

  private handleIncomingPayload(
    raw: unknown,
    transport: string
  ): SpritesheetAsset | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Partial<VoksaLiveSyncPayload>;
    if (obj.type !== 'VOKSA_SPRITE_SYNC' || !obj.imageDataUrl || !obj.metadata) {
      return null;
    }
    try {
      const asset = normalizeSyncedSpritePayload(obj as VoksaLiveSyncPayload);
      this.callbacks?.onSpriteSynced(asset, transport);
      return asset;
    } catch (err) {
      this.callbacks?.onError?.(
        `Live sync (${transport}) rejected: ${err instanceof Error ? err.message : String(err)}`
      );
      return null;
    }
  }

  supportsFileWatcher(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker ===
        'function'
    );
  }

  async pickAndWatchVoksaZip(targetAssetId?: string): Promise<boolean> {
    if (!this.supportsFileWatcher()) {
      this.callbacks?.onError?.(
        'File System Access API is not supported in this browser (use Chrome/Edge desktop).'
      );
      return false;
    }

    try {
      const picker = (
        window as unknown as {
          showOpenFilePicker: (opts: unknown) => Promise<FileSystemFileHandle[]>;
        }
      ).showOpenFilePicker;

      const [handle] = await picker({
        multiple: false,
        types: [
          {
            description: 'Voksa Pixel Engine Export (.zip)',
            accept: { 'application/zip': ['.zip'] },
          },
        ],
      });
      if (!handle) return false;

      const file = await handle.getFile();
      const imported = await importVoksaPixelZip(file, file.name);
      const stableId = targetAssetId || imported.id;
      const syncedAsset: SpritesheetAsset = {
        ...imported,
        id: stableId,
      };

      this.watched.set(stableId, {
        assetId: stableId,
        filename: file.name,
        handle,
        lastModified: file.lastModified,
      });

      this.callbacks?.onSpriteSynced(syncedAsset, `Live Watch (${file.name})`);
      this.emitStatus();
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return false;
      }
      this.callbacks?.onError?.(
        `Watch failed: ${err instanceof Error ? err.message : String(err)}`
      );
      return false;
    }
  }

  unwatchAsset(assetId: string): void {
    if (this.watched.delete(assetId)) {
      this.emitStatus();
    }
  }

  private async pollWatchedFiles(): Promise<void> {
    if (this.watched.size === 0) return;
    for (const entry of this.watched.values()) {
      try {
        const file = await entry.handle.getFile();
        if (file.lastModified > entry.lastModified) {
          entry.lastModified = file.lastModified;
          const updated = await importVoksaPixelZip(file, file.name);
          this.callbacks?.onSpriteSynced(
            { ...updated, id: entry.assetId },
            `Hot-Reload (${file.name})`
          );
        }
      } catch {
        // File might be mid-write by Voksa Pixel; retry on next poll tick
      }
    }
  }

  private emitStatus(): void {
    this.callbacks?.onStatusChange?.({
      listening: this.listening,
      watchedFiles: Array.from(this.watched.values()).map((w) => ({
        assetId: w.assetId,
        filename: w.filename,
      })),
    });
  }
}

export const voksaLiveSync = new VoksaLiveSyncService();
