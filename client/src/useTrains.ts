import type { StreamEvents, Train } from "@mbta/server/types";
import { useEffect, useState } from "react";

export type TrainMap = ReadonlyMap<string, Train>;

const RETRY_MS = 3_000;

/** Subscribes to live trains. `live` is false while either connection is down. */
export function useTrains(): { trains: TrainMap; live: boolean } {
  const [trains, setTrains] = useState<TrainMap>(new Map());
  const [live, setLive] = useState(false);

  useEffect(() => {
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout>;

    const connect = () => {
      source = new EventSource("/api/stream");
      const on = <E extends keyof StreamEvents>(
        event: E,
        handler: (data: StreamEvents[E]) => void,
      ) =>
        source.addEventListener(event, (message) =>
          handler(JSON.parse((message as MessageEvent<string>).data)),
        );

      on("reset", (all) => setTrains(new Map(all.map((train) => [train.id, train]))));
      on("update", (train) => setTrains((prev) => new Map(prev).set(train.id, train)));
      on("remove", ({ id }) =>
        setTrains((prev) => {
          const next = new Map(prev);
          next.delete(id);
          return next;
        }),
      );
      on("status", (status) => setLive(status.live));

      source.onerror = () => {
        setLive(false);
        // The browser retries dropped connections itself, but gives up for good
        // on an HTTP error, such as the dev proxy's 500 while the server restarts.
        if (source.readyState === EventSource.CLOSED) {
          retry = setTimeout(connect, RETRY_MS);
        }
      };
    };

    connect();
    return () => {
      clearTimeout(retry);
      source.close();
    };
  }, []);

  return { trains, live };
}
