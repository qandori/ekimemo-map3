import type { Metadata } from "next";
import { StationMap } from "./StationMap";

export const metadata: Metadata = {
  title: "駅圏 MAP LAB — 駅の近さを地図で見る",
  description:
    "日本全国の駅と廃駅を、ボロノイ図と近傍順位エリアで探索できる地図です。",
};

export default function Home() {
  return <StationMap />;
}
