import tailwindcssAnimate from "tailwindcss-animate";

/** A colour of the chosen theme (app/theme.css), which can take an opacity: bg-card/70. */
const theme = (name) =>
  `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
const config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        border: theme("--line"),
        input: theme("--line"),
        ring: theme("--strong"),
        background: theme("--cloth"),
        foreground: theme("--text"),
        primary: { DEFAULT: theme("--amber"), foreground: theme("--ink") },
        secondary: { DEFAULT: theme("--tray"), foreground: theme("--fg") },
        destructive: { DEFAULT: theme("--pip-red"), foreground: theme("--on-colour") },
        muted: { DEFAULT: theme("--faint"), foreground: theme("--text-soft") },
        accent: { DEFAULT: theme("--fill"), foreground: theme("--on-colour") },
        popover: { DEFAULT: theme("--sheet"), foreground: theme("--text") },
        card: { DEFAULT: theme("--sheet"), foreground: theme("--text") },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        table: "0 28px 80px rgb(0 0 0 / 0.32)",
      },
      // One typeface. Analysis still names three roles.
      fontFamily: Object.fromEntries(
        ["sans", "display", "mono"].map((role) => [
          role,
          ["var(--font-archivo)", "ui-sans-serif", "system-ui", "sans-serif"],
        ]),
      ),
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
