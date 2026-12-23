import polyline from "@mapbox/polyline";
import { EventSourceParserStream } from "eventsource-parser/stream";
import { trackBearingAt } from "./geo.ts";
import { LINE_BY_ROUTE, ROUTE_IDS } from "./lines.ts";
import type { RequestLog } from "./requestLog.ts";
import type { LngLat, Network, Station, Track, Train } from "./types.ts";

const API = "https://api-v3.mbta.com";

/** Beyond this distance from the track, trust the MBTA's own bearing instead. */
const MAX_SNAP_METERS = 250;

/** The MBTA API returns JSON:API documents; these are the parts we read. */
interface Resource<Attributes> {
  id: string;
  type: string;
  attributes: Attributes;
  relationships?: Record<string, { data?: Ref | Ref[] | null }>;
}
interface Ref {
  id: string;
  type: string;
}
interface Doc<Attributes> {
  data: Resource<Attributes>[];
  included?: Resource<Record<string, unknown>>[];
}

export interface VehicleAttributes {
  bearing: number | null;
  current_status: "INCOMING_AT" | "STOPPED_AT" | "IN_TRANSIT_TO" | null;
  direction_id: number | null;
  latitude: number | null;
  longitude: number | null;
  updated_at: string;
}
export type Vehicle = Resource<VehicleAttributes>;

function relatedId(resource: Resource<unknown>, name: string): string | undefined {
  const data = resource.relationships?.[name]?.data;
  return Array.isArray(data) ? undefined : data?.id;
}

export class MbtaClient {
  constructor(
    private readonly apiKey: string,
    private readonly requests: RequestLog,
  ) {}

  /** Every request to the MBTA goes through here, so that all of them are logged. */
  private request(
    path: string,
    params: Record<string, string>,
    signal: AbortSignal,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const url = new URL(path, API);
    url.search = new URLSearchParams(params).toString();
    return this.requests.fetch(url, {
      headers: { "x-api-key": this.apiKey, ...headers },
      signal,
    });
  }

  private async get<A>(path: string, params: Record<string, string>): Promise<Doc<A>> {
    const response = await this.request(path, params, AbortSignal.timeout(20_000));
    if (!response.ok) throw new Error(`MBTA ${path} returned ${response.status}`);
    return (await response.json()) as Doc<A>;
  }

  /** Loads everything that doesn't change while trains run. */
  async loadNetwork(): Promise<NetworkIndex> {
    const [routes, patterns, ...stopsByRoute] = await Promise.all([
      this.get<{ long_name: string; direction_destinations: string[] }>("/routes", {
        "filter[id]": ROUTE_IDS.join(","),
      }),
      // Canonical patterns are the standard end-to-end services. /shapes also
      // returns detours and shuttle buses, which we don't want on the map.
      this.get<{ direction_id: number }>("/route_patterns", {
        "filter[route]": ROUTE_IDS.join(","),
        "filter[canonical]": "true",
        include: "representative_trip.shape",
      }),
      // One request per route, as stops don't say which routes serve them.
      ...ROUTE_IDS.map((id) =>
        this.get<{ name: string; latitude: number; longitude: number }>("/stops", {
          "filter[route]": id,
          include: "child_stops",
        }),
      ),
    ]);

    const included = new Map(patterns.included?.map((r) => [`${r.type}/${r.id}`, r]));
    const tracks: Track[] = [];
    for (const pattern of patterns.data) {
      const routeId = relatedId(pattern, "route");
      const line = routeId && LINE_BY_ROUTE[routeId];
      const trip = included.get(`trip/${relatedId(pattern, "representative_trip")}`);
      const shape = trip && included.get(`shape/${relatedId(trip, "shape")}`);
      if (!line || !shape) continue;
      tracks.push({
        id: shape.id,
        line,
        routeId,
        directionId: pattern.attributes.direction_id,
        path: polyline
          .decode(shape.attributes.polyline as string)
          .map(([lat, lng]): LngLat => [lng, lat]),
      });
    }

    const stations = new Map<string, Station>();
    const stopNames = new Map<string, string>();
    stopsByRoute.forEach((stops, i) => {
      const line = LINE_BY_ROUTE[ROUTE_IDS[i]!]!;
      for (const stop of stops.data) {
        const { name, latitude, longitude } = stop.attributes;
        const station = stations.get(stop.id) ?? {
          id: stop.id,
          name,
          position: [longitude, latitude],
          lines: [],
        };
        if (!station.lines.includes(line)) station.lines.push(line);
        stations.set(stop.id, station);

        // Vehicles report platforms, so map each platform to its station name.
        stopNames.set(stop.id, name);
        const children = stop.relationships?.child_stops?.data;
        if (Array.isArray(children)) {
          for (const child of children) stopNames.set(child.id, name);
        }
      }
    });

    return new NetworkIndex(
      { tracks, stations: [...stations.values()] },
      new Map(routes.data.map((r) => [r.id, r.attributes])),
      stopNames,
    );
  }

  /** Opens the live vehicle stream. Yields until the connection ends or aborts. */
  async *streamVehicles(signal: AbortSignal, onActivity: () => void) {
    const response = await this.request(
      "/vehicles",
      { "filter[route]": ROUTE_IDS.join(",") },
      signal,
      { accept: "text/event-stream" },
    );
    if (!response.ok || !response.body) {
      throw new Error(`MBTA vehicle stream returned ${response.status}`);
    }
    const events = response.body
      .pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            onActivity(); // Counts keep-alive comments as well as events.
            controller.enqueue(chunk);
          },
        }),
      )
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream());
    for await (const { event, data } of events) {
      yield { event, data: JSON.parse(data) as unknown };
    }
  }
}

/** Static network data, plus the lookups needed to describe a live vehicle. */
export class NetworkIndex {
  constructor(
    readonly network: Network,
    private readonly routes: Map<
      string,
      { long_name: string; direction_destinations: string[] }
    >,
    private readonly stopNames: Map<string, string>,
  ) {}

  /** Returns null for vehicles that can't be placed on the map. */
  toTrain(vehicle: Vehicle): Train | null {
    const { latitude, longitude, direction_id, bearing, current_status, updated_at } =
      vehicle.attributes;
    const routeId = relatedId(vehicle, "route");
    const line = routeId && LINE_BY_ROUTE[routeId];
    if (!line || latitude === null || longitude === null) return null;

    const position: LngLat = [longitude, latitude];
    const route = this.routes.get(routeId);

    // The reported bearing is coarse, and at a terminal can still point the way
    // the train arrived. The track in the trip's direction gives where it goes next.
    const track = trackBearingAt(
      position,
      this.network.tracks
        .filter((t) => t.routeId === routeId && t.directionId === direction_id)
        .map((t) => t.path),
    );
    const onTrack = track !== null && track.distanceMeters <= MAX_SNAP_METERS;

    const stop = this.stopNames.get(relatedId(vehicle, "stop") ?? "");
    const verb =
      current_status === "STOPPED_AT"
        ? "Stopped at"
        : current_status === "INCOMING_AT"
          ? "Arriving at"
          : "Next stop:";

    return {
      id: vehicle.id,
      line,
      routeName: route?.long_name ?? routeId,
      destination: route?.direction_destinations[direction_id ?? -1] ?? "Unknown",
      position,
      bearing: onTrack ? track.bearing : (bearing ?? track?.bearing ?? 0),
      status: stop ? `${verb} ${stop}` : null,
      updatedAt: updated_at,
    };
  }
}
