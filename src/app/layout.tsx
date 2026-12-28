import "leaflet/dist/leaflet.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Mukta } from "next/font/google";
import type { ReactNode } from "react";

// One family for both scripts, so Hindi and English sit together evenly.
const mukta = Mukta({ subsets: ["devanagari", "latin"], weight: ["400", "600", "800"], variable: "--font-mukta" });

export const metadata: Metadata = {
  title: "CivicFlow: clear the right garbage heaps first",
  description: "Report garbage heaps from a phone photo, see which to clear first, and plan the best route for one shift. In Hindi and English.",
};

export const viewport: Viewport = { themeColor: "#0d5c3d" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="hi" className={mukta.variable}>
      <body>{children}</body>
    </html>
  );
}
