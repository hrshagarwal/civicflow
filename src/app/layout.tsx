import "leaflet/dist/leaflet.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Bricolage_Grotesque, Figtree } from "next/font/google";
import type { ReactNode } from "react";

// Latin letters and numbers use the first two; the browser falls through to Anek for Hindi.
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage" });
const body = Figtree({ subsets: ["latin"], variable: "--font-figtree" });
const hindi = Anek_Devanagari({ subsets: ["devanagari"], variable: "--font-anek" });

export const metadata: Metadata = {
  title: "CivicFlow: clear the right garbage heaps first",
  description: "Report garbage heaps from a phone photo, see which to clear first, and plan the best route for one shift. In Hindi and English.",
};

export const viewport: Viewport = { themeColor: "#F5F0E9" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${hindi.variable}`}>
      <body>{children}</body>
    </html>
  );
}
