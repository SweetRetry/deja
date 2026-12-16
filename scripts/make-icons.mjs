import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ICONS = "src-tauri/icons";
const color = { base: "#1c1c1e", tile: "#48484a", accent: "#30bf71" };

function mark({ gap, head, tail }) {
  const tile = { w: 480, h: 320, r: 56 };
  const len = 190;
  const angle = (52 * Math.PI) / 180;
  const rise = len * Math.sin(angle);
  const top = 512 - (rise + gap + tile.h) / 2;
  const foot = { x: 552 - (len / 2) * Math.cos(angle), y: top + rise };
  const crown = { x: foot.x + len * Math.cos(angle), y: top };
  const points = [
    [foot.x - tail / 2, foot.y],
    [foot.x + tail / 2, foot.y],
    [crown.x + head / 2, crown.y],
    [crown.x - head / 2, crown.y],
  ]
    .map((p) => p.map((v) => v.toFixed(1)).join(","))
    .join(" ");
  return { tile: { ...tile, x: 512 - tile.w / 2, y: top + rise + gap }, points };
}

function svg({ tile, points }, fill) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
<rect x="100" y="100" width="824" height="824" rx="185" fill="${fill.base}"/>
<rect x="${tile.x}" y="${tile.y.toFixed(1)}" width="${tile.w}" height="${tile.h}" rx="${tile.r}" fill="${fill.tile}"/>
<polygon points="${points}" fill="${fill.accent}" stroke="${fill.accent}" stroke-width="14" stroke-linejoin="round"/>
</svg>
`;
}

writeFileSync("design/icon.svg", svg(mark({ gap: 44, head: 84, tail: 62 }), color));

execFileSync("npx", ["tauri", "icon", "design/icon.svg"], { stdio: "inherit" });
rmSync(join(ICONS, "android"), { recursive: true, force: true });
rmSync(join(ICONS, "ios"), { recursive: true, force: true });
