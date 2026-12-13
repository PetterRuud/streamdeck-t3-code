// Writes the plugin's static SVG icons (action list icons + default key images).
// Run: node scripts/icons.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..', 'com.petter.t3code.sdPlugin', 'imgs');
const BG = '#111418';

/** 24×24 glyphs, white on transparent. */
const glyphs = {
  status:
    '<circle cx="12" cy="12" r="4.2" fill="#FFFFFF"/><circle cx="12" cy="12" r="8.5" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-opacity="0.55"/>',
  approve:
    '<rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="#FFFFFF" stroke-width="1.8"/><path d="M7.5 12.3 l3 3 l6 -6.6" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="3" fill="#FFFFFF"/>',
  usage:
    '<circle cx="12" cy="12" r="8" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-opacity="0.35"/><path d="M12 4 a8 8 0 1 1 -7.6 10.5" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>',
  context:
    '<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="#FFFFFF" stroke-width="1.8"/><path d="M8 9 h8 M8 12 h8 M8 15 h5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>',
  dictate:
    '<rect x="9" y="3" width="6" height="11" rx="3" fill="#FFFFFF"/><path d="M6 11.5 a6 6 0 0 0 12 0" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/><path d="M12 17.5 v3" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>',
};

const logo =
  '<rect x="2" y="2" width="20" height="20" rx="5" fill="none" stroke="#FFFFFF" stroke-width="1.8"/><text x="12" y="16.2" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="bold" fill="#FFFFFF" text-anchor="middle">T3</text>';

const icon = (glyph, size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${glyph}</svg>\n`;
const key = (glyph) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${BG}"/><g transform="translate(36 36) scale(3)">${glyph}</g></svg>\n`;

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

for (const [name, glyph] of Object.entries(glyphs)) {
  write(path.join(root, 'actions', name, 'icon.svg'), icon(glyph, 20));
  write(path.join(root, 'actions', name, 'key.svg'), key(glyph));
}
write(path.join(root, 'plugin', 'category-icon.svg'), icon(logo, 28));
