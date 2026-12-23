# mbta-live-map

Live map of Boston's Red, Orange, Green and Blue Line trains.

![Screenshot of UI](image.png)

## Setup

1. Install dependencies: `pnpm install`
2. Copy `.env.example` to `.env` and add your [MBTA API key](https://api-v3.mbta.com).
3. Start the app: `pnpm dev`, then open http://localhost:5173

Other commands: `pnpm typecheck`, `pnpm test`, `pnpm build`.

## How it works

- `server/` (Hono) holds the API key. It loads tracks and stations once, keeps a
  single live connection to the MBTA, and relays train updates to every browser.
- `client/` (React, MapLibre) draws the map from `/api/network` and `/api/stream`.

## Checking API usage

Open http://localhost:3001/api/usage while the app is running to see requests made
with the MBTA key over the last 24 hours. The MBTA limits to 1000 requests / min by default; 
because we use SSE, our actual is 10 request / min at startup, and none after. 

The `reportedByMbta` field is the MBTA's own count for the key, as of the server's latest
request. It includes requests made outside this app; the other numbers don't.
