import { Archivo } from "next/font/google";

/** The typeface of the site. Headings are set wide, and names in seats narrow. */
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });
