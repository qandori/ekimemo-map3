import { StationMap } from "./StationMap";

export const dynamic = "force-dynamic";

export default function Home() {
  return <StationMap cartoBasemapKey={process.env.CARTO_BASEMAP_KEY} />;
}
