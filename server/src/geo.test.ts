import assert from "node:assert/strict";
import { test } from "node:test";
import { trackBearingAt } from "./geo.ts";
import type { LngLat } from "./types.ts";

// Heads north, then turns east.
const path: LngLat[] = [
  [-71.1, 42.3],
  [-71.1, 42.4],
  [-71.0, 42.4],
];
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.5, `${actual} is not near ${expected}`);

test("uses the bearing of the nearest segment", () => {
  near(trackBearingAt([-71.101, 42.35], [path])!.bearing, 0);
  near(trackBearingAt([-71.05, 42.401], [path])!.bearing, 90);
});

test("reversing the path reverses the bearing", () => {
  const reversed = path.toReversed();
  near(trackBearingAt([-71.1, 42.35], [reversed])!.bearing, 180);
  near(trackBearingAt([-71.05, 42.4], [reversed])!.bearing, 270);
});

test("picks the closest of several paths and measures distance in meters", () => {
  const far: LngLat[] = [[-70, 42.3], [-70, 42.2]];
  const result = trackBearingAt([-71.1, 42.299], [far, path])!;
  near(result.bearing, 0);
  near(result.distanceMeters, 111.3);
});

test("returns null when there is no track", () => {
  assert.equal(trackBearingAt([-71, 42], []), null);
  assert.equal(trackBearingAt([-71, 42], [[[-71, 42], [-71, 42]]]), null);
});
