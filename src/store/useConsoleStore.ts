import { create } from 'zustand';

export type LogLevel = 'info' | 'warn' | 'error';

export interface ConsoleLogEntry {
  id: string;
  time: string;
  level: LogLevel;
  source: string;
  message: string;
}

interface ConsoleStoreState {
  logs: ConsoleLogEntry[];
  log: (level: LogLevel, source: string, message: string) => void;
  clear: () => void;
}

let logSeq = 0;

function formatNow(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export const useConsoleStore = create<ConsoleStoreState>((set) => ({
  logs: [
    {
      id: 'log_boot',
      time: formatNow(),
      level: 'info',
      source: 'Engine',
      message:
        'Voksa Engine Phase 1 initialized — 2.5D starter scene ready. Drop a Voksa Pixel .zip or .glb into Assets or Viewport.',
    },
  ],
  log: (level, source, message) =>
    set((state) => {
      logSeq += 1;
      const entry: ConsoleLogEntry = {
        id: `log_${logSeq}`,
        time: formatNow(),
        level,
        source,
        message,
      };
      return { logs: [...state.logs.slice(-199), entry] };
    }),
  clear: () => set({ logs: [] }),
}));
