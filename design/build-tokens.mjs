// Genera los tokens de web (CSS) y móvil (TS) desde design/tokens.json.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const t = JSON.parse(readFileSync(join(root, "design/tokens.json"), "utf8"));

const css = [
  "/* GENERADO por design/build-tokens.mjs — no editar a mano */",
  ":root {",
  ...Object.entries(t.color).map(([k, v]) => `  --color-${k}: ${v};`),
  `  --font-heading: ${t.font.heading};`,
  `  --font-body: ${t.font.body};`,
  ...Object.entries(t.radius).map(([k, v]) => `  --radius-${k}: ${v}px;`),
  ...Object.entries(t.space).map(([k, v]) => `  --space-${k}: ${v}px;`),
  ...Object.entries(t.motion).map(([k, v]) => `  --motion-${k}: ${v};`),
  "}",
  "",
].join("\n");
writeFileSync(join(root, "web/src/styles/tokens.css"), css);

const ts = `// GENERADO por design/build-tokens.mjs — no editar a mano
export const color = ${JSON.stringify(t.color, null, 2)} as const;
export const radius = ${JSON.stringify(t.radius, null, 2)} as const;
export const space = ${JSON.stringify(t.space, null, 2)} as const;
export const font = { heading: "SpaceGrotesk", body: "Inter" } as const;
`;
writeFileSync(join(root, "mobile/src/theme/tokens.ts"), ts);
console.log("tokens generados");
