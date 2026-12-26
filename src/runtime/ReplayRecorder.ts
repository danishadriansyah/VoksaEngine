import type { Vec3 } from '../types/project';
import type { RuntimeInputState } from './ScriptRunner';

export interface ReplayFrame {
  time: number;
  keysDown: string[];
  keysPressed: string[];
  playerPos: Vec3;
}

export interface ReplayRecording {
  id: string;
  sceneId: string;
  recordedAt: number;
  durationSec: number;
  frames: ReplayFrame[];
}

export type ReplayMode = 'idle' | 'recording' | 'playing';

/**
 * Pure zero-React Input Replay & Ghost Recorder for speedruns and deterministic Play Mode QA.
 */
export class InputReplayRecorder {
  private mode: ReplayMode = 'idle';
  private activeRecording: ReplayRecording | null = null;
  private lastCompleted: ReplayRecording | null = null;
  private elapsed = 0;
  private playCursor = 0;

  getMode(): ReplayMode {
    return this.mode;
  }

  getLastRecording(): ReplayRecording | null {
    return this.lastCompleted;
  }

  getFrameCount(): number {
    if (this.mode === 'recording' && this.activeRecording) {
      return this.activeRecording.frames.length;
    }
    return this.lastCompleted?.frames.length ?? 0;
  }

  startRecording(sceneId: string): void {
    this.mode = 'recording';
    this.elapsed = 0;
    this.activeRecording = {
      id: `rep_${Date.now().toString(36)}`,
      sceneId,
      recordedAt: Date.now(),
      durationSec: 0,
      frames: [],
    };
  }

  recordFrame(dt: number, input: RuntimeInputState, playerPos: Vec3): void {
    if (this.mode !== 'recording' || !this.activeRecording) return;
    this.elapsed += dt;
    this.activeRecording.durationSec = Number(this.elapsed.toFixed(3));
    this.activeRecording.frames.push({
      time: Number(this.elapsed.toFixed(4)),
      keysDown: Array.from(input.keysDown),
      keysPressed: Array.from(input.keysPressedThisFrame),
      playerPos: [
        Number(playerPos[0].toFixed(3)),
        Number(playerPos[1].toFixed(3)),
        Number(playerPos[2].toFixed(3)),
      ],
    });
  }

  stopRecording(): ReplayRecording | null {
    if (this.mode !== 'recording') return this.lastCompleted;
    this.mode = 'idle';
    if (this.activeRecording && this.activeRecording.frames.length > 0) {
      this.lastCompleted = this.activeRecording;
    }
    this.activeRecording = null;
    return this.lastCompleted;
  }

  startPlayback(recording?: ReplayRecording): boolean {
    const target = recording ?? this.lastCompleted;
    if (!target || target.frames.length === 0) return false;
    this.lastCompleted = target;
    this.mode = 'playing';
    this.elapsed = 0;
    this.playCursor = 0;
    return true;
  }

  stopPlayback(): void {
    if (this.mode === 'playing') {
      this.mode = 'idle';
      this.playCursor = 0;
    }
  }

  stepPlayback(dt: number): {
    input: RuntimeInputState | null;
    ghostPos: Vec3 | null;
    finished: boolean;
  } {
    if (this.mode !== 'playing' || !this.lastCompleted) {
      return { input: null, ghostPos: null, finished: true };
    }
    const frames = this.lastCompleted.frames;
    if (this.playCursor >= frames.length) {
      this.mode = 'idle';
      return { input: null, ghostPos: null, finished: true };
    }

    this.elapsed += dt;
    const frame = frames[this.playCursor];
    this.playCursor += 1;

    const finished = this.playCursor >= frames.length;
    if (finished) {
      this.mode = 'idle';
    }

    return {
      input: {
        keysDown: new Set(frame.keysDown),
        keysPressedThisFrame: new Set(frame.keysPressed),
      },
      ghostPos: [...frame.playerPos] as Vec3,
      finished,
    };
  }
}

export function serializeReplay(recording: ReplayRecording): string {
  return JSON.stringify(recording);
}

export function parseReplay(raw: string): ReplayRecording {
  const parsed = JSON.parse(raw) as Partial<ReplayRecording>;
  if (!parsed || !Array.isArray(parsed.frames)) {
    throw new Error('Invalid replay JSON: missing frames array.');
  }
  return {
    id: parsed.id || `rep_${Date.now().toString(36)}`,
    sceneId: parsed.sceneId || '',
    recordedAt: parsed.recordedAt || Date.now(),
    durationSec: parsed.durationSec || 0,
    frames: parsed.frames,
  };
}
