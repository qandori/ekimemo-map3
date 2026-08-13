import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const title = "駅メモマップ3";
const description =
  "日本全国の駅・廃駅・路線を、ボロノイ図と近傍順位エリアで探索できる地図です。";

export const metadata: Metadata = {
  title,
  description,
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
  openGraph: {
    title,
    description,
    type: "website",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
