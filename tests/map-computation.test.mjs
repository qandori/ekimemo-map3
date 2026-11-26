import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { nearestStations } from "../app/station-ranking.ts";

function fullSort(stations, [lat, lng], rank) {
  return stations
    .map((station) => ({
      station,
      distanceSquared: (station[4] - lat) ** 2 + (station[5] - lng) ** 2,
    }))
    .sort((a, b) => a.distanceSquared - b.distanceSquared || a.station[1] - b.station[1])
    .slice(0, rank);
}

test("bounded ranking matches the complete sort for real station data and ties", async () => {
  const { stations } = JSON.parse(
    await readFile(new URL("../public/data/stations.json", import.meta.url), "utf8"),
  );
  const stationAt = (id, lat, lng) => [String(id), id, "駅", "えき", lat, lng, 40, 0];
  const ties = [stationAt(4, -1, 0), stationAt(1, 0, 1), stationAt(2, 0, -1)];

  for (const rank of [1, 5, 14, 18, 21]) {
    for (const candidates of [
      stations,
      stations.filter((station) => station[7] === 1),
      stations.filter((station) => station[6] === 40 && station[7] === 0),
      [],
    ]) {
      for (const point of [[35.68124, 139.76712], [33.650031, 130.6967775], [43.07, 141.35]]) {
        assert.deepEqual(nearestStations(candidates, point, rank), fullSort(candidates, point, rank));
      }
    }
    assert.deepEqual(nearestStations(ties, [0, 0], rank), fullSort(ties, [0, 0], rank));
  }
});

test("the region worker clips the same boundaries when the station is outside the viewport", async () => {
  const source = await readFile(
    new URL("../public/order-region-worker.js", import.meta.url),
    "utf8",
  );
  let result;
  const self = { postMessage: (message) => { result = structuredClone(message); } };
  runInNewContext(source, { self });
  self.onmessage({
    data: {
      id: 1,
      key: "offscreen",
      rank: 2,
      clip: [0, -1, 11, 1],
      outputClip: [6, -1, 11, 1],
      lines: [[10, 0, 50], [20, 0, 200]],
    },
  });

  assert.equal(result.error, undefined);
  assert.equal(result.cells.length, 1);
  const xCoordinates = result.cells[0].map(([x]) => x);
  assert.equal(Math.min(...xCoordinates), 6);
  assert.equal(Math.max(...xCoordinates), 10);
  assert.equal(result.boundarySegments.length, 1);
  assert.ok(result.boundarySegments[0].every(([x]) => x === 10));
  assert.deepEqual(result.boundarySegments[0].map(([, y]) => y).sort(), [-1, 1]);
});
