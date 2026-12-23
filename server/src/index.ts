import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { MbtaClient } from "./mbta.ts";
import { TrainRelay } from "./relay.ts";
import { RequestLog } from "./requestLog.ts";

const PORT = 3001;
const KEEP_ALIVE_MS = 15_000;

const apiKey = process.env.MBTA_API_V3_KEY;
if (!apiKey) {
  console.error("MBTA_API_V3_KEY is missing. Copy .env.example to .env and set it.");
  process.exit(1);
}

const requests = new RequestLog(
  fileURLToPath(new URL("../data/requests.jsonl", import.meta.url)),
);
const client = new MbtaClient(apiKey, requests);
const index = await client.loadNetwork();
const relay = new TrainRelay(client, index);
void relay.run();

const app = new Hono();

app.get("/api/network", (c) => c.json(index.network));

/** How much of the MBTA rate limit we have used over the last 24 hours. */
app.get("/api/usage", (c) => c.json(requests.summary()));

app.get("/api/stream", (c) =>
  streamSSE(c, async (stream) => {
    const unsubscribe = relay.subscribe(({ event, data }) => {
      void stream.writeSSE({ event, data: JSON.stringify(data) });
    });
    stream.onAbort(unsubscribe);
    // Stops proxies from closing a quiet connection, e.g. overnight.
    while (!stream.aborted) {
      await stream.sleep(KEEP_ALIVE_MS);
      await stream.write(": keep-alive\n\n");
    }
  }),
);

serve({ fetch: app.fetch, port: PORT, hostname: "127.0.0.1" }, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
