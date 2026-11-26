import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const sourceDirectory = resolve(process.argv[2] ?? "");
const output = resolve(process.argv[3] ?? "public/data/routes.json");
const projectionTolerance = 1.25e-7;
const coordinateScale = 100000;

if (!process.argv[2]) {
  throw new Error(
    "Usage: node scripts/import-routes.mjs <station_database json directory> [output]",
  );
}

function project([lng, lat]) {
  const sine = Math.sin((lat * Math.PI) / 180);
  return [
    (lng + 180) / 360,
    0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI),
  ];
}

function segmentDistanceSquared(point, start, end) {
  const deltaX = end[0] - start[0];
  const deltaY = end[1] - start[1];
  if (deltaX === 0 && deltaY === 0) {
    return (point[0] - start[0]) ** 2 + (point[1] - start[1]) ** 2;
  }
  const ratio = Math.max(
    0,
    Math.min(
      1,
      ((point[0] - start[0]) * deltaX + (point[1] - start[1]) * deltaY) /
        (deltaX * deltaX + deltaY * deltaY),
    ),
  );
  const nearestX = start[0] + ratio * deltaX;
  const nearestY = start[1] + ratio * deltaY;
  return (point[0] - nearestX) ** 2 + (point[1] - nearestY) ** 2;
}

function simplify(points) {
  if (points.length <= 2) return points;
  const projected = points.map(project);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const toleranceSquared = projectionTolerance ** 2;

  while (stack.length) {
    const [start, end] = stack.pop();
    let furthest = -1;
    let maximumDistance = toleranceSquared;
    for (let index = start + 1; index < end; index += 1) {
      const distance = segmentDistanceSquared(
        projected[index],
        projected[start],
        projected[end],
      );
      if (distance > maximumDistance) {
        maximumDistance = distance;
        furthest = index;
      }
    }
    if (furthest >= 0) {
      keep[furthest] = 1;
      stack.push([start, furthest], [furthest, end]);
    }
  }

  return points.filter((_, index) => keep[index]);
}

const lineList = JSON.parse(
  await readFile(join(sourceDirectory, "line.json"), "utf8"),
);
const lineByCode = new Map(lineList.map((line) => [line.code, line]));
const polylineDirectory = join(sourceDirectory, "polyline");
const files = (await readdir(polylineDirectory))
  .filter((file) => file.endsWith(".json"))
  .sort((left, right) => Number.parseInt(left) - Number.parseInt(right));
const routes = [];
let sourcePointCount = 0;
let outputPointCount = 0;

for (const file of files) {
  const code = Number.parseInt(basename(file, ".json"));
  const line = lineByCode.get(code);
  if (!line) continue;
  const featureCollection = JSON.parse(
    await readFile(join(polylineDirectory, file), "utf8"),
  );
  const paths = [];

  for (const feature of featureCollection.features ?? []) {
    const coordinates = feature.geometry?.coordinates;
    if (feature.geometry?.type !== "LineString" || coordinates?.length < 2) {
      continue;
    }
    sourcePointCount += coordinates.length;
    const simplified = simplify(coordinates).map(([lng, lat]) => [
      Math.round(lng * coordinateScale),
      Math.round(lat * coordinateScale),
    ]);
    outputPointCount += simplified.length;
    paths.push(simplified);
  }

  if (!paths.length) continue;
  const properties = featureCollection.properties ?? {};
  routes.push([
    code,
    line.name,
    line.color ?? "#78909C",
    line.closed ? 1 : 0,
    Math.round(Number(properties.west) * coordinateScale),
    Math.round(Number(properties.south) * coordinateScale),
    Math.round(Number(properties.east) * coordinateScale),
    Math.round(Number(properties.north) * coordinateScale),
    paths,
  ]);
}

const payload = {
  version: 20260731,
  source: "Seo-4d696b75/station_database",
  license: "CC BY-SA 4.0",
  coordinateScale,
  routes,
};

await mkdir(resolve(output, ".."), { recursive: true });
await writeFile(output, JSON.stringify(payload));
console.log(
  `${basename(output)}: ${routes.length.toLocaleString("ja-JP")} routes, ` +
    `${sourcePointCount.toLocaleString("ja-JP")} → ` +
    `${outputPointCount.toLocaleString("ja-JP")} points`,
);
