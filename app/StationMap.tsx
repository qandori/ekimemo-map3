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

type FilterMode = "all" | "active" | "closed";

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

export function StationMap() {
  const mapNodeRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const boundaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rankCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const redrawRef = useRef<() => void>(() => undefined);

  const [data, setData] = useState<StationData | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<StationTuple | null>(null);
  const [rank, setRank] = useState(5);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [prefecture, setPrefecture] = useState(0);
  const [showVoronoi, setShowVoronoi] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [showRankRegion, setShowRankRegion] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/data/stations.json")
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
    let disposed = false;
    let map: Leaflet.Map | null = null;

    void import("leaflet").then((leaflet) => {
      if (disposed || !mapNodeRef.current) return;
      leafletRef.current = leaflet;
      map = leaflet
        .map(mapNodeRef.current, {
          zoomControl: false,
          minZoom: 4,
          maxZoom: 18,
          preferCanvas: true,
          attributionControl: true,
        })
        .setView([36.45, 137.1], 5);

      leaflet
        .tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
          subdomains: "abcd",
          maxZoom: 20,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        })
        .addTo(map);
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
      map.on("moveend zoomend resize", redraw);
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
    };
  }, []);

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

  const redraw = useCallback(() => {
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    const boundaryCanvas = boundaryCanvasRef.current;
    const rankCanvas = rankCanvasRef.current;
    if (!map || !leaflet || !boundaryCanvas || !rankCanvas || !data) return;

    const boundaryLayer = resizeCanvas(boundaryCanvas, map, leaflet);
    const rankLayer = resizeCanvas(rankCanvas, map, leaflet);
    if (!boundaryLayer || !rankLayer) return;

    const { context, width, height } = boundaryLayer;
    const paddedBounds = map.getBounds().pad(0.32);
    const inView = visibleStations.filter((station) =>
      paddedBounds.contains([stationLat(station), stationLng(station)]),
    );
    const points = inView.map((station) => {
      const point = map.latLngToContainerPoint([
        stationLat(station),
        stationLng(station),
      ]);
      return [point.x, point.y] as [number, number];
    });

    if (showVoronoi && points.length > 2) {
      const delaunay = Delaunay.from(points);
      const voronoi = delaunay.voronoi([0, 0, width, height]);
      context.beginPath();
      for (let index = 0; index < points.length; index += 1) {
        const polygon = voronoi.cellPolygon(index);
        if (!polygon || polygon.length < 3) continue;
        context.moveTo(polygon[0][0], polygon[0][1]);
        for (let vertex = 1; vertex < polygon.length; vertex += 1) {
          context.lineTo(polygon[vertex][0], polygon[vertex][1]);
        }
      }
      context.lineWidth = map.getZoom() >= 9 ? 1.15 : 0.72;
      context.strokeStyle = "rgba(18, 51, 67, 0.56)";
      context.stroke();
    }

    if (showStations) {
      for (let index = 0; index < points.length; index += 1) {
        const [x, y] = points[index];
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
      const point = map.latLngToContainerPoint([
        stationLat(selected),
        stationLng(selected),
      ]);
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

    setRendering(true);
    window.requestAnimationFrame(() => {
      const selectedPoint = map.latLngToContainerPoint([
        stationLat(selected),
        stationLng(selected),
      ]);
      const corners = [
        [0, 0],
        [width, 0],
        [width, height],
        [0, height],
      ];
      const maxDistanceSquared = Math.max(
        ...corners.map(([x, y]) =>
          Math.hypot(x - selectedPoint.x, y - selectedPoint.y),
        ),
      );
      const candidateLimitSquared = Math.pow(maxDistanceSquared * 2.02, 2);
      const competitors: Array<[number, number]> = [];

      for (const station of data.stations) {
        if (station[1] === selected[1]) continue;
        const point = map.latLngToContainerPoint([
          stationLat(station),
          stationLng(station),
        ]);
        const fromSelected =
          Math.pow(point.x - selectedPoint.x, 2) +
          Math.pow(point.y - selectedPoint.y, 2);
        if (fromSelected <= candidateLimitSquared) {
          competitors.push([point.x, point.y]);
        }
      }

      const step = width >= 900 ? 13 : 11;
      const columns = Math.ceil(width / step);
      const rows = Math.ceil(height / step);
      const mask = new Uint8Array(columns * rows);
      const lowResolution = document.createElement("canvas");
      lowResolution.width = columns;
      lowResolution.height = rows;
      const lowContext = lowResolution.getContext("2d");
      if (!lowContext) return;
      const pixels = lowContext.createImageData(columns, rows);

      for (let row = 0; row < rows; row += 1) {
        const y = row * step + step / 2;
        for (let column = 0; column < columns; column += 1) {
          const x = column * step + step / 2;
          const selectedDistance =
            Math.pow(x - selectedPoint.x, 2) + Math.pow(y - selectedPoint.y, 2);
          let closer = 0;
          for (const [competitorX, competitorY] of competitors) {
            const competitorDistance =
              Math.pow(x - competitorX, 2) + Math.pow(y - competitorY, 2);
            if (competitorDistance < selectedDistance) {
              closer += 1;
              if (closer >= rank) break;
            }
          }
          if (closer < rank) {
            const index = row * columns + column;
            mask[index] = 1;
            pixels.data[index * 4] = 20;
            pixels.data[index * 4 + 1] = 170;
            pixels.data[index * 4 + 2] = 148;
            pixels.data[index * 4 + 3] = 82;
          }
        }
      }

      lowContext.putImageData(pixels, 0, 0);
      rankContext.imageSmoothingEnabled = true;
      rankContext.drawImage(lowResolution, 0, 0, width, height);
      rankContext.beginPath();
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const index = row * columns + column;
          if (!mask[index]) continue;
          if (column + 1 < columns && !mask[index + 1]) {
            rankContext.moveTo((column + 1) * step, row * step);
            rankContext.lineTo((column + 1) * step, (row + 1) * step);
          }
          if (row + 1 < rows && !mask[index + columns]) {
            rankContext.moveTo(column * step, (row + 1) * step);
            rankContext.lineTo((column + 1) * step, (row + 1) * step);
          }
        }
      }
      rankContext.strokeStyle = "rgba(0, 124, 111, 0.94)";
      rankContext.lineWidth = 2;
      rankContext.stroke();
      setRendering(false);
    });
  }, [data, rank, selected, showRankRegion, showStations, showVoronoi, visibleStations]);

  useEffect(() => {
    redrawRef.current = redraw;
    redraw();
  }, [redraw]);

  const selectStation = (station: StationTuple) => {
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
            onChange={(event) => setRank(Number(event.target.value))}
            aria-label="近さの順位"
          >
            {Array.from({ length: 18 }, (_, index) => index + 1).map((value) => (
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
            {rendering && <em>計算中</em>}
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

        <a
          className="data-credit"
          href="https://github.com/Seo-4d696b75/station_database"
          target="_blank"
          rel="noreferrer"
        >
          station data: CC BY-SA 4.0
        </a>
      </section>
    </main>
  );
}
