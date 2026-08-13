import { readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";

const source = process.argv[2];
const output = resolve(process.argv[3] ?? "public/data/stations.json");

if (!source) {
  throw new Error(
    "Usage: node scripts/import-stations.mjs <station.csv path or URL> [output]",
  );
}

function parseCsvLine(line) {
  const values = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      values.push(value);
      value = "";
    } else {
      value += char;
    }
  }

  values.push(value);
  return values;
}

const csv = source.startsWith("http")
  ? await fetch(source).then((response) => {
      if (!response.ok) throw new Error(`Download failed: ${response.status}`);
      return response.text();
    })
  : await readFile(resolve(source), "utf8");

const lines = csv.trim().split(/\r?\n/);
const header = parseCsvLine(lines.shift());
const columns = Object.fromEntries(header.map((name, index) => [name, index]));

const stations = lines.map((line) => {
  const row = parseCsvLine(line);
  return [
    row[columns.code],
    Number(row[columns.id]),
    row[columns.name],
    row[columns.name_kana],
    Number(row[columns.lat]),
    Number(row[columns.lng]),
    Number(row[columns.prefecture]),
    Number(row[columns.closed]),
  ];
});

const payload = {
  version: 20260731,
  source: "Seo-4d696b75/station_database",
  license: "CC BY-SA 4.0",
  stations,
};

await mkdir(resolve(output, ".."), { recursive: true });
await writeFile(output, JSON.stringify(payload));
console.log(
  `${basename(output)}: ${stations.length.toLocaleString("ja-JP")} stations`,
);
