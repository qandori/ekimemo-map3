"use client";

import { Delaunay } from "d3-delaunay";
import type * as Leaflet from "leaflet";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type StationTuple = [
  code: string,
  id: number,
  name: string,
  kana: string,
  lat: number,
  lng: number,
  prefecture: number,
  closed: number,
];

type StationData = {
  version: number;
  source: string;
  license: string;
  stations: StationTuple[];
};

type RouteTuple = [
  code: number,
  name: string,
  color: string,
  closed: number,
  west: number,
  south: number,
  east: number,
  north: number,
  paths: Array<Array<[lng: number, lat: number]>>,
];

type RouteData = {
  version: number;
  source: string;
  license: string;
  coordinateScale: number;
  routes: RouteTuple[];
};

type FilterMode = "all" | "active" | "closed";

type ExactRegionResult = {
  key: string;
  cells: Array<Array<[number, number]>>;
  boundarySegments: Array<[[number, number], [number, number]]>;
};

type RadarQueryResult = {
  point: [lat: number, lng: number];
  stations: Array<{
    station: StationTuple;
    distanceMeters: number;
  }>;
  candidateCount: number;
};

const PREFECTURES = [
  "北海道",
  "青森県",
  "岩手県",
  "宮城県",
  "秋田県",
  "山形県",
  "福島県",
  "茨城県",
  "栃木県",
  "群馬県",
  "埼玉県",
  "千葉県",
  "東京都",
  "神奈川県",
  "新潟県",
  "富山県",
  "石川県",
  "福井県",
  "山梨県",
  "長野県",
  "岐阜県",
  "静岡県",
  "愛知県",
  "三重県",
  "滋賀県",
  "京都府",
  "大阪府",
  "兵庫県",
  "奈良県",
  "和歌山県",
  "鳥取県",
  "島根県",
  "岡山県",
  "広島県",
  "山口県",
  "徳島県",
  "香川県",
  "愛媛県",
  "高知県",
  "福岡県",
  "佐賀県",
  "長崎県",
  "熊本県",
  "大分県",
  "宮崎県",
  "鹿児島県",
  "沖縄県",
];

const stationName = (station: StationTuple) => station[2];
const stationKana = (station: StationTuple) => station[3];
const stationLat = (station: StationTuple) => station[4];
const stationLng = (station: StationTuple) => station[5];
const stationPrefecture = (station: StationTuple) => station[6];
const stationClosed = (station: StationTuple) => station[7] === 1;
const routeClosed = (route: RouteTuple) => route[3] === 1;

function publicAsset(path: string) {
  const base = import.meta.env.BASE_URL || "/";
  return `${base}${path.replace(/^\/+/, "")}`;
}

function rankingPoint(lat: number, lng: number): [number, number] {
  // 駅メモマップ2と同じく、緯度差と経度差を同じ重みで順位付けする。
  return [lat, lng];
}

function distanceMeters(
  from: [number, number],
  to: [number, number],
) {
  const radians = Math.PI / 180;
  const deltaLat = (to[0] - from[0]) * radians;
  const deltaLng = (to[1] - from[1]) * radians;
  const fromLat = from[0] * radians;
  const toLat = to[0] * radians;
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(fromLat) * Math.cos(toLat) * Math.sin(deltaLng / 2) ** 2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function formatDistance(meters: number) {
  if (meters < 1000) return `約 ${Math.round(meters)} m`;
  return `約 ${(meters / 1000).toFixed(meters < 10000 ? 2 : 1)} km`;
}

function readableRouteColor(color: string) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return "#607d8b";
  const value = Number.parseInt(match[1], 16);
  let red = (value >> 16) & 255;
  let green = (value >> 8) & 255;
  let blue = value & 255;
  const luminance = red * 0.299 + green * 0.587 + blue * 0.114;
  if (luminance > 178) {
    const factor = 178 / luminance;
    red = Math.round(red * factor);
    green = Math.round(green * factor);
    blue = Math.round(blue * factor);
  }
  return `rgb(${red} ${green} ${blue})`;
}

function resizeCanvas(
  canvas: HTMLCanvasElement,
  map: Leaflet.Map,
  leaflet: typeof Leaflet,
) {
  const size = map.getSize();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const topLeft = map.containerPointToLayerPoint([0, 0]);
  leaflet.DomUtil.setPosition(canvas, topLeft);
  canvas.style.width = `${size.x}px`;
  canvas.style.height = `${size.y}px`;
  canvas.width = Math.round(size.x * ratio);
  canvas.height = Math.round(size.y * ratio);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, size.x, size.y);
  return { context, width: size.x, height: size.y };
}

function projectedContainerPoint(
  map: Leaflet.Map,
  lat: number,
  lng: number,
) {
  const layerPoint = map
    .project([lat, lng], map.getZoom())
    .subtract(map.getPixelOrigin());
  return map.layerPointToContainerPoint(layerPoint);
}

type StationMapProps = {
  cartoBasemapKey?: string;
};

export function StationMap({ cartoBasemapKey }: StationMapProps) {
  const mapNodeRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const boundaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rankCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const redrawRef = useRef<() => void>(() => undefined);
  const stationClickRef = useRef<(event: Leaflet.LeafletMouseEvent) => void>(
    () => undefined,
  );
  const regionWorkerRef = useRef<Worker | null>(null);
  const regionRequestRef = useRef(0);
  const regionPendingKeyRef = useRef("");
  const regionResultRef = useRef<ExactRegionResult | null>(null);
  const radarCenterMarkerRef = useRef<Leaflet.Marker | null>(null);
  const radarStationsLayerRef = useRef<Leaflet.LayerGroup | null>(null);

  const [data, setData] = useState<StationData | null>(null);
  const [routeData, setRouteData] = useState<RouteData | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<StationTuple | null>(null);
  const [queryPoint, setQueryPoint] = useState<[number, number] | null>(null);
  const [rank, setRank] = useState(5);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [prefecture, setPrefecture] = useState(0);
  const [showVoronoi, setShowVoronoi] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [showRankRegion, setShowRankRegion] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [regionError, setRegionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(publicAsset("data/stations.json"))
      .then((response) => {
        if (!response.ok) throw new Error("station data unavailable");
        return response.json() as Promise<StationData>;
      })
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setError("駅データを読み込めませんでした。再読み込みしてください。");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch(publicAsset("data/routes.json"))
      .then((response) => {
        if (!response.ok) throw new Error("route data unavailable");
        return response.json() as Promise<RouteData>;
      })
      .then((result) => {
        if (active) setRouteData(result);
      })
      .catch(() => {
        // The station map remains usable if the optional route layer fails.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const worker = new Worker(publicAsset("order-region-worker.js"));
    regionWorkerRef.current = worker;

    worker.onmessage = (event: MessageEvent<ExactRegionResult & {
      id: number;
      error?: string;
    }>) => {
      if (event.data.id !== regionRequestRef.current) return;
      regionPendingKeyRef.current = "";
      setRendering(false);

      if (event.data.error) {
        regionResultRef.current = null;
        setRegionError(event.data.error);
        redrawRef.current();
        return;
      }

      regionResultRef.current = {
        key: event.data.key,
        cells: event.data.cells,
        boundarySegments: event.data.boundarySegments,
      };
      setRegionError(null);
      redrawRef.current();
    };

    worker.onerror = () => {
      regionPendingKeyRef.current = "";
      regionResultRef.current = null;
      setRendering(false);
      setRegionError("順位領域を計算できませんでした。");
    };

    return () => {
      worker.terminate();
      regionWorkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let map: Leaflet.Map | null = null;

    void import("leaflet").then((leaflet) => {
      if (disposed || !mapNodeRef.current) return;
      leafletRef.current = leaflet;
      map = leaflet
        .map(mapNodeRef.current, {
          zoomControl: false,
          minZoom: 5,
          maxZoom: 18,
          preferCanvas: true,
          attributionControl: true,
        })
        .setView([36.45, 137.1], 5);

      if (cartoBasemapKey) {
        leaflet
          .tileLayer(
            `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoBasemapKey)}`,
            {
              subdomains: "abcd",
              maxZoom: 20,
              attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
            },
          )
          .addTo(map);
      } else {
        leaflet
          .tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", {
            maxNativeZoom: 18,
            maxZoom: 18,
            attribution:
              '<a href="https://maps.gsi.go.jp/development/ichiran.html">地理院タイル</a> / Shoreline: U.S. NIMA VMAP0',
          })
          .addTo(map);
      }
      leaflet.control.zoom({ position: "bottomright" }).addTo(map);

      const pane = map.getPanes().overlayPane;
      const rankCanvas = leaflet.DomUtil.create(
        "canvas",
        "station-rank-canvas",
        pane,
      );
      const boundaryCanvas = leaflet.DomUtil.create(
        "canvas",
        "station-boundary-canvas",
        pane,
      );
      rankCanvasRef.current = rankCanvas;
      boundaryCanvasRef.current = boundaryCanvas;

      const redraw = () => redrawRef.current();
      const showStationName = (event: Leaflet.LeafletMouseEvent) =>
        stationClickRef.current(event);
      map.on("moveend zoomend resize", redraw);
      map.on("click", showStationName);
      mapRef.current = map;
      setMapReady(true);
      window.setTimeout(redraw, 0);
    });

    return () => {
      disposed = true;
      map?.remove();
      mapRef.current = null;
      boundaryCanvasRef.current = null;
      rankCanvasRef.current = null;
      radarCenterMarkerRef.current = null;
      radarStationsLayerRef.current = null;
    };
  }, [cartoBasemapKey]);

  const visibleStations = useMemo(() => {
    if (!data) return [];
    return data.stations.filter((station) => {
      if (prefecture && stationPrefecture(station) !== prefecture) return false;
      if (filter === "active") return !stationClosed(station);
      if (filter === "closed") return stationClosed(station);
      return true;
    });
  }, [data, filter, prefecture]);

  const prefectureCounts = useMemo(() => {
    const counts = Array.from({ length: 48 }, () => 0);
    for (const station of data?.stations ?? []) {
      counts[stationPrefecture(station)] += 1;
    }
    return counts;
  }, [data]);

  const suggestions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ja");
    if (!needle || !data) return [];
    return data.stations
      .filter((station) => {
        if (prefecture && stationPrefecture(station) !== prefecture) return false;
        return (
          stationName(station).toLocaleLowerCase("ja").includes(needle) ||
          stationKana(station).toLocaleLowerCase("ja").includes(needle)
        );
      })
      .sort((left, right) => {
        const leftStarts = stationName(left).startsWith(query) ? 0 : 1;
        const rightStarts = stationName(right).startsWith(query) ? 0 : 1;
        return leftStarts - rightStarts || stationName(left).localeCompare(stationName(right), "ja");
      })
      .slice(0, 9);
  }, [data, prefecture, query]);

  const radarQueryResult = useMemo<RadarQueryResult | null>(() => {
    if (!queryPoint) return null;
    const origin = rankingPoint(queryPoint[0], queryPoint[1]);
    const ranked = visibleStations
      .map((station) => {
        const projected = rankingPoint(stationLat(station), stationLng(station));
        return {
          station,
          distanceSquared:
            (projected[0] - origin[0]) ** 2 +
            (projected[1] - origin[1]) ** 2,
        };
      })
      .sort(
        (left, right) =>
          left.distanceSquared - right.distanceSquared ||
          left.station[1] - right.station[1],
      );
    return {
      point: queryPoint,
      stations: ranked.slice(0, rank).map(({ station }) => ({
        station,
        distanceMeters: distanceMeters(queryPoint, [
          stationLat(station),
          stationLng(station),
        ]),
      })),
      candidateCount: ranked.length,
    };
  }, [queryPoint, rank, visibleStations]);

  const redraw = useCallback(() => {
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    const boundaryCanvas = boundaryCanvasRef.current;
    const rankCanvas = rankCanvasRef.current;
    if (!map || !leaflet || !boundaryCanvas || !rankCanvas || !data) return;

    const boundaryLayer = resizeCanvas(boundaryCanvas, map, leaflet);
    const rankLayer = resizeCanvas(rankCanvas, map, leaflet);
    if (!boundaryLayer || !rankLayer) return;

    const { context } = boundaryLayer;
    const paddedBounds = map.getBounds().pad(0.32);
    const inView = visibleStations.filter((station) =>
      paddedBounds.contains([stationLat(station), stationLng(station)]),
    );
    const stationPoints = inView.map((station) => {
      const point = projectedContainerPoint(
        map,
        stationLat(station),
        stationLng(station),
      );
      return [point.x, point.y] as [number, number];
    });

    if (showRoutes && routeData) {
      const routeBounds = map.getBounds().pad(0.12);
      const scale = routeData.coordinateScale;
      const zoom = map.getZoom();
      context.save();
      context.lineCap = "round";
      context.lineJoin = "round";
      context.globalAlpha = zoom >= 9 ? 0.58 : zoom >= 7 ? 0.46 : 0.34;
      context.lineWidth = zoom >= 11 ? 1.45 : zoom >= 8 ? 1.05 : 0.72;

      for (const route of routeData.routes) {
        if (filter === "active" && routeClosed(route)) continue;
        if (filter === "closed" && !routeClosed(route)) continue;
        const west = route[4] / scale;
        const south = route[5] / scale;
        const east = route[6] / scale;
        const north = route[7] / scale;
        if (
          east < routeBounds.getWest() ||
          west > routeBounds.getEast() ||
          north < routeBounds.getSouth() ||
          south > routeBounds.getNorth()
        ) {
          continue;
        }

        context.beginPath();
        for (const path of route[8]) {
          if (path.length < 2) continue;
          const first = map.latLngToContainerPoint([
            path[0][1] / scale,
            path[0][0] / scale,
          ]);
          context.moveTo(first.x, first.y);
          for (let index = 1; index < path.length; index += 1) {
            const point = map.latLngToContainerPoint([
              path[index][1] / scale,
              path[index][0] / scale,
            ]);
            context.lineTo(point.x, point.y);
          }
        }
        context.setLineDash(routeClosed(route) ? [4, 3] : []);
        context.strokeStyle = routeClosed(route)
          ? "#68777d"
          : readableRouteColor(route[2]);
        context.stroke();
      }
      context.restore();
    }

    if (showVoronoi && visibleStations.length > 1) {
      const voronoiPoints = visibleStations.map(
        (station) =>
          [stationLat(station), stationLng(station)] as [number, number],
      );
      const delaunay = Delaunay.from(voronoiPoints);
      const voronoiBounds = map.getBounds().pad(0.08);
      const voronoi = delaunay.voronoi([
        voronoiBounds.getSouth(),
        voronoiBounds.getWest(),
        voronoiBounds.getNorth(),
        voronoiBounds.getEast(),
      ]);
      context.beginPath();
      for (let index = 0; index < voronoiPoints.length; index += 1) {
        const polygon = voronoi.cellPolygon(index);
        if (!polygon || polygon.length < 3) continue;
        const first = projectedContainerPoint(
          map,
          polygon[0][0],
          polygon[0][1],
        );
        context.moveTo(first.x, first.y);
        for (let vertex = 1; vertex < polygon.length; vertex += 1) {
          const point = projectedContainerPoint(
            map,
            polygon[vertex][0],
            polygon[vertex][1],
          );
          context.lineTo(point.x, point.y);
        }
      }
      context.lineWidth = map.getZoom() >= 9 ? 1.15 : 0.72;
      context.strokeStyle = "rgba(18, 51, 67, 0.56)";
      context.stroke();
    }

    if (showStations) {
      for (let index = 0; index < stationPoints.length; index += 1) {
        const [x, y] = stationPoints[index];
        const closed = stationClosed(inView[index]);
        context.beginPath();
        context.arc(x, y, map.getZoom() >= 10 ? 3.1 : 2.05, 0, Math.PI * 2);
        context.fillStyle = closed ? "#172f3a" : "#e94c6f";
        context.fill();
        if (closed && map.getZoom() >= 9) {
          context.strokeStyle = "#ffffff";
          context.lineWidth = 0.8;
          context.stroke();
        }
      }
    }

    if (selected) {
      const point = projectedContainerPoint(
        map,
        stationLat(selected),
        stationLng(selected),
      );
      context.beginPath();
      context.arc(point.x, point.y, 8, 0, Math.PI * 2);
      context.fillStyle = "#ffcb45";
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = "#0f303a";
      context.stroke();
    }

    const rankContext = rankLayer.context;
    if (!selected || !showRankRegion) return;

    const selectedLat = stationLat(selected);
    const selectedLng = stationLng(selected);
    const calculationBounds = map.getBounds().pad(0.08);
    const viewportClip: [number, number, number, number] = [
      calculationBounds.getSouth() - selectedLat,
      calculationBounds.getWest() - selectedLng,
      calculationBounds.getNorth() - selectedLat,
      calculationBounds.getEast() - selectedLng,
    ];
    const traversalClip: [number, number, number, number] = [
      Math.min(viewportClip[0], 0),
      Math.min(viewportClip[1], 0),
      Math.max(viewportClip[2], 0),
      Math.max(viewportClip[3], 0),
    ];
    const key = [
      data.version,
      filter,
      prefecture,
      selected[1],
      rank,
      ...viewportClip.map((coordinate) => coordinate.toFixed(8)),
    ].join(":");
    const exactRegion = regionResultRef.current;

    if (exactRegion?.key === key) {
      rankContext.beginPath();
      for (const polygon of exactRegion.cells) {
        if (polygon.length < 3) continue;
        const first = projectedContainerPoint(
          map,
          selectedLat + polygon[0][0],
          selectedLng + polygon[0][1],
        );
        rankContext.moveTo(first.x, first.y);
        for (let vertex = 1; vertex < polygon.length; vertex += 1) {
          const point = projectedContainerPoint(
            map,
            selectedLat + polygon[vertex][0],
            selectedLng + polygon[vertex][1],
          );
          rankContext.lineTo(point.x, point.y);
        }
        rankContext.closePath();
      }
      rankContext.fillStyle = "rgba(20, 170, 148, 0.28)";
      rankContext.fill("nonzero");

      rankContext.beginPath();
      for (const [start, end] of exactRegion.boundarySegments) {
        const startPoint = projectedContainerPoint(
          map,
          selectedLat + start[0],
          selectedLng + start[1],
        );
        const endPoint = projectedContainerPoint(
          map,
          selectedLat + end[0],
          selectedLng + end[1],
        );
        rankContext.moveTo(startPoint.x, startPoint.y);
        rankContext.lineTo(endPoint.x, endPoint.y);
      }
      rankContext.strokeStyle = "rgba(0, 124, 111, 0.96)";
      rankContext.lineWidth = 1.8;
      rankContext.stroke();
      return;
    }

    if (regionPendingKeyRef.current === key || !regionWorkerRef.current) return;

    const traversalCorners: Array<[number, number]> = [
      [traversalClip[0], traversalClip[1]],
      [traversalClip[2], traversalClip[1]],
      [traversalClip[2], traversalClip[3]],
      [traversalClip[0], traversalClip[3]],
    ];
    const lines: Array<[number, number, number]> = [];

    for (const station of visibleStations) {
      if (station[1] === selected[1]) continue;
      const vectorX = stationLat(station) - selectedLat;
      const vectorY = stationLng(station) - selectedLng;
      const lengthSquared = vectorX * vectorX + vectorY * vectorY;
      if (lengthSquared < 1e-12) continue;
      const constant = lengthSquared / 2;
      const maximumDotProduct = Math.max(
        ...traversalCorners.map(([x, y]) => vectorX * x + vectorY * y),
      );
      if (maximumDotProduct >= constant - 1e-8) {
        lines.push([vectorX, vectorY, constant]);
      }
    }

    const requestId = regionRequestRef.current + 1;
    regionRequestRef.current = requestId;
    regionPendingKeyRef.current = key;
    regionResultRef.current = null;
    setRegionError(null);
    setRendering(true);
    regionWorkerRef.current.postMessage({
      id: requestId,
      key,
      rank,
      clip: traversalClip,
      outputClip: viewportClip,
      lines,
    });
  }, [data, filter, prefecture, rank, routeData, selected, showRankRegion, showRoutes, showStations, showVoronoi, visibleStations]);

  useEffect(() => {
    redrawRef.current = redraw;
    redraw();
  }, [redraw]);

  useEffect(() => {
    mapRef.current?.closePopup();
    stationClickRef.current = (event) => {
      const map = mapRef.current;
      const leaflet = leafletRef.current;
      if (!map || !leaflet) return;

      const hitRadius = map.getZoom() >= 10 ? 12 : 6;
      let nearest: StationTuple | null = null;
      let nearestDistance = hitRadius;
      const clickPoint = event.containerPoint;

      if (showStations) {
        for (const station of visibleStations) {
          const stationPoint = map.latLngToContainerPoint([
            stationLat(station),
            stationLng(station),
          ]);
          const distance = stationPoint.distanceTo(clickPoint);
          if (distance <= nearestDistance) {
            nearest = station;
            nearestDistance = distance;
          }
        }
      }

      if (!nearest) {
        map.closePopup();
        setSelected(null);
        setQuery("");
        setQueryPoint([event.latlng.lat, event.latlng.lng]);
        return;
      }

      setQueryPoint(null);
      setSelected(nearest);
      setQuery(stationName(nearest));

      const content = document.createElement("div");
      content.className = "station-popup-content";
      const name = document.createElement("strong");
      name.textContent = `${stationName(nearest)}駅`;
      const detail = document.createElement("small");
      detail.textContent = `${PREFECTURES[stationPrefecture(nearest) - 1]}${
        stationClosed(nearest) ? "・廃駅" : ""
      }`;
      content.append(name, detail);

      leaflet
        .popup({
          className: "station-name-popup",
          closeButton: false,
          autoPan: false,
          offset: [0, -7],
        })
        .setLatLng([stationLat(nearest), stationLng(nearest)])
        .setContent(content)
        .openOn(map);
    };
  }, [showStations, visibleStations]);

  useEffect(() => {
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    if (!map || !leaflet) return;

    radarCenterMarkerRef.current?.remove();
    radarStationsLayerRef.current?.remove();
    radarCenterMarkerRef.current = null;
    radarStationsLayerRef.current = null;
    if (!radarQueryResult) return;

    const centerIcon = leaflet.divIcon({
      className: "radar-center-icon",
      html: '<span aria-hidden="true"><b></b></span>',
      iconSize: [28, 34],
      iconAnchor: [14, 34],
    });
    const centerMarker = leaflet.marker(radarQueryResult.point, {
      draggable: true,
      icon: centerIcon,
      keyboard: true,
      title: "ドラッグして検索地点を移動",
      zIndexOffset: 1200,
    });
    centerMarker.on("dragend", (event) => {
      const position = (event.target as Leaflet.Marker).getLatLng();
      setQueryPoint([position.lat, position.lng]);
    });
    centerMarker.addTo(map);
    radarCenterMarkerRef.current = centerMarker;

    const stationMarkers = radarQueryResult.stations.map(
      ({ station, distanceMeters: stationDistance }, index) => {
        const numberIcon = leaflet.divIcon({
          className: "radar-station-icon",
          html: `<span>${index + 1}</span>`,
          iconSize: [24, 30],
          iconAnchor: [12, 30],
          popupAnchor: [0, -28],
        });
        const content = document.createElement("div");
        content.className = "station-popup-content radar-station-content";
        const heading = document.createElement("small");
        heading.textContent = `${index + 1}番目に近い駅`;
        const name = document.createElement("strong");
        name.textContent = `${stationName(station)}駅`;
        const detail = document.createElement("span");
        detail.textContent = `${formatDistance(stationDistance)}・${
          PREFECTURES[stationPrefecture(station) - 1]
        }${stationClosed(station) ? "・廃駅" : ""}`;
        content.append(heading, name, detail);

        return leaflet
          .marker([stationLat(station), stationLng(station)], {
            icon: numberIcon,
            keyboard: true,
            title: `${index + 1}位 ${stationName(station)}駅`,
            zIndexOffset: 1000 - index,
          })
          .bindPopup(content, {
            className: "station-name-popup radar-station-popup",
            closeButton: false,
            autoPan: false,
          });
      },
    );
    const stationLayer = leaflet.layerGroup(stationMarkers).addTo(map);
    radarStationsLayerRef.current = stationLayer;

    return () => {
      centerMarker.remove();
      stationLayer.remove();
      if (radarCenterMarkerRef.current === centerMarker) {
        radarCenterMarkerRef.current = null;
      }
      if (radarStationsLayerRef.current === stationLayer) {
        radarStationsLayerRef.current = null;
      }
    };
  }, [mapReady, radarQueryResult]);

  const selectStation = (station: StationTuple) => {
    setQueryPoint(null);
    setSelected(station);
    setQuery(stationName(station));
    mapRef.current?.flyTo([stationLat(station), stationLng(station)], 12, {
      duration: 0.8,
    });
  };

  const selectPrefecture = (value: number) => {
    setPrefecture(value);
    setSelected(null);
    setQuery("");
    setQueryPoint(null);
    if (!data || !mapRef.current) return;
    if (!value) {
      mapRef.current.setView([36.45, 137.1], 5);
      return;
    }
    const stations = data.stations.filter(
      (station) => stationPrefecture(station) === value,
    );
    if (stations.length) {
      mapRef.current.fitBounds(
        stations.map(
          (station) => [stationLat(station), stationLng(station)] as [number, number],
        ),
        { padding: [28, 28] },
      );
    }
  };

  const resetMap = () => {
    setFilter("all");
    setPrefecture(0);
    setSelected(null);
    setQuery("");
    setQueryPoint(null);
    mapRef.current?.setView([36.45, 137.1], 5);
  };

  return (
    <main className="app-shell">
      <header className="map-toolbar">
        <button className="top-link" type="button" onClick={resetMap}>
          TOP
        </button>

        <label className="toolbar-field select-field">
          <span>廃駅</span>
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as FilterMode)}
          >
            <option value="all">含む</option>
            <option value="closed">のみ</option>
            <option value="active">除く</option>
          </select>
        </label>

        <label className="toolbar-field prefecture-field">
          <span>都道府県</span>
          <select
            value={prefecture}
            onChange={(event) => selectPrefecture(Number(event.target.value))}
            disabled={!data}
          >
            <option value={0}>すべて</option>
            {PREFECTURES.map((name, index) => (
              <option value={index + 1} key={name}>
                {name}（{prefectureCounts[index + 1]}駅）
              </option>
            ))}
          </select>
        </label>

        <div className="toolbar-field station-field">
          <label htmlFor="station-search">駅名</label>
          <input
            id="station-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={data ? "駅名を入力" : "読込中…"}
            autoComplete="off"
            disabled={!data}
          />
          {suggestions.length > 0 && query !== selected?.[2] && (
            <ul className="suggestions" role="listbox" aria-label="駅の候補">
              {suggestions.map((station) => (
                <li key={station[1]}>
                  <button type="button" onClick={() => selectStation(station)}>
                    <span>{stationName(station)}</span>
                    <small>
                      {PREFECTURES[stationPrefecture(station) - 1]}
                      {stationClosed(station) ? "・廃駅" : ""}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <label className="toolbar-field rank-field">
          <span>順位</span>
          <select
            value={rank}
            onChange={(event) => {
              setRank(Number(event.currentTarget.value));
              event.currentTarget.blur();

              const restoreViewport = () => {
                window.scrollTo(0, 0);
                document.documentElement.scrollTop = 0;
                document.body.scrollTop = 0;
                mapRef.current?.invalidateSize({ pan: false });
              };
              window.requestAnimationFrame(restoreViewport);
              window.setTimeout(restoreViewport, 240);
            }}
            aria-label="近さの順位"
          >
            {Array.from({ length: 21 }, (_, index) => index + 1).map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
      </header>

      <section className="map-stage" aria-label="日本全国の駅地図">
        <div ref={mapNodeRef} className="map" />
        {!mapReady && <div className="map-loading">地図を準備しています…</div>}
        {error && <div className="map-error">{error}</div>}

        <div className={`floating-actions ${menuOpen ? "open" : ""}`}>
          <div className="action-items" aria-hidden={!menuOpen}>
            <button
              type="button"
              className={showRoutes ? "active routes" : "routes"}
              aria-label="路線図"
              aria-pressed={showRoutes}
              onClick={() => setShowRoutes((value) => !value)}
            >
              ━
            </button>
            <button
              type="button"
              className={showVoronoi ? "active boundary" : "boundary"}
              aria-label="ボロノイ境界"
              aria-pressed={showVoronoi}
              onClick={() => setShowVoronoi((value) => !value)}
            >
              ⌗
            </button>
            <button
              type="button"
              className={showStations ? "active stations" : "stations"}
              aria-label="駅マーカー"
              aria-pressed={showStations}
              onClick={() => setShowStations((value) => !value)}
            >
              ●
            </button>
            <button
              type="button"
              className={showRankRegion ? "active region" : "region"}
              aria-label="順位領域"
              aria-pressed={showRankRegion}
              onClick={() => setShowRankRegion((value) => !value)}
            >
              ◉
            </button>
          </div>
          <button
            type="button"
            className="menu-trigger"
            aria-label="表示メニュー"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
          >
            {menuOpen ? "×" : "☰"}
          </button>
        </div>

        {selected && (
          <div className="map-caption">
            <strong>{stationName(selected)}駅</strong>
            <span>が近い順で {rank}位以内になる領域</span>
            {rendering && <em>凸セル計算中</em>}
            {regionError && <em className="region-error">{regionError}</em>}
            <button
              type="button"
              aria-label="駅の選択を解除"
              onClick={() => {
                setSelected(null);
                setQuery("");
              }}
            >
              ×
            </button>
          </div>
        )}

        {radarQueryResult && (
          <div className="map-caption radar-caption">
            <strong>1〜{radarQueryResult.stations.length}位</strong>
            <span>の駅を表示中・青いピンをドラッグして移動</span>
            {radarQueryResult.candidateCount < rank && (
              <em className="region-error">
                対象は{radarQueryResult.candidateCount}駅です
              </em>
            )}
            <button
              type="button"
              aria-label="近い駅の表示を解除"
              onClick={() => setQueryPoint(null)}
            >
              ×
            </button>
          </div>
        )}

        <div className="data-credit">
          <span>非公式ファンツール</span>
          <a
            href="https://github.com/Seo-4d696b75/station_database"
            target="_blank"
            rel="noreferrer"
          >
            駅・路線データ: station_database (CC BY-SA 4.0)
          </a>
        </div>
      </section>
    </main>
  );
}
