import type { Metadata, Viewport } from "next";
import { Bungee, Chivo, Silkscreen } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "CopOrDrop",
  description: "Local-first digital wardrobe and styling atelier.",
};

// Self-hosted by Next at build time: the browser never asks Google for them.
const chivo = Chivo({ subsets: ["latin"], variable: "--font-chivo", display: "swap" });
const bungee = Bungee({ subsets: ["latin"], weight: "400", variable: "--font-bungee", display: "swap" });
const silkscreen = Silkscreen({ subsets: ["latin"], weight: "700", variable: "--font-silkscreen", display: "swap" });

export const viewport: Viewport = { themeColor: "#f8f5ef", colorScheme: "light" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${chivo.variable} ${bungee.variable} ${silkscreen.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:font-bold focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <Toaster position="bottom-center" />
      </body>
    </html>
  );
}
