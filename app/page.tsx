import type { Metadata } from "next";
import { StationMap } from "./StationMap";

export const metadata: Metadata = {
  title: "駅メモマップ3",
  description:
    "日本全国の駅・廃駅・路線を、ボロノイ図と近傍順位エリアで探索できる地図です。",
};

export const dynamic = "force-dynamic";

export default function Home() {
  return <StationMap cartoBasemapKey={process.env.CARTO_BASEMAP_KEY} />;
}
