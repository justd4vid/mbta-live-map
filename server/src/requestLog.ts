import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const MINUTE_MS = 60_000;
const WINDOW_MS = 24 * 60 * MINUTE_MS;

/** One request to the MBTA. */
export interface RequestEntry {
  /** When the request was sent, in milliseconds since 1970. */
  at: number;
  path: string;
  /** HTTP status, or null if no response arrived. */
  status: number | null;
  /** Rate-limit numbers reported by the MBTA, covering all use of the key. */
  limit: number | null;
  remaining: number | null;
}

/**
 * Records every request made with the MBTA key over the last 24 hours. Entries
 * are kept in a file, one JSON object per line, so they survive restarts.
 */
export class RequestLog {
  private entries: RequestEntry[];

  constructor(private readonly file: string) {
    mkdirSync(dirname(file), { recursive: true });
    this.entries = readEntries(file);
    this.prune(Date.now());
  }

  /** Same as the built-in fetch, but logs the request. */
  async fetch(url: URL, init: RequestInit): Promise<Response> {
    const at = Date.now();
    let response: Response | undefined;
    try {
      response = await fetch(url, init);
      return response;
    } finally {
      this.add({
        at,
        path: url.pathname,
        status: response?.status ?? null,
        limit: numberHeader(response, "x-ratelimit-limit"),
        remaining: numberHeader(response, "x-ratelimit-remaining"),
      });
    }
  }

  add(entry: RequestEntry): void {
    this.entries.push(entry);
    appendFileSync(this.file, `${JSON.stringify(entry)}\n`);
    const quota =
      entry.remaining === null ? "" : ` (${entry.remaining}/${entry.limit} left this minute)`;
    console.log(`MBTA request: ${entry.path} ${entry.status ?? "no response"}${quota}`);
    this.prune(entry.at);
  }

  summary(now = Date.now()) {
    const entries = this.entries.filter((e) => e.at > now - WINDOW_MS);
    const perMinute = countBy(entries, (e) =>
      new Date(Math.floor(e.at / MINUTE_MS) * MINUTE_MS).toISOString(),
    );
    const latest = entries.findLast((e) => e.limit !== null && e.remaining !== null);
    return {
      last24Hours: entries.length,
      lastMinute: entries.filter((e) => e.at > now - MINUTE_MS).length,
      busiestMinute: Math.max(0, ...Object.values(perMinute)),
      failed: entries.filter((e) => e.status === null || e.status >= 400).length,
      /** As of our latest request. Includes use of the key outside this server. */
      reportedByMbta: latest
        ? {
            at: new Date(latest.at).toISOString(),
            limitPerMinute: latest.limit!,
            usedThatMinute: latest.limit! - latest.remaining!,
          }
        : null,
      byPath: countBy(entries, (e) => e.path),
      /** Minutes with no requests are left out. Times are UTC. */
      perMinute,
    };
  }

  /** Drops entries older than 24 hours, from memory and the file. */
  private prune(now: number): void {
    const oldest = this.entries[0];
    // Allow an extra hour so the file isn't rewritten on every request.
    if (!oldest || oldest.at > now - WINDOW_MS - 60 * MINUTE_MS) return;
    this.entries = this.entries.filter((e) => e.at > now - WINDOW_MS);
    writeFileSync(this.file, this.entries.map((e) => `${JSON.stringify(e)}\n`).join(""));
  }
}

function readEntries(file: string): RequestEntry[] {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return text.split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line) as RequestEntry];
    } catch {
      return []; // Blank, or cut short by a crash.
    }
  });
}

function numberHeader(response: Response | undefined, name: string): number | null {
  const value = response?.headers.get(name);
  return value ? Number(value) : null;
}

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return counts;
}
