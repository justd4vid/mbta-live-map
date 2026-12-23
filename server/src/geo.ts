import type { LngLat } from "./types.ts";

const METERS_PER_DEGREE = 111_320;

/**
 * Finds the point on any of `paths` closest to `point`, and the compass bearing
 * of the track there. Paths are ordered in the direction of travel, so this is
 * the way a train at that point is heading.
 *
 * Uses a flat-earth approximation, which is accurate at city scale.
 */
export function trackBearingAt(
  point: LngLat,
  paths: LngLat[][],
): { bearing: number; distanceMeters: number } | null {
  const lngScale = Math.cos((point[1] * Math.PI) / 180) * METERS_PER_DEGREE;
  let best: { bearing: number; distanceMeters: number } | null = null;

  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1]!;
      const to = path[i]!;
      // Segment start and direction in meters, relative to the point.
      const ax = (from[0] - point[0]) * lngScale;
      const ay = (from[1] - point[1]) * METERS_PER_DEGREE;
      const dx = (to[0] - from[0]) * lngScale;
      const dy = (to[1] - from[1]) * METERS_PER_DEGREE;
      const lengthSquared = dx * dx + dy * dy;
      if (lengthSquared === 0) continue;

      const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / lengthSquared));
      const distanceMeters = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || distanceMeters < best.distanceMeters) {
        const degrees = (Math.atan2(dx, dy) * 180) / Math.PI;
        best = { bearing: (degrees + 360) % 360, distanceMeters };
      }
    }
  }
  return best;
}
