import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const title = "駅メモマップ3";

export const metadata: Metadata = {
  title,
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
  openGraph: {
    title,
    type: "website",
  },
  twitter: {
    card: "summary",
    title,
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
