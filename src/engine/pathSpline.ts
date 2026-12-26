import type { Vec3 } from '../types/project';

export type PathCurveMode = 'linear' | 'catmullRom';

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Samples a position and normalized tangent along a 2D/3D waypoint path
 * supporting both Linear segments and smooth Catmull-Rom splines (Godot Path2D/Path3D style).
 */
export function samplePathPoint(
  points: Vec3[],
  normalizedT: number,
  curve: PathCurveMode = 'catmullRom',
  closed = false
): { position: Vec3; tangent: Vec3 } {
  if (points.length === 0) {
    return { position: [0, 0, 0], tangent: [1, 0, 0] };
  }
  if (points.length === 1) {
    return { position: [...points[0]] as Vec3, tangent: [1, 0, 0] };
  }

  const n = points.length;
  const spans = closed ? n : n - 1;
  const clampedT = closed
    ? ((normalizedT % 1) + 1) % 1
    : Math.max(0, Math.min(1, normalizedT));

  const scaled = clampedT * spans;
  const segIdx = Math.min(spans - 1, Math.floor(scaled));
  const localT = scaled - segIdx;

  const getPt = (idx: number): Vec3 => {
    if (closed) {
      return points[((idx % n) + n) % n];
    }
    return points[Math.max(0, Math.min(n - 1, idx))];
  };

  const p1 = getPt(segIdx);
  const p2 = getPt(segIdx + 1);

  let pos: Vec3;
  if (curve === 'linear' || n < 3) {
    pos = [
      p1[0] + (p2[0] - p1[0]) * localT,
      p1[1] + (p2[1] - p1[1]) * localT,
      p1[2] + (p2[2] - p1[2]) * localT,
    ];
  } else {
    const p0 = getPt(segIdx - 1);
    const p3 = getPt(segIdx + 2);
    pos = [
      catmullRom1D(p0[0], p1[0], p2[0], p3[0], localT),
      catmullRom1D(p0[1], p1[1], p2[1], p3[1], localT),
      catmullRom1D(p0[2], p1[2], p2[2], p3[2], localT),
    ];
  }

  // Numerical forward tangent
  const eps = 0.002;
  const nextT = closed ? (clampedT + eps) % 1 : Math.min(1, clampedT + eps);
  const prevT = closed ? (clampedT - eps + 1) % 1 : Math.max(0, clampedT - eps);

  const sampleRaw = (u: number): Vec3 => {
    const sc = u * spans;
    const si = Math.min(spans - 1, Math.floor(sc));
    const lt = sc - si;
    const a = getPt(si);
    const b = getPt(si + 1);
    if (curve === 'linear' || n < 3) {
      return [
        a[0] + (b[0] - a[0]) * lt,
        a[1] + (b[1] - a[1]) * lt,
        a[2] + (b[2] - a[2]) * lt,
      ];
    }
    const pm = getPt(si - 1);
    const pp = getPt(si + 2);
    return [
      catmullRom1D(pm[0], a[0], b[0], pp[0], lt),
      catmullRom1D(pm[1], a[1], b[1], pp[1], lt),
      catmullRom1D(pm[2], a[2], b[2], pp[2], lt),
    ];
  };

  const pPrev = sampleRaw(prevT);
  const pNext = sampleRaw(nextT);
  const dx = pNext[0] - pPrev[0];
  const dy = pNext[1] - pPrev[1];
  const dz = pNext[2] - pPrev[2];
  const len = Math.hypot(dx, dy, dz) || 1;

  return {
    position: pos,
    tangent: [dx / len, dy / len, dz / len],
  };
}

/**
 * Generates polyline sample vertices for rendering path gizmos and estimating arc length.
 */
export function samplePathPolyline(
  points: Vec3[],
  curve: PathCurveMode = 'catmullRom',
  closed = false,
  segmentsPerSpan = 12
): Vec3[] {
  if (points.length < 2) return points.map((p) => [...p] as Vec3);
  const spans = closed ? points.length : points.length - 1;
  const totalSteps = Math.max(2, spans * Math.max(2, segmentsPerSpan));
  const out: Vec3[] = [];
  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    out.push(samplePathPoint(points, t, curve, closed).position);
  }
  return out;
}

export function computePathLength(
  points: Vec3[],
  curve: PathCurveMode = 'catmullRom',
  closed = false
): number {
  const poly = samplePathPolyline(points, curve, closed, 10);
  let len = 0;
  for (let i = 1; i < poly.length; i++) {
    len += Math.hypot(
      poly[i][0] - poly[i - 1][0],
      poly[i][1] - poly[i - 1][1],
      poly[i][2] - poly[i - 1][2]
    );
  }
  return Math.max(0.01, len);
}
