import type { Metadata } from "next";
import { StationMap } from "./StationMap";

export const metadata: Metadata = {
  title: "駅メモマップ3 — 駅の近さを地図で見る",
  description:
    "日本全国の駅・廃駅・路線を、ボロノイ図と近傍順位エリアで探索できる地図です。",
};

export default function Home() {
  return <StationMap />;
}
