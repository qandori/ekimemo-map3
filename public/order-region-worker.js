"use strict";

const MAX_CELLS = 150000;

function signedDistance(point, line) {
  return line[0] * point[0] + line[1] * point[1] - line[2];
}

function clipPolygon(polygon, line, keepCloser, epsilon) {
  if (polygon.length === 0) return polygon;

  const clipped = [];
  let previous = polygon[polygon.length - 1];
  let previousValue = signedDistance(previous, line);
  let previousInside = keepCloser
    ? previousValue >= -epsilon
    : previousValue <= epsilon;

  for (const current of polygon) {
    const currentValue = signedDistance(current, line);
    const currentInside = keepCloser
      ? currentValue >= -epsilon
      : currentValue <= epsilon;

    if (currentInside !== previousInside) {
      const denominator = previousValue - currentValue;
      if (Math.abs(denominator) > Number.EPSILON) {
        const ratio = previousValue / denominator;
        clipped.push([
          previous[0] + (current[0] - previous[0]) * ratio,
          previous[1] + (current[1] - previous[1]) * ratio,
        ]);
      }
    }
    if (currentInside) clipped.push(current);

    previous = current;
    previousValue = currentValue;
    previousInside = currentInside;
  }

  return clipped;
}

function makeCell(subset, lines, clip, epsilon) {
  const flags = new Uint8Array(lines.length);
  for (const index of subset) flags[index] = 1;

  let polygon = [
    [clip[0], clip[1]],
    [clip[2], clip[1]],
    [clip[2], clip[3]],
    [clip[0], clip[3]],
  ];

  for (let index = 0; index < lines.length && polygon.length > 2; index += 1) {
    polygon = clipPolygon(polygon, lines[index], flags[index] === 1, epsilon);
  }

  return { flags, polygon };
}

function stationEdges(polygon, lines, tolerance) {
  const edges = [];
  if (polygon.length < 3) return edges;

  for (let vertex = 0; vertex < polygon.length; vertex += 1) {
    const start = polygon[vertex];
    const end = polygon[(vertex + 1) % polygon.length];
    if (Math.hypot(end[0] - start[0], end[1] - start[1]) <= tolerance) {
      continue;
    }

    const middle = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
    let closestIndex = -1;
    let closestDistance = Infinity;

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const length = Math.hypot(line[0], line[1]);
      if (length === 0) continue;
      const distance = Math.abs(signedDistance(middle, line)) / length;
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    }

    if (closestIndex < 0 || closestDistance > tolerance) continue;
    const line = lines[closestIndex];
    const length = Math.hypot(line[0], line[1]);
    const startDistance = Math.abs(signedDistance(start, line)) / length;
    const endDistance = Math.abs(signedDistance(end, line)) / length;
    if (startDistance <= tolerance * 4 && endDistance <= tolerance * 4) {
      edges.push({ index: closestIndex, start, end });
    }
  }

  return edges;
}

function insertSorted(subset, value) {
  const next = subset.slice();
  let position = 0;
  while (position < next.length && next[position] < value) position += 1;
  next.splice(position, 0, value);
  return next;
}

self.onmessage = (event) => {
  const { id, key, rank, clip, lines } = event.data;

  try {
    const maximumDepth = Math.max(0, Math.min(17, Number(rank) - 1));
    const maximumDimension = Math.max(clip[2] - clip[0], clip[3] - clip[1]);
    const coordinateEpsilon = Math.max(maximumDimension * 1e-10, 1e-8);
    const lineEpsilon = coordinateEpsilon * Math.max(maximumDimension, 1);
    const edgeTolerance = Math.max(maximumDimension * 2e-7, 1e-6);
    const queue = [[]];
    const visited = new Set([""]);
    const cells = [];
    const boundarySegments = [];

    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      if (queue.length > MAX_CELLS) {
        throw new Error("領域の凸セル数が上限を超えました。地図を拡大してください。");
      }

      const subset = queue[cursor];
      const { flags, polygon } = makeCell(subset, lines, clip, lineEpsilon);
      if (polygon.length < 3) continue;
      cells.push(polygon);

      for (const edge of stationEdges(polygon, lines, edgeTolerance)) {
        if (flags[edge.index] === 1) continue;

        if (subset.length === maximumDepth) {
          boundarySegments.push([edge.start, edge.end]);
          continue;
        }

        const adjacent = insertSorted(subset, edge.index);
        const adjacentKey = adjacent.join(",");
        if (!visited.has(adjacentKey)) {
          visited.add(adjacentKey);
          queue.push(adjacent);
        }
      }
    }

    self.postMessage({
      id,
      key,
      cells,
      boundarySegments,
      cellCount: cells.length,
      candidateCount: lines.length,
    });
  } catch (error) {
    self.postMessage({
      id,
      key,
      error: error instanceof Error ? error.message : "順位領域を計算できませんでした。",
    });
  }
};
