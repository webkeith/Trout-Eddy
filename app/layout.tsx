import type { Metadata, Viewport } from "next";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/fraunces/full-italic.css";
import "@fontsource-variable/manrope/index.css";
import { chapters, site } from "@/lib/content";
import "./globals.css";

export const metadata: Metadata = {
  title: `${site.name} — Beneath the lake`,
  description: `${chapters[0].title} ${chapters[0].body}`,
};

export const viewport: Viewport = {
  themeColor: "#0b3a4a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body id="top">{children}</body>
    </html>
  );
}
