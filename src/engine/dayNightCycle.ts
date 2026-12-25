import type { DayNightCycleConfig } from '../types/project';

export type DayNightPhase = 'night' | 'dawn' | 'day' | 'dusk';

export interface DayNightEvaluatedState {
  phase: DayNightPhase;
  timeOfDay: number;
  skyColor: string;
  fogColor: string;
  ambientColor: string;
  ambientIntensity: number;
  sunColor: string;
  sunIntensity: number;
  /** Sun elevation angle in radians (0 at horizon, PI/2 at noon) */
  sunElevationRad: number;
}

export function createDefaultDayNightCycle(): DayNightCycleConfig {
  return {
    enabled: false,
    timeOfDay: 14.5,
    cycleDurationSec: 120,
    autoAdvance: true,
  };
}

interface ColorStop {
  hour: number;
  sky: [number, number, number];
  ambient: [number, number, number];
  ambientIntensity: number;
  sun: [number, number, number];
  sunIntensity: number;
}

const DAY_NIGHT_STOPS: ColorStop[] = [
  {
    hour: 0,
    sky: [11, 14, 28],
    ambient: [46, 62, 108],
    ambientIntensity: 0.36,
    sun: [110, 145, 220],
    sunIntensity: 0.35,
  },
  {
    hour: 5.5,
    sky: [34, 28, 52],
    ambient: [130, 96, 118],
    ambientIntensity: 0.52,
    sun: [232, 134, 88],
    sunIntensity: 0.75,
  },
  {
    hour: 7.5,
    sky: [86, 118, 168],
    ambient: [188, 174, 164],
    ambientIntensity: 0.76,
    sun: [255, 212, 162],
    sunIntensity: 1.35,
  },
  {
    hour: 12.5,
    sky: [108, 158, 214],
    ambient: [212, 224, 245],
    ambientIntensity: 0.92,
    sun: [255, 248, 232],
    sunIntensity: 1.65,
  },
  {
    hour: 17.5,
    sky: [92, 62, 86],
    ambient: [196, 128, 106],
    ambientIntensity: 0.68,
    sun: [244, 132, 78],
    sunIntensity: 1.15,
  },
  {
    hour: 20.0,
    sky: [22, 22, 42],
    ambient: [78, 86, 132],
    ambientIntensity: 0.44,
    sun: [132, 156, 224],
    sunIntensity: 0.48,
  },
  {
    hour: 24.0,
    sky: [11, 14, 28],
    ambient: [46, 62, 108],
    ambientIntensity: 0.36,
    sun: [110, 145, 220],
    sunIntensity: 0.35,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rgbToHex(rgb: [number, number, number]): string {
  const clamp = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${clamp(rgb[0])}${clamp(rgb[1])}${clamp(rgb[2])}`;
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function normalizeHour(hour: number): number {
  if (!Number.isFinite(hour)) return 12;
  const wrapped = hour % 24;
  return wrapped < 0 ? wrapped + 24 : wrapped;
}

export function advanceTimeOfDay(
  currentHours: number,
  dtSeconds: number,
  cycleDurationSec: number
): number {
  const dur = Math.max(5, cycleDurationSec || 120);
  const deltaHours = (dtSeconds / dur) * 24;
  return normalizeHour(currentHours + deltaHours);
}

export function evaluateDayNightState(rawHour: number): DayNightEvaluatedState {
  const hour = normalizeHour(rawHour);

  let a = DAY_NIGHT_STOPS[0];
  let b = DAY_NIGHT_STOPS[DAY_NIGHT_STOPS.length - 1];
  for (let i = 0; i < DAY_NIGHT_STOPS.length - 1; i++) {
    if (hour >= DAY_NIGHT_STOPS[i].hour && hour <= DAY_NIGHT_STOPS[i + 1].hour) {
      a = DAY_NIGHT_STOPS[i];
      b = DAY_NIGHT_STOPS[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, b.hour - a.hour);
  const t = Math.max(0, Math.min(1, (hour - a.hour) / span));

  const skyRgb = lerpRgb(a.sky, b.sky, t);
  const ambRgb = lerpRgb(a.ambient, b.ambient, t);
  const sunRgb = lerpRgb(a.sun, b.sun, t);

  const phase: DayNightPhase =
    hour >= 5 && hour < 8
      ? 'dawn'
      : hour >= 8 && hour < 17
        ? 'day'
        : hour >= 17 && hour < 20.5
          ? 'dusk'
          : 'night';

  const sunElevationRad = ((hour - 6) / 24) * Math.PI * 2;

  return {
    phase,
    timeOfDay: hour,
    skyColor: rgbToHex(skyRgb),
    fogColor: rgbToHex(skyRgb),
    ambientColor: rgbToHex(ambRgb),
    ambientIntensity: Number(lerp(a.ambientIntensity, b.ambientIntensity, t).toFixed(3)),
    sunColor: rgbToHex(sunRgb),
    sunIntensity: Number(lerp(a.sunIntensity, b.sunIntensity, t).toFixed(3)),
    sunElevationRad,
  };
}
