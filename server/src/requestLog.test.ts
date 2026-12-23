import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { RequestLog } from "./requestLog.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const entry = (at: number, status: number | null = 200) => ({
  at,
  path: "/stops",
  status,
  limit: 1000,
  remaining: 990,
});

function tempFile(t: { after(fn: () => void): void }): string {
  const dir = mkdtempSync(join(tmpdir(), "request-log-"));
  t.after(() => rmSync(dir, { recursive: true }));
  return join(dir, "data", "requests.jsonl");
}

test("counts requests per minute and over 24 hours", (t) => {
  const log = new RequestLog(tempFile(t));
  const now = Date.parse("2026-01-02T12:00:30Z");
  log.add(entry(now - 25 * HOUR + MINUTE)); // Outside the window.
  log.add(entry(now - 2 * HOUR));
  log.add(entry(now - 2 * HOUR, 403));
  log.add(entry(now - 1_000, null));

  const summary = log.summary(now);
  assert.equal(summary.last24Hours, 3);
  assert.equal(summary.lastMinute, 1);
  assert.equal(summary.busiestMinute, 2);
  assert.equal(summary.failed, 2);
  assert.equal(summary.reportedByMbta?.usedThatMinute, 10);
  assert.deepEqual(summary.perMinute, {
    "2026-01-02T10:00:00.000Z": 2,
    "2026-01-02T12:00:00.000Z": 1,
  });
});

test("survives a restart, skips broken lines and prunes old entries", (t) => {
  const file = tempFile(t);
  const now = Date.now();
  const first = new RequestLog(file);
  first.add(entry(now - 30 * HOUR));
  first.add(entry(now - HOUR));
  first.add(entry(now));
  appendFileSync(file, '{"at":12');

  assert.equal(new RequestLog(file).summary(now).last24Hours, 2);
  assert.equal(readFileSync(file, "utf8").trim().split("\n")[0], JSON.stringify(entry(now - HOUR)));
});
