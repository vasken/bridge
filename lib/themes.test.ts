import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEFAULT_THEME, THEMES } from "./themes";

const css = readFileSync(new URL("../app/theme.css", import.meta.url), "utf8");

/** The colours set by the rule with this selector. */
function rule(selector: string) {
  const start = css.indexOf(`\n${selector} {`);
  assert.ok(start >= 0, `theme.css has no ${selector}`);
  const body = css.slice(css.indexOf("{", start), css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
}

const lightColours = (id: string) => rule(`[data-theme="${id}"]`);
const darkColours = (id: string) => rule(`  [data-mode="dark"] [data-theme="${id}"]`);

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

const LIGHT_TEXT = { light: "#fffdf8", dark: "#f6eee2" };

for (const { id, bar } of THEMES) {
  test(`${id} sets every colour`, () => {
    const [day, night] = [lightColours(id), darkColours(id)];
    assert.deepEqual(Object.keys(day), Object.keys(lightColours(DEFAULT_THEME)));
    assert.deepEqual(Object.keys(night), Object.keys(darkColours(DEFAULT_THEME)));
    assert.deepEqual({ light: day["--tray"], dark: night["--tray"] }, bar);
  });

  for (const mode of ["light", "dark"] as const)
    test(`${id} is easy to read in ${mode} mode`, () => {
      const set = mode === "light" ? lightColours(id) : darkColours(id);
      // What theme.css derives, where a mode leaves it out.
      const c: Record<string, string> = {
        "--sheet": set["--stock"],
        "--text": set["--ink"],
        "--text-soft": set["--ink-soft"],
        "--sheet-red": set["--pip-red"],
        "--amber-line": set["--amber"],
        ...set,
      };
      const pairs: [string, string, number][] = [
        ["--fg", "--cloth", 4.5],
        ["--fg", "--tray", 4.5],
        ["--on-cloth", "--cloth", 4.5],
        ["--on-cloth", "--tray", 4.5],
        ["--ink", "--stock", 4.5],
        ["--ink-soft", "--stock", 4.5],
        ["--pip-red", "--stock", 4.5],
        ["--text", "--sheet", 4.5],
        ["--text-soft", "--sheet", 4.5],
        ["--strong", "--sheet", 4.5],
        ["--sheet-red", "--sheet", 4.5],
        ["--ink", "--amber", 4.5],
        ["--amber-line", "--cloth", 3],
        ["--amber-line", "--tray", 3],
      ];
      for (const [text, ground, least] of pairs) {
        const got = contrast(c[text], c[ground]);
        assert.ok(got >= least, `${text} on ${ground} is ${got.toFixed(2)}, under ${least}`);
      }
      const fills = ["--pip-red", "--pass", "--redouble", ...(mode === "light" ? ["--strong"] : [])];
      for (const ground of fills) {
        const got = contrast(LIGHT_TEXT[mode], c[ground]);
        assert.ok(got >= 4.5, `light text on ${ground} is ${got.toFixed(2)}`);
      }
    });
}
