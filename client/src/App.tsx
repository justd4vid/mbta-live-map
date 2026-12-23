import { Legend } from "./Legend.tsx";
import { MapView } from "./MapView.tsx";
import { useNetwork } from "./useNetwork.ts";
import { useTheme } from "./useTheme.ts";
import { useTrains } from "./useTrains.ts";

export function App() {
  const network = useNetwork();
  const { trains, live } = useTrains();
  const { theme, toggleTheme } = useTheme();

  return (
    <>
      <MapView network={network} trains={trains} theme={theme} />
      <Legend trains={trains} live={live} theme={theme} onToggleTheme={toggleTheme} />
    </>
  );
}
