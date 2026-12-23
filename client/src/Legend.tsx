import { LINES } from "./lines.ts";
import type { Theme } from "./useTheme.ts";
import type { TrainMap } from "./useTrains.ts";

interface Props {
  trains: TrainMap;
  live: boolean;
  theme: Theme;
  onToggleTheme: () => void;
}

export function Legend({ trains, live, theme, onToggleTheme }: Props) {
  const all = [...trains.values()];
  return (
    <aside className="legend">
      <h1>MBTA Live Map</h1>
      <ul>
        {LINES.map((line) => (
          <li key={line.id}>
            <span className="swatch" style={{ background: line.color[theme] }} />
            {line.name}
            <span className="count">{all.filter((t) => t.line === line.id).length}</span>
          </li>
        ))}
      </ul>
      <p className={live ? "status live" : "status"} role="status">
        {live ? "Live" : "Connecting…"}
      </p>
      <button type="button" onClick={onToggleTheme}>
        {theme === "light" ? "Dark mode" : "Light mode"}
      </button>
    </aside>
  );
}
