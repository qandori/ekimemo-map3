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
  const [showVoronoi, setShowVoronoi] = useState(true);
  const [showStations, setShowStations] = useState(true);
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
        .tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", {
          maxZoom: 18,
          attribution: "地理院タイル",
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
    if (filter === "active") return data.stations.filter((station) => !stationClosed(station));
    if (filter === "closed") return data.stations.filter(stationClosed);
    return data.stations;
  }, [data, filter]);

  const suggestions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ja");
    if (!needle || !data) return [];
    return data.stations
      .filter((station) => {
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
  }, [data, query]);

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
    if (!selected) return;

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
  }, [data, rank, selected, showStations, showVoronoi, visibleStations]);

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

  const activeCount = data?.stations.filter((station) => !stationClosed(station)).length ?? 0;
  const closedCount = (data?.stations.length ?? 0) - activeCount;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
          </div>
          <div>
            <p className="eyebrow">STATION PROXIMITY EXPLORER</p>
            <h1>駅圏 MAP LAB</h1>
          </div>
        </div>
        <div className="data-status" aria-live="polite">
          <span className={data ? "status-dot loaded" : "status-dot"} />
          {data ? `${data.stations.length.toLocaleString("ja-JP")}駅を読込済み` : "駅データを読込中"}
        </div>
      </header>

      <div className="workspace">
        <aside className="control-panel">
          <details open>
            <summary>
              <span>駅と順位を選ぶ</span>
              <span className="summary-hint">操作パネル</span>
            </summary>
            <div className="panel-content">
              <section className="control-section search-section">
                <div className="section-heading">
                  <span className="step-number">01</span>
                  <div>
                    <h2>駅を選択</h2>
                    <p>駅名・ひらがなで検索</p>
                  </div>
                </div>
                <div className="search-wrap">
                  <label htmlFor="station-search" className="sr-only">
                    駅名を検索
                  </label>
                  <input
                    id="station-search"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="例：東京、とうきょう"
                    autoComplete="off"
                    disabled={!data}
                  />
                  <span className="search-icon" aria-hidden="true">⌕</span>
                  {suggestions.length > 0 && query !== selected?.[2] && (
                    <ul className="suggestions" role="listbox" aria-label="駅の候補">
                      {suggestions.map((station) => (
                        <li key={station[1]}>
                          <button type="button" onClick={() => selectStation(station)}>
                            <span>
                              <strong>{stationName(station)}</strong>
                              <small>{stationKana(station)}</small>
                            </span>
                            <span className={stationClosed(station) ? "station-tag closed" : "station-tag"}>
                              {stationClosed(station) ? "廃駅" : PREFECTURES[stationPrefecture(station) - 1]}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {selected ? (
                  <div className="selected-station">
                    <span className="selected-pin" aria-hidden="true" />
                    <div>
                      <strong>{stationName(selected)}駅</strong>
                      <span>
                        {PREFECTURES[stationPrefecture(selected) - 1]}
                        {stationClosed(selected) ? " · 廃駅" : " · 現役駅"}
                      </span>
                    </div>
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
                ) : (
                  <p className="empty-selection">検索結果から1駅を選んでください</p>
                )}
              </section>

              <section className="control-section rank-section">
                <div className="section-heading">
                  <span className="step-number">02</span>
                  <div>
                    <h2>近さの順位</h2>
                    <p>指定駅が何位以内になる場所か</p>
                  </div>
                </div>
                <div className="rank-readout">
                  <span>指定駅が</span>
                  <strong>{rank}</strong>
                  <span>番目以内</span>
                </div>
                <label htmlFor="rank-slider" className="sr-only">
                  近さの順位
                </label>
                <input
                  id="rank-slider"
                  className="rank-slider"
                  type="range"
                  min="1"
                  max="18"
                  value={rank}
                  onChange={(event) => setRank(Number(event.target.value))}
                />
                <div className="rank-ticks" aria-hidden="true">
                  <span>1</span>
                  <span>6</span>
                  <span>12</span>
                  <span>18</span>
                </div>
                <div className="quick-ranks" aria-label="順位のクイック選択">
                  {[1, 3, 5, 10, 18].map((value) => (
                    <button
                      type="button"
                      key={value}
                      className={rank === value ? "active" : ""}
                      onClick={() => setRank(value)}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </section>

              <section className="control-section display-section">
                <div className="section-heading compact">
                  <span className="step-number">03</span>
                  <div>
                    <h2>表示設定</h2>
                  </div>
                </div>
                <div className="segmented-control" aria-label="駅の種類">
                  {([
                    ["all", "すべて"],
                    ["active", "現役駅"],
                    ["closed", "廃駅"],
                  ] as Array<[FilterMode, string]>).map(([value, label]) => (
                    <button
                      type="button"
                      key={value}
                      className={filter === value ? "active" : ""}
                      onClick={() => setFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="toggle-grid">
                  <label>
                    <input
                      type="checkbox"
                      checked={showVoronoi}
                      onChange={(event) => setShowVoronoi(event.target.checked)}
                    />
                    <span className="toggle" />
                    ボロノイ境界
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={showStations}
                      onChange={(event) => setShowStations(event.target.checked)}
                    />
                    <span className="toggle" />
                    駅ポイント
                  </label>
                </div>
              </section>

              <div className="dataset-note">
                <div>
                  <span>{activeCount.toLocaleString("ja-JP")}</span> 現役駅
                </div>
                <div>
                  <span>{closedCount.toLocaleString("ja-JP")}</span> 廃駅
                </div>
              </div>
              <p className="attribution-note">
                駅データ：
                <a href="https://github.com/Seo-4d696b75/station_database" target="_blank" rel="noreferrer">
                  station_database
                </a>
                （CC BY-SA 4.0）
              </p>
            </div>
          </details>
        </aside>

        <section className="map-stage" aria-label="日本全国の駅地図">
          <div ref={mapNodeRef} className="map" />
          {!mapReady && <div className="map-loading">地図を準備しています…</div>}
          {error && <div className="map-error">{error}</div>}
          <div className="map-legend">
            <span><i className="legend-dot active" />現役駅</span>
            <span><i className="legend-dot closed" />廃駅</span>
            <span><i className="legend-area" />{rank}位以内の領域</span>
          </div>
          <div className="map-caption">
            {selected ? (
              <>
                <span>{stationName(selected)}駅</span> が近い順で <strong>{rank}位以内</strong> になる領域
              </>
            ) : (
              <>駅を選ぶと、近傍順位の領域を表示します</>
            )}
            {rendering && <em>計算中</em>}
          </div>
        </section>
      </div>
    </main>
  );
}
