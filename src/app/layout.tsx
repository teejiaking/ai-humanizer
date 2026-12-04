import type { Metadata, Viewport } from "next";
import { Urbanist } from "next/font/google";
import type { ReactNode } from "react";

import { siteConfig } from "@/lib/site";

import "./globals.css";

const urbanist = Urbanist({
  variable: "--font-urbanist",
  subsets: ["latin"],
  display: "swap",
});

const title = `${siteConfig.name}: AI Humanizer to Humanize AI Text`;

export const metadata: Metadata = {
  title,
  description: siteConfig.description,
  applicationName: siteConfig.name,
  openGraph: {
    title,
    description: siteConfig.description,
    siteName: siteConfig.name,
    type: "website",
  },
  twitter: {
    card: "summary",
    title,
    description: siteConfig.description,
  },
};

export const viewport: Viewport = {
  themeColor: "#513cea",
};

// An explicit props type (rather than the generated LayoutProps) keeps `tsc` working before the first build.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${urbanist.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
