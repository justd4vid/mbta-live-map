import type { Network, Station, Train } from "@mbta/server/types";
import type { FeatureCollection } from "geojson";
import * as maplibregl from "maplibre-gl";
import type { ExpressionSpecification, GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import { formatAge } from "./formatAge.ts";
import { LINES } from "./lines.ts";
import { TrainAnimator } from "./trainAnimator.ts";
import { drawTrainIcon, TRAIN_ICON_PIXEL_RATIO } from "./trainIcon.ts";
import type { Theme } from "./useTheme.ts";
import type { TrainMap } from "./useTrains.ts";

// MapLibre can't find its worker file once Vite has bundled it.
maplibregl.setWorkerUrl(workerUrl);

const BASEMAP: Record<Theme, string> = {
  light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
};
const BOSTON: [number, number] = [-71.083, 42.352];
const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

interface MapHandle {
  map: maplibregl.Map;
  animator: TrainAnimator;
}

interface Props {
  network: Network | null;
  trains: TrainMap;
  theme: Theme;
}

export function MapView({ network, trains, theme }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [handle, setHandle] = useState<MapHandle | null>(null);
  // The same handle, but only while a style is loaded and our layers exist.
  const [ready, setReady] = useState<MapHandle | null>(null);

  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      center: BOSTON,
      zoom: 11.5,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    const animator = new TrainAnimator((data) =>
      map.getSource<GeoJSONSource>("trains")?.setData(data),
    );
    addPopups(map, animator);
    setHandle({ map, animator });

    return () => {
      animator.stop();
      map.remove();
      setHandle(null);
    };
  }, []);

  useEffect(() => {
    if (!handle) return;
    const { map } = handle;
    // Changing the style discards our layers, so add them back each time. Setting
    // `ready` again then makes the effects below refill them with data.
    const onStyleLoad = () => {
      addLayers(map, theme);
      setReady(handle);
    };
    map.once("style.load", onStyleLoad);
    map.setStyle(BASEMAP[theme], { diff: false });
    return () => {
      map.off("style.load", onStyleLoad);
      setReady(null);
    };
  }, [handle, theme]);

  useEffect(() => {
    if (!ready || !network) return;
    ready.map.getSource<GeoJSONSource>("tracks")?.setData({
      type: "FeatureCollection",
      features: network.tracks.map(({ path, ...properties }) => ({
        type: "Feature",
        geometry: { type: "LineString", coordinates: path },
        properties,
      })),
    });
    ready.map.getSource<GeoJSONSource>("stations")?.setData({
      type: "FeatureCollection",
      features: network.stations.map(({ position, ...properties }) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: position },
        properties,
      })),
    });
  }, [ready, network]);

  useEffect(() => {
    ready?.animator.setTrains(trains);
  }, [ready, trains]);

  return <div ref={container} className="map" />;
}

function addLayers(map: maplibregl.Map, theme: Theme): void {
  const dark = theme === "dark";
  const lineColor = [
    "match",
    ["get", "line"],
    ...LINES.flatMap((line) => [line.id, line.color[theme]]),
    "#888",
  ] as unknown as ExpressionSpecification;

  for (const line of LINES) {
    map.addImage(`train-${line.id}`, drawTrainIcon(line.color[theme]), {
      pixelRatio: TRAIN_ICON_PIXEL_RATIO,
    });
  }
  for (const id of ["tracks", "stations", "trains"]) {
    map.addSource(id, { type: "geojson", data: EMPTY });
  }

  map.addLayer({
    id: "tracks",
    type: "line",
    source: "tracks",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": lineColor,
      "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 15, 6],
    },
  });
  map.addLayer({
    id: "stations",
    type: "circle",
    source: "stations",
    paint: {
      "circle-color": "#fff",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 2, 15, 7],
      "circle-stroke-color": "#333",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 15, 2],
    },
  });
  map.addLayer({
    id: "trains",
    type: "symbol",
    source: "trains",
    layout: {
      "icon-image": ["concat", "train-", ["get", "line"]],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.45, 14, 1],
      "icon-rotate": ["get", "bearing"],
      // Keeps arrows aligned with the track when the map itself is rotated.
      "icon-rotation-alignment": "map",
      // Never hide a train because it overlaps something.
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  });
  // Above the trains, so that names stay readable.
  map.addLayer({
    id: "station-names",
    type: "symbol",
    source: "stations",
    minzoom: 12.5,
    layout: {
      "text-field": ["get", "name"],
      // Must be a font stack that CARTO serves.
      "text-font": ["Montserrat Medium", "Open Sans Bold", "Noto Sans Regular"],
      "text-size": 12,
      "text-variable-anchor": ["left", "right", "top", "bottom"],
      "text-radial-offset": 0.9,
      "text-justify": "auto",
    },
    paint: {
      "text-color": dark ? "#eee" : "#222",
      "text-halo-color": dark ? "#111" : "#fff",
      "text-halo-width": 1.5,
      // Bright text on black stands out too much at full strength.
      "text-opacity": dark ? 0.7 : 0.85,
    },
  });
}

/** Shows details on hover, or on tap for touch screens. */
function addPopups(map: maplibregl.Map, animator: TrainAnimator): void {
  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14 });
  let shownTrainId: string | null = null;

  const hide = () => {
    shownTrainId = null;
    popup.remove();
  };
  const showTrain = (id: string) => {
    const train = animator.getTrain(id);
    if (!train) return hide();
    shownTrainId = id;
    popup.setLngLat(train.position).setDOMContent(popupContent(describeTrain(train))).addTo(map);
  };
  const showStation = (name: string, position: maplibregl.LngLat) => {
    shownTrainId = null;
    popup.setLngLat(position).setDOMContent(popupContent([name])).addTo(map);
  };

  const update = (event: maplibregl.MapMouseEvent) => {
    // Our layers are briefly missing while the theme changes.
    const layers = ["trains", "stations"].filter((id) => map.getLayer(id));
    // Topmost first, so a train wins over the station beneath it.
    const feature = layers.length
      ? map.queryRenderedFeatures(event.point, { layers })[0]
      : undefined;
    map.getCanvas().style.cursor = feature ? "pointer" : "";
    if (!feature) hide();
    else if (feature.layer.id === "trains") showTrain((feature.properties as Train).id);
    else showStation((feature.properties as Station).name, event.lngLat);
  };
  map.on("mousemove", update);
  map.on("click", update);
  map.on("mouseout", hide);

  // Keeps an open popup's age, status and position current.
  const refresh = setInterval(() => {
    if (shownTrainId) showTrain(shownTrainId);
  }, 1_000);
  map.on("remove", () => clearInterval(refresh));
}

function describeTrain(train: Train): string[] {
  return [
    `${train.routeName} to ${train.destination}`,
    ...(train.status ? [train.status] : []),
    `Updated ${formatAge(train.updatedAt)}`,
  ];
}

/** The first line is the title. */
function popupContent(lines: string[]): HTMLElement {
  const root = document.createElement("div");
  for (const [i, text] of lines.entries()) {
    const row = document.createElement("div");
    row.textContent = text;
    if (i === 0) row.className = "popup-title";
    root.append(row);
  }
  return root;
}
