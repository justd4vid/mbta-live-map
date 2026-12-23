import type { LngLat, Train } from "@mbta/server/types";
import type { FeatureCollection, Point } from "geojson";
import type { TrainMap } from "./useTrains.ts";

const DURATION_MS = 1_000;

interface Motion {
  train: Train;
  from: LngLat;
  startedAt: number;
}

/** Glides trains from their previous position to the latest one. */
export class TrainAnimator {
  private motions = new Map<string, Motion>();
  private frame = 0;
  private readonly reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly draw: (data: FeatureCollection<Point>) => void) {}

  setTrains(trains: TrainMap): void {
    const now = performance.now();
    const next = new Map<string, Motion>();
    for (const [id, train] of trains) {
      const previous = this.motions.get(id);
      if (previous?.train === train) {
        next.set(id, previous);
      } else {
        const from = previous ? positionAt(previous, now) : train.position;
        next.set(id, { train, from, startedAt: now });
      }
    }
    this.motions = next;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
  }

  /** The latest data for a train, or undefined once it's out of service. */
  getTrain(id: string): Train | undefined {
    return this.motions.get(id)?.train;
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
  }

  private tick = (): void => {
    const now = this.reducedMotion.matches ? Infinity : performance.now();
    const motions = [...this.motions.values()];
    this.draw({
      type: "FeatureCollection",
      features: motions.map((motion) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: positionAt(motion, now) },
        properties: motion.train,
      })),
    });
    if (motions.some((motion) => now < motion.startedAt + DURATION_MS)) {
      this.frame = requestAnimationFrame(this.tick);
    }
  };
}

function positionAt({ train, from, startedAt }: Motion, now: number): LngLat {
  const t = Math.min(1, Math.max(0, (now - startedAt) / DURATION_MS));
  return [
    from[0] + (train.position[0] - from[0]) * t,
    from[1] + (train.position[1] - from[1]) * t,
  ];
}
