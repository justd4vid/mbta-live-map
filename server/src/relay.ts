import type { MbtaClient, NetworkIndex, Vehicle } from "./mbta.ts";
import type { StreamEvents, Train } from "./types.ts";

export type RelayMessage = {
  [E in keyof StreamEvents]: { event: E; data: StreamEvents[E] };
}[keyof StreamEvents];

type Listener = (message: RelayMessage) => void;

/** Reconnect if the MBTA sends nothing at all, not even a keep-alive, this long. */
const IDLE_TIMEOUT_MS = 90_000;
const MAX_RETRY_MS = 30_000;

/**
 * Holds the single upstream connection to the MBTA, remembers the latest state
 * of every train, and passes changes on to any number of listeners.
 */
export class TrainRelay {
  private readonly trains = new Map<string, Train>();
  private readonly listeners = new Set<Listener>();
  private live = false;

  constructor(
    private readonly client: MbtaClient,
    private readonly index: NetworkIndex,
  ) {}

  /** Sends the current state to `listener`, then every change after it. */
  subscribe(listener: Listener): () => void {
    listener({ event: "reset", data: [...this.trains.values()] });
    listener({ event: "status", data: { live: this.live } });
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Keeps the upstream connection open forever, reconnecting with backoff. */
  async run(): Promise<never> {
    let retryMs = 1_000;
    while (true) {
      const abort = new AbortController();
      const onIdle = () => abort.abort(new Error("no data received, reconnecting"));
      let idle = setTimeout(onIdle, IDLE_TIMEOUT_MS);
      const onActivity = () => {
        clearTimeout(idle);
        idle = setTimeout(onIdle, IDLE_TIMEOUT_MS);
      };
      try {
        for await (const { event, data } of this.client.streamVehicles(
          abort.signal,
          onActivity,
        )) {
          this.handle(event, data);
          this.setLive(true);
          retryMs = 1_000;
        }
        console.warn("MBTA stream closed, reconnecting");
      } catch (error) {
        console.warn("MBTA stream failed:", error instanceof Error ? error.message : error);
      } finally {
        clearTimeout(idle);
        abort.abort();
      }
      this.setLive(false);
      await new Promise((resolve) => setTimeout(resolve, retryMs));
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
    }
  }

  private handle(event: string | undefined, data: unknown): void {
    switch (event) {
      case "reset": {
        this.trains.clear();
        for (const vehicle of data as Vehicle[]) {
          const train = this.index.toTrain(vehicle);
          if (train) this.trains.set(train.id, train);
        }
        this.broadcast({ event: "reset", data: [...this.trains.values()] });
        break;
      }
      case "add":
      case "update": {
        const vehicle = data as Vehicle;
        const train = this.index.toTrain(vehicle);
        if (train) {
          this.trains.set(train.id, train);
          this.broadcast({ event: "update", data: train });
        } else {
          this.remove(vehicle.id);
        }
        break;
      }
      case "remove":
        this.remove((data as { id: string }).id);
        break;
    }
  }

  private remove(id: string): void {
    if (this.trains.delete(id)) this.broadcast({ event: "remove", data: { id } });
  }

  private setLive(live: boolean): void {
    if (live === this.live) return;
    this.live = live;
    if (live) console.log(`Connected to the MBTA, tracking ${this.trains.size} trains`);
    this.broadcast({ event: "status", data: { live } });
  }

  private broadcast(message: RelayMessage): void {
    for (const listener of this.listeners) listener(message);
  }
}
