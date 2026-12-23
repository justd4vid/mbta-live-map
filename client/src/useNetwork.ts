import type { Network } from "@mbta/server/types";
import { useEffect, useState } from "react";

const RETRY_MS = 3_000;

/** Loads tracks and stations once, retrying until the server is up. */
export function useNetwork(): Network | null {
  const [network, setNetwork] = useState<Network | null>(null);

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const response = await fetch("/api/network");
        if (!response.ok) throw new Error(`/api/network returned ${response.status}`);
        const loaded = (await response.json()) as Network;
        if (!cancelled) setNetwork(loaded);
      } catch (error) {
        console.warn("Could not load the network, retrying:", error);
        if (!cancelled) retry = setTimeout(load, RETRY_MS);
      }
    };
    void load();
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, []);

  return network;
}
