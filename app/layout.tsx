import type { Metadata, Viewport } from "next";
import { SITE } from "@/lib/site";
import { archivo } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: SITE.url ? new URL(SITE.url) : undefined,
  title: { default: `${SITE.name}: play online, with friends or solo`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: { type: "website", siteName: SITE.name, description: SITE.description },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0f3a43" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
