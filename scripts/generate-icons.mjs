#!/usr/bin/env node
// CR-011 (design-system.md §9.1, ADR-020): generates the app icons from the brand SVGs in docs/04-design/brand.
// Reproducible: run `node scripts/generate-icons.mjs` after changing a brand SVG and commit the output.
// Renders with the Playwright Chromium already used by the e2e tests (no image library added).
//
// Output:
//   src/app/icon.svg            small icon (browser tab; Next.js file-based icon)
//   src/app/favicon.ico         16, 32 and 48 px (PNG images inside an ICO container)
//   src/app/apple-icon.png      180 px, full-bleed square (iOS rounds it)
//   public/icons/icon-192.png   PWA / Android, rounded mark
//   public/icons/icon-512.png   PWA / Android, rounded mark
//   public/icons/maskable-512.png  full-bleed, mark inside the 80 % safe zone
//   public/brand/logo-mark.svg, public/brand/logo-icon-small.svg  copies used by the Logo component
//   public/brand/telegram-bot-photo-512.png  optional bot photo (BotFather; Telegram crops a circle)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const brand = path.join(root, 'docs/04-design/brand');
const mark = readFileSync(path.join(brand, 'logo-mark.svg'), 'utf8');
const small = readFileSync(path.join(brand, 'logo-icon-small.svg'), 'utf8');

/** The mark on a full square (no rounded corners), its drawing scaled into the centre. */
function fullBleed(svg, scale) {
  const open = svg.indexOf('<rect');
  const close = svg.indexOf('/>', open) + 2;
  const rect = svg.slice(open, close).replace(/\srx="[^"]*"/, '');
  const drawing = svg.slice(close, svg.lastIndexOf('</svg>'));
  return `${svg.slice(0, open)}${rect}<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${drawing}</g></svg>`;
}

async function render(page, svg, size) {
  const html = `<!doctype html><html><body style="margin:0;background:transparent">
    <div style="width:${size}px;height:${size}px">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div>
    </body></html>`;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(html);
  return page.locator('div').screenshot({ omitBackground: true });
}

/** ICO container holding PNG images (supported by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

const out = (...parts) => {
  const file = path.join(root, ...parts);
  mkdirSync(path.dirname(file), { recursive: true });
  return file;
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  writeFileSync(out('src/app/icon.svg'), small);
  copyFileSync(path.join(brand, 'logo-mark.svg'), out('public/brand/logo-mark.svg'));
  copyFileSync(path.join(brand, 'logo-icon-small.svg'), out('public/brand/logo-icon-small.svg'));

  const favicons = [];
  for (const size of [16, 32, 48]) favicons.push({ size, png: await render(page, small, size) });
  writeFileSync(out('src/app/favicon.ico'), ico(favicons));

  writeFileSync(out('src/app/apple-icon.png'), await render(page, fullBleed(mark, 0.84), 180));
  writeFileSync(out('public/icons/icon-192.png'), await render(page, mark, 192));
  writeFileSync(out('public/icons/icon-512.png'), await render(page, mark, 512));
  writeFileSync(out('public/icons/maskable-512.png'), await render(page, fullBleed(mark, 0.72), 512));
  writeFileSync(
    out('public/brand/telegram-bot-photo-512.png'),
    await render(page, fullBleed(mark, 0.72), 512),
  );
  console.log('Icons written.');
} finally {
  await browser.close();
}
