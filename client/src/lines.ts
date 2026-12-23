import type { LineId } from "@mbta/server/types";
import type { Theme } from "./useTheme.ts";

interface Line {
  id: LineId;
  name: string;
  color: Record<Theme, string>;
}

/** Light mode uses the official MBTA colors. Dark mode brightens them to stand out. */
export const LINES: Line[] = [
  { id: "red", name: "Red Line", color: { light: "#DA291C", dark: "#F0483C" } },
  { id: "orange", name: "Orange Line", color: { light: "#ED8B00", dark: "#F59A1B" } },
  { id: "green", name: "Green Line", color: { light: "#00843D", dark: "#16A659" } },
  { id: "blue", name: "Blue Line", color: { light: "#003DA5", dark: "#4285F4" } },
];
