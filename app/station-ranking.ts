export type StationTuple = [
  code: string,
  id: number,
  name: string,
  kana: string,
  lat: number,
  lng: number,
  prefecture: number,
  closed: number,
];

type RankedStation = { station: StationTuple; distanceSquared: number };

export function nearestStations(
  stations: readonly StationTuple[],
  [lat, lng]: readonly [number, number],
  count: number,
): RankedStation[] {
  const nearest: RankedStation[] = [];
  // 駅メモマップ2と同じく、緯度差と経度差を同じ重みで順位付けする。
  for (const station of stations) {
    const distanceSquared = (station[4] - lat) ** 2 + (station[5] - lng) ** 2;
    let index = nearest.length;
    while (index > 0) {
      const previous = nearest[index - 1];
      if (
        distanceSquared > previous.distanceSquared ||
        (distanceSquared === previous.distanceSquared && station[1] >= previous.station[1])
      ) {
        break;
      }
      index -= 1;
    }
    if (index >= count) continue;
    if (nearest.length === count) nearest.pop();
    nearest.splice(index, 0, { station, distanceSquared });
  }
  return nearest;
}
