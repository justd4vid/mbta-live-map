// The contract between server and client. The client imports these as types only.

export type LineId = "red" | "orange" | "green" | "blue";

/** [longitude, latitude], the order GeoJSON and MapLibre use. */
export type LngLat = [number, number];

export interface Track {
  id: string;
  line: LineId;
  /** MBTA route id, e.g. "Red" or "Green-B". */
  routeId: string;
  directionId: number;
  path: LngLat[];
}

export interface Station {
  id: string;
  name: string;
  position: LngLat;
  lines: LineId[];
}

export interface Network {
  tracks: Track[];
  stations: Station[];
}

export interface Train {
  id: string;
  line: LineId;
  routeName: string;
  destination: string;
  position: LngLat;
  /** Direction of travel along the track, in degrees clockwise from north. */
  bearing: number;
  /** e.g. "Next stop: Kendall/MIT". Null when the MBTA reports no stop. */
  status: string | null;
  updatedAt: string;
}

/** Server-Sent Events sent on /api/stream, keyed by event name. */
export interface StreamEvents {
  /** Full replacement of all trains. */
  reset: Train[];
  update: Train;
  remove: { id: string };
  /** Whether our server is currently connected to the MBTA. */
  status: { live: boolean };
}
