import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html", host: "localhost" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the station map application shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /lang="ja"/);
  assert.match(html, /駅メモマップ3/);
  assert.doesNotMatch(html, /駅の近さを地図で見る/);
  assert.match(html, />廃駅</);
  assert.match(html, />都道府県</);
  assert.match(html, />駅名</);
  assert.match(html, />順位</);
  assert.match(html, /<option value="21">21<\/option>/);
  assert.match(html, /ボロノイ境界/);
  assert.match(html, /路線図/);
  assert.match(html, /順位領域/);
  assert.match(html, /表示メニュー/);
  assert.doesNotMatch(html, /og:image/);
  assert.doesNotMatch(html, /\/og\.png|summary_large_image/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/);
});

test("ships the complete versioned station dataset", async () => {
  const stationData = JSON.parse(
    await readFile(new URL("../public/data/stations.json", import.meta.url), "utf8"),
  );
  const packageJson = await readFile(
    new URL("../package.json", import.meta.url),
    "utf8",
  );
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");

  assert.equal(stationData.version, 20260731);
  assert.equal(stationData.license, "CC BY-SA 4.0");
  assert.equal(stationData.stations.length, 9372);
  assert.equal(
    stationData.stations.filter((station) => station[7] === 1).length,
    384,
  );
  assert.match(packageJson, /"leaflet"/);
  assert.match(packageJson, /"d3-delaunay"/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(page, /<StationMap cartoBasemapKey=\{process\.env\.CARTO_BASEMAP_KEY\} \/>/);
  assert.doesNotMatch(page, /codex-preview|SkeletonPreview/);
});

test("ships the exact order-region arrangement worker", async () => {
  const worker = await readFile(
    new URL("../public/order-region-worker.js", import.meta.url),
    "utf8",
  );

  assert.match(worker, /clipPolygon/);
  assert.match(worker, /makeCell/);
  assert.match(worker, /stationEdges/);
  assert.match(worker, /boundarySegments/);
  assert.match(worker, /Math\.min\(20, Number\(rank\) - 1\)/);
  assert.doesNotMatch(worker, /createImageData|imageSmoothingEnabled/);
});

test("ships the nationwide railway route layer", async () => {
  const routeData = JSON.parse(
    await readFile(new URL("../public/data/routes.json", import.meta.url), "utf8"),
  );

  assert.equal(routeData.version, 20260731);
  assert.equal(routeData.license, "CC BY-SA 4.0");
  assert.equal(routeData.routes.length, 634);
  assert.equal(routeData.routes.filter((route) => route[3] === 1).length, 32);
  assert.ok(
    routeData.routes.reduce((count, route) => count + route[8].length, 0) > 1500,
  );
});

test("selects clicked station markers and shows their rank region", async () => {
  const stationMap = await readFile(
    new URL("../app/StationMap.tsx", import.meta.url),
    "utf8",
  );

  assert.match(stationMap, /stationClickRef/);
  assert.match(stationMap, /station-name-popup/);
  assert.match(stationMap, /stationName\(nearest\)/);
  assert.match(stationMap, /setSelected\(nearest\)/);
  assert.match(stationMap, /setQuery\(stationName\(nearest\)\)/);
});

test("shows the first through nth-nearest stations from a draggable pin", async () => {
  const stationMap = await readFile(
    new URL("../app/StationMap.tsx", import.meta.url),
    "utf8",
  );
  const styles = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  assert.match(stationMap, /radarQueryResult/);
  assert.match(stationMap, /setQueryPoint\(\[event\.latlng\.lat/);
  assert.match(stationMap, /draggable: true/);
  assert.match(stationMap, /centerMarker\.on\("dragend"/);
  assert.match(stationMap, /nearestStations\(visibleStations, queryPoint, rank\)/);
  assert.match(stationMap, /\$\{index \+ 1\}番目に近い駅/);
  assert.match(stationMap, /1〜\{radarQueryResult\.stations\.length\}位/);
  assert.match(stationMap, /formatDistance/);
  assert.match(stationMap, /iconAnchor: \[14, 34\]/);
  assert.match(styles, /border-width: 14px 4px 0/);
  assert.doesNotMatch(styles, /\.radar-center-icon > span \{[^}]*rotate/s);
});

test("keeps the toolbar visible after choosing a rank on iOS Safari", async () => {
  const stationMap = await readFile(
    new URL("../app/StationMap.tsx", import.meta.url),
    "utf8",
  );
  const styles = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  assert.match(stationMap, /event\.currentTarget\.blur\(\)/);
  assert.match(stationMap, /window\.scrollTo\(0, 0\)/);
  assert.match(stationMap, /window\.setTimeout\(restoreViewport, 240\)/);
  assert.match(styles, /\.app-shell \{[^}]*position: fixed/s);
  assert.match(styles, /\.app-shell \{[^}]*min-height: 0/s);
});
