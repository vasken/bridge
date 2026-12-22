/** The themes to choose from. Their colours are in app/theme.css; `bar` is a theme's
 *  --tray in each mode, for the browser's own bar, which can't read a stylesheet. */
export const THEMES = [
  { id: "linen", name: "Linen", bar: { light: "#cbbaa2", dark: "#423f39" } },
  { id: "apricot", name: "Apricot", bar: { light: "#dbb089", dark: "#4e3528" } },
  { id: "sage", name: "Sage", bar: { light: "#9da07b", dark: "#3a3d2c" } },
  { id: "mushroom", name: "Mushroom", bar: { light: "#584a42", dark: "#473738" } },
] as const;

export type Theme = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: Theme = "linen";
export const THEME_KEY = "bridge.theme";

export const isTheme = (value: unknown): value is Theme =>
  THEMES.some((theme) => theme.id === value);

/** Auto follows the device. It is what someone has until they choose. */
export const MODES = [
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
  { id: "auto", name: "Auto" },
] as const;

export type ModeChoice = (typeof MODES)[number]["id"];
export type Mode = Exclude<ModeChoice, "auto">;

export const MODE_KEY = "bridge.mode";
export const DEVICE_DARK = "(prefers-color-scheme: dark)";

export const asModeChoice = (value: unknown): ModeChoice =>
  value === "light" || value === "dark" ? value : "auto";

/** Runs in <head>, so the saved colours are there before anything is drawn. If storage
 *  is blocked, the page still follows the device. */
export const THEME_SCRIPT = `(function(){var e=document.documentElement.dataset,g=function(k){try{return localStorage.getItem(k)}catch(x){}},t=g(${JSON.stringify(
  THEME_KEY,
)}),m=g(${JSON.stringify(MODE_KEY)});if(${JSON.stringify(
  THEMES.map((theme) => theme.id),
)}.includes(t))e.theme=t;e.mode=m==="light"||m==="dark"?m:matchMedia(${JSON.stringify(
  DEVICE_DARK,
)}).matches?"dark":"light"})()`;
