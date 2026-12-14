/**
 * Generates the eight built-in background presets (four dark, four Light)
 * as original vector artwork rasterized to 1024x1024 JPEGs.
 *
 * The previous presets shipped since v1.0.0 with no recorded provenance or
 * credits. These replacements are drawn procedurally from a seeded RNG, so
 * rerunning this script reproduces the same files byte-for-byte in spirit
 * (JPEG encoding may vary slightly across sharp versions).
 *
 * Motifs mirror the preset names: cyan circuit board, purple digital
 * landscape, amber honeycomb, emerald rain. Light variants redraw the same
 * motif on the Light surface palette instead of fading the dark raster.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SIZE = 1024;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const num = (n) => Math.round(n * 10) / 10;

function circuit(rnd, light) {
  const traces = [];
  const nodes = [];
  for (let i = 0; i < 110; i++) {
    let x = rnd() * SIZE;
    let y = rnd() * SIZE;
    const points = [`${num(x)},${num(y)}`];
    const steps = 3 + Math.floor(rnd() * 5);
    for (let s = 0; s < steps; s++) {
      const len = 40 + rnd() * 170;
      if (rnd() < 0.5) x += rnd() < 0.5 ? len : -len; else y += rnd() < 0.5 ? len : -len;
      x = Math.max(-20, Math.min(SIZE + 20, x));
      y = Math.max(-20, Math.min(SIZE + 20, y));
      points.push(`${num(x)},${num(y)}`);
    }
    const colors = light ? ['#0e7490', '#0891b2', '#155e75', '#0369a1'] : ['#22d3ee', '#38bdf8', '#0ea5e9', '#67e8f9'];
    const color = colors[Math.floor(rnd() * colors.length)];
    const width = light ? 1.4 + rnd() * 1.4 : 1.5 + rnd() * 2;
    const opacity = light ? 0.4 + rnd() * 0.5 : 0.3 + rnd() * 0.65;
    traces.push(`<polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="${num(width)}" opacity="${num(opacity)}"/>`);
    nodes.push(`<circle cx="${num(x)}" cy="${num(y)}" r="${num(2.5 + rnd() * 3.5)}" fill="${color}" opacity="${num(Math.min(1, opacity + 0.15))}"/>`);
  }
  const chips = [];
  for (let i = 0; i < 7; i++) {
    const w = 90 + rnd() * 150;
    const h = 60 + rnd() * 100;
    const x = rnd() * (SIZE - w);
    const y = rnd() * (SIZE - h);
    const stroke = light ? '#0e7490' : '#22d3ee';
    const fill = light ? 'rgba(240,248,252,0.92)' : 'rgba(6,16,26,0.92)';
    chips.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="2.2" opacity="0.95"/>`);
    // Inner layout: a smaller silicon core plus a column of contact pads, so the
    // package reads as a chip instead of an empty rectangle.
    chips.push(`<rect x="${num(x + w * 0.18)}" y="${num(y + h * 0.22)}" width="${num(w * 0.42)}" height="${num(h * 0.56)}" fill="none" stroke="${stroke}" stroke-width="1.6" opacity="0.6"/>`);
    for (let k = 1; k <= 3; k++) {
      const px = x + w * (0.16 + k * 0.1);
      chips.push(`<circle cx="${num(px)}" cy="${num(y + h * 0.5)}" r="${num(2.5 + rnd() * 2)}" fill="${stroke}" opacity="0.7"/>`);
    }
    for (let k = 0; k < 3; k++) {
      const py = y + h * (0.3 + k * 0.2);
      chips.push(`<line x1="${num(x + w * 0.68)}" y1="${num(py)}" x2="${num(x + w * 0.86)}" y2="${num(py)}" stroke="${stroke}" stroke-width="1.6" opacity="0.55"/>`);
    }
    for (let px = x + 14; px < x + w - 8; px += 20) {
      chips.push(`<line x1="${num(px)}" y1="${num(y)}" x2="${num(px)}" y2="${num(y - 11)}" stroke="${stroke}" stroke-width="2" opacity="0.7"/>`);
      chips.push(`<line x1="${num(px)}" y1="${num(y + h)}" x2="${num(px)}" y2="${num(y + h + 11)}" stroke="${stroke}" stroke-width="2" opacity="0.7"/>`);
    }
  }
  const body = `${traces.join('')}${nodes.join('')}${chips.join('')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="85%">
      <stop offset="0%" stop-color="${light ? '#f2f7fa' : '#0a1626'}"/>
      <stop offset="100%" stop-color="${light ? '#dde8f0' : '#03060c'}"/>
    </radialGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  ${light ? '' : `<g filter="url(#glow)" opacity="0.55">${body}</g>`}
  <g>${body}</g>
</svg>`;
}

function landscape(rnd, light) {
  const horizon = 620;
  const stars = [];
  for (let i = 0; i < 170; i++) {
    stars.push(`<circle cx="${num(rnd() * SIZE)}" cy="${num(rnd() * horizon * 0.85)}" r="${num(0.8 + rnd() * 1.6)}" fill="${light ? '#7e22ce' : '#e9d5ff'}" opacity="${num((light ? 0.18 : 0.35) + rnd() * 0.5)}"/>`);
  }
  const ridge = (baseY, amp, color, width, fillOpacity) => {
    const pts = [];
    for (let x = -20; x <= SIZE + 20; x += 55 + rnd() * 70) {
      pts.push(`${num(x)},${num(baseY - rnd() * amp)}`);
    }
    const line = pts.join(' ');
    const polygon = `${line} ${SIZE},${horizon} 0,${horizon}`;
    return `<polygon points="${polygon}" fill="${color}" opacity="${fillOpacity}"/><polyline points="${line}" fill="none" stroke="${color}" stroke-width="${width}" opacity="0.9"/>`;
  };
  const gridV = [];
  for (let i = -6; i <= 6; i++) {
    gridV.push(`<line x1="${512 + i * 26}" y1="${horizon}" x2="${512 + i * 215}" y2="${SIZE + 30}" stroke="${light ? '#9333ea' : '#a855f7'}" stroke-width="1.4" opacity="${num(0.35 + rnd() * 0.25)}"/>`);
  }
  const gridH = [];
  let y = horizon + 14;
  let gap = 10;
  while (y < SIZE) {
    gridH.push(`<line x1="0" y1="${num(y)}" x2="${SIZE}" y2="${num(y)}" stroke="${light ? '#9333ea' : '#a855f7'}" stroke-width="1.2" opacity="${num(0.22 + rnd() * 0.3)}"/>`);
    y += gap;
    gap *= 1.35;
  }
  const city = [];
  let cx = -10;
  while (cx < SIZE) {
    const w = 24 + rnd() * 54;
    const h = 40 + rnd() * 130;
    city.push(`<rect x="${num(cx)}" y="${num(horizon - h)}" width="${num(w)}" height="${num(h)}" fill="${light ? '#c9b3ec' : '#0a0618'}"/>`);
    for (let wy = horizon - h + 8; wy < horizon - 8; wy += 13) {
      for (let wx = cx + 6; wx < cx + w - 6; wx += 11) {
        if (rnd() < 0.42) city.push(`<rect x="${num(wx)}" y="${num(wy)}" width="4" height="6" fill="${light ? '#7e22ce' : '#e9d5ff'}" opacity="${num(0.4 + rnd() * 0.6)}"/>`);
      }
    }
    cx += w + 4 + rnd() * 16;
  }
  const ridgeColor = light ? '#7e22ce' : '#a855f7';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${light ? '#efeaff' : '#160a33'}"/>
      <stop offset="70%" stop-color="${light ? '#e6e2f8' : '#0a0618'}"/>
      <stop offset="100%" stop-color="${light ? '#ddd2f5' : '#070312'}"/>
    </linearGradient>
    <radialGradient id="horizonGlow" cx="50%" cy="62%" r="55%">
      <stop offset="0%" stop-color="${light ? '#a855f7' : '#a855f7'}" stop-opacity="${light ? 0.22 : 0.4}"/>
      <stop offset="100%" stop-color="${light ? '#a855f7' : '#a855f7'}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#sky)"/>
  ${stars.join('')}
  <rect width="${SIZE}" height="${SIZE}" fill="url(#horizonGlow)"/>
  ${ridge(520, 90, ridgeColor, 2, light ? 0.1 : 0.22)}
  ${ridge(575, 65, ridgeColor, 2.4, light ? 0.14 : 0.3)}
  ${city.join('')}
  ${gridV.join('')}
  ${gridH.join('')}
</svg>`;
}

function honeycomb(rnd, light) {
  const r = 46;
  const w = Math.sqrt(3) * r;
  const cell = (cx, cy, stroke, fill, opacity) => {
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 180) * (60 * k - 30);
      pts.push(`${num(cx + r * Math.cos(a))},${num(cy + r * Math.sin(a))}`);
    }
    return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="2.2" opacity="${num(opacity)}"/>`;
  };
  const cells = [];
  const glowCells = [];
  let row = 0;
  for (let cy = -r; cy < SIZE + r; cy += r * 1.5, row++) {
    for (let cx = -r; cx < SIZE + r; cx += w) {
      const ox = row % 2 ? w / 2 : 0;
      const stroke = light ? '#b45309' : '#f59e0b';
      const roll = rnd();
      const fill = roll < 0.16 ? (light ? 'rgba(251,191,36,0.28)' : 'rgba(245,158,11,0.22)')
        : light ? 'rgba(255,255,255,0.35)' : 'rgba(20,12,2,0.55)';
      const opacity = light ? 0.45 + rnd() * 0.45 : 0.35 + rnd() * 0.6;
      const hex = cell(cx + ox, cy, stroke, fill, opacity);
      cells.push(hex);
      if (!light && roll < 0.12) glowCells.push(hex);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <radialGradient id="bg" cx="50%" cy="45%" r="85%">
      <stop offset="0%" stop-color="${light ? '#fdf6e3' : '#201202'}"/>
      <stop offset="100%" stop-color="${light ? '#f0e2c4' : '#030202'}"/>
    </radialGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  ${light ? '' : `<g filter="url(#glow)" opacity="0.6">${glowCells.join('')}</g>`}
  <g>${cells.join('')}</g>
</svg>`;
}

function rain(rnd, light) {
  const streaks = [];
  for (let x = 6; x < SIZE; x += 6 + rnd() * 13) {
    const colors = light ? ['#047857', '#059669', '#065f46', '#10b981'] : ['#10b981', '#34d399', '#6ee7b7', '#059669'];
    const color = colors[Math.floor(rnd() * colors.length)];
    let y = -20 + rnd() * 160;
    const segments = 2 + Math.floor(rnd() * 4);
    for (let s = 0; s < segments; s++) {
      const len = 40 + rnd() * (light ? 150 : 210);
      const width = 1.8 + rnd() * 2.6;
      const opacity = light ? 0.32 + rnd() * 0.5 : 0.28 + rnd() * 0.7;
      streaks.push(`<line x1="${num(x)}" y1="${num(y)}" x2="${num(x)}" y2="${num(y + len)}" stroke="${color}" stroke-width="${num(width)}" opacity="${num(opacity)}"/>`);
      if (rnd() < 0.55) {
        streaks.push(`<rect x="${num(x - 3)}" y="${num(y + len)}" width="6" height="9" fill="${color}" opacity="${num(opacity)}"/>`);
      }
      y += len + 30 + rnd() * 120;
      if (y > SIZE) break;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${light ? '#eef7f0' : '#04120a'}"/>
      <stop offset="100%" stop-color="${light ? '#dcefe2' : '#010302'}"/>
    </linearGradient>
    <radialGradient id="sky" cx="50%" cy="30%" r="75%">
      <stop offset="0%" stop-color="${light ? '#10b981' : '#10b981'}" stop-opacity="${light ? 0.14 : 0.22}"/>
      <stop offset="100%" stop-color="${light ? '#10b981' : '#10b981'}" stop-opacity="0"/>
    </radialGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#sky)"/>
  ${light ? '' : `<g filter="url(#glow)" opacity="0.5">${streaks.join('')}</g>`}
  <g>${streaks.join('')}</g>
</svg>`;
}

const MOTIFS = [
  { name: 'circuit', seed: 1101, draw: circuit },
  { name: 'landscape', seed: 2202, draw: landscape },
  { name: 'honeycomb', seed: 3303, draw: honeycomb },
  { name: 'rain', seed: 4404, draw: rain },
];

const outDir = path.resolve(import.meta.dirname, '..', 'public', 'backgrounds');
fs.mkdirSync(outDir, { recursive: true });

for (let i = 0; i < MOTIFS.length; i++) {
  const motif = MOTIFS[i];
  for (const light of [false, true]) {
    const rnd = mulberry32(motif.seed + (light ? 777 : 0));
    const svg = motif.draw(rnd, light);
    const file = path.join(outDir, `cyber_bg_${light ? 'light_' : ''}${i + 1}.png`);
    await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(file);
    const { size } = fs.statSync(file);
    console.log(`${motif.name} ${light ? 'light' : 'dark'} -> ${path.basename(file)} (${Math.round(size / 1024)} KB)`);
  }
}
