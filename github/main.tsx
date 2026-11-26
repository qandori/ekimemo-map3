import { createRoot } from "react-dom/client";
import "leaflet/dist/leaflet.css";
import "../app/globals.css";
import { StationMap } from "../app/StationMap";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Application root was not found");
}

createRoot(root).render(
  <StationMap cartoBasemapKey={import.meta.env.VITE_CARTO_BASEMAP_KEY} />,
);
