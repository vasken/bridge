import type { Metadata } from "next";
import { ThemeColor } from "@/components/site/ThemePicker";
import { SITE } from "@/lib/site";
import { DEFAULT_THEME, THEME_SCRIPT } from "@/lib/themes";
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={archivo.variable}
      data-theme={DEFAULT_THEME}
      data-mode="light"
      suppressHydrationWarning // The script may have changed the theme and mode.
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <ThemeColor />
        {children}
      </body>
    </html>
  );
}
