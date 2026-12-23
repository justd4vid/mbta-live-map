import type { LineId } from "./types.ts";

/** MBTA route ids to show. The Green Line is four separate routes in the API. */
export const LINE_BY_ROUTE: Record<string, LineId> = {
  Red: "red",
  Orange: "orange",
  Blue: "blue",
  "Green-B": "green",
  "Green-C": "green",
  "Green-D": "green",
  "Green-E": "green",
};

export const ROUTE_IDS = Object.keys(LINE_BY_ROUTE);
