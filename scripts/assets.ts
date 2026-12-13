// Renders the brand and Marketplace assets with headless Microsoft Edge / Chrome:
// - the key logo as the category icon (SVG) and the plugin icon (256/512 PNG)
// - the Marketplace app icon (288 PNG), thumbnail and gallery (1920×960 PNG),
//   drawn from the plugin's real key and dial images.
// Run: pnpm assets
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  keyGlyph,
  renderApprove,
  renderDialBars,
  renderDictate,
  renderGauge,
  renderStatus,
  renderStop,
} from '../src/render';

const OUT = path.resolve('marketplace');
const PLUGIN_IMGS = path.resolve('com.petter.turnkey.sdPlugin', 'imgs', 'plugin');
const ACCENT = '#38BDF8';

// ---- Brand: the key logo ----------------------------------------------------------

/** Full-bleed square icon: the key on a dark background. */
const brandIcon = (size: number) => {
  const glyph = 19; // how much of the icon the 24-unit glyph grid fills, in 24ths
  const scale = (size * glyph) / 24 / 24;
  const offset = (size - 24 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1B2330"/><stop offset="1" stop-color="#0E1116"/></linearGradient></defs>
    <rect width="${size}" height="${size}" fill="url(#bg)"/>
    <g transform="translate(${offset} ${offset}) scale(${scale})">${keyGlyph('#FFFFFF', ACCENT)}</g>
  </svg>`;
};

fs.writeFileSync(
  path.join(PLUGIN_IMGS, 'category-icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24">${keyGlyph('#FFFFFF')}</svg>\n`
);

/** Square PNGs rendered from SVG: [file, size]. */
const icons: [string, number][] = [
  [path.join(PLUGIN_IMGS, 'icon.png'), 256],
  [path.join(PLUGIN_IMGS, 'icon@2x.png'), 512],
  [path.join(OUT, 'app-icon.png'), 288],
];
const W = 1920;
const H = 960;

// ---- Keys, drawn by the plugin itself ------------------------------------------

const keys = {
  status: renderStatus({ title: 'Fix login redirect', state: 'working', label: 'Working', detail: '3:12', badge: 2 }),
  approve: renderApprove({ kind: 'pending', title: 'Add dark mode', request: 'pnpm test', count: 1, hint: 'hold: decline' }),
  stop: renderStop({ kind: 'running', title: 'Refactor billing', elapsed: '8:40', count: 1 }),
  usage: renderGauge({ title: 'Claude · Session', remainingPercent: 64, detail: 'resets 2h 14m' }),
  context: renderGauge({ title: 'Fix login redirect', remainingPercent: 85, detail: '150k / 1M' }),
  dictate: renderDictate({ kind: 'listening' }),
};

const statusStates = [
  renderStatus({ title: 'Fix login redirect', state: 'working', label: 'Working', detail: '3:12' }),
  renderStatus({ title: 'Add dark mode', state: 'approval', label: 'Approve', detail: 'web-app' }),
  renderStatus({ title: 'Plan the API', state: 'input', label: 'Input', detail: 'api-server' }),
  renderStatus({ title: 'Upgrade deps', state: 'failed', label: 'Failed', detail: 'Process exited 1' }),
  renderStatus({ title: 'Write tests', state: 'completed', label: 'Done', detail: 'web-app' }),
  renderStatus({ title: 'Release notes', state: 'idle', label: 'Idle', detail: 'docs' }),
];

// ---- Page templates ---------------------------------------------------------------

const css = `
  * { box-sizing: border-box; margin: 0; }
  html, body { width: ${W}px; height: ${H}px; overflow: hidden; }
  body {
    background: radial-gradient(1200px 700px at 78% 30%, #1B2330 0%, #0E1116 60%, #0A0C10 100%);
    color: #F3F5F7;
    font-family: 'Segoe UI', -apple-system, Helvetica, Arial, sans-serif;
  }
  .page { position: absolute; inset: 0; padding: 88px 112px; display: flex; flex-direction: column; }
  h1 { font-size: 72px; font-weight: 700; letter-spacing: -1px; line-height: 1.05; }
  .sub { margin-top: 20px; font-size: 32px; color: #A7AFBA; max-width: 1400px; line-height: 1.35; }
  .stage { flex: 1; display: flex; align-items: flex-start; padding-top: 120px; justify-content: center; gap: 48px; }
  .key { width: 216px; height: 216px; border-radius: 30px; overflow: hidden; display: block;
         box-shadow: 0 0 0 3px #232933, 0 24px 48px rgba(0,0,0,.55); }
  .key img { width: 100%; height: 100%; display: block; }
  figure { display: flex; flex-direction: column; align-items: center; gap: 22px; }
  figcaption { font-size: 26px; font-weight: 600; color: #E6E9ED; text-align: center; }
  figcaption small { display: block; margin-top: 6px; font-size: 21px; font-weight: 400; color: #8E97A3; max-width: 250px; line-height: 1.3; }
  .arrow { font-size: 64px; color: #4B5563; margin: 64px 4px 0; }
  .group { display: flex; align-items: flex-start; gap: 28px; }
  .divider { width: 2px; height: 216px; margin: 0 24px; background: #232933; }
`;

const key = (src: string, size = 216) =>
  `<div class="key" style="width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.14)}px"><img src="${src}"></div>`;

const fig = (src: string, caption: string, detail = '') =>
  `<figure>${key(src)}<figcaption>${caption}${detail ? `<small>${detail}</small>` : ''}</figcaption></figure>`;

const page = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;

const appIcon = `data:image/svg+xml;base64,${Buffer.from(brandIcon(288)).toString('base64')}`;

const pages: Record<string, string> = {
  thumbnail: page(`
    <div class="page" style="flex-direction:row;align-items:center;gap:96px">
      <div style="flex:0 0 760px">
        <img src="${appIcon}" style="width:144px;height:144px;border-radius:32px;box-shadow:0 0 0 3px #232933">
        <h1 style="margin-top:44px;font-size:96px">Turnkey</h1>
        <p class="sub" style="font-size:38px">Watch, approve and stop your T3 Code agents right from Stream Deck.</p>
        <p class="sub" style="font-size:24px;margin-top:28px;color:#7D8692">Unofficial plugin. Not affiliated with T3 Tools.</p>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,236px);gap:28px">
        ${[keys.status, keys.approve, keys.stop, keys.usage, keys.context, keys.dictate].map((k) => key(k, 236)).join('')}
      </div>
    </div>`),

  'gallery-1': page(`
    <div class="page">
      <h1>Six keys for your coding agents</h1>
      <p class="sub">Every key updates live from the T3 Code app running on your computer.</p>
      <div class="stage" style="gap:36px">
        ${fig(keys.status, 'Thread Status', 'Press to open the thread')}
        ${fig(keys.approve, 'Approve', 'Press to approve, hold to decline')}
        ${fig(keys.stop, 'Stop', 'Stops the running turn')}
        ${fig(keys.usage, 'Usage Limits', 'Session and weekly limits left')}
        ${fig(keys.context, 'Context Window', 'How much context is left')}
        ${fig(keys.dictate, 'Push to Talk', 'Hold to dictate')}
      </div>
    </div>`),

  'gallery-2': page(`
    <div class="page">
      <h1>Know what every thread is doing</h1>
      <p class="sub">Thread Status shows the same status as the T3 Code sidebar. Follow one thread, or let Automatic pick the one that needs you most.</p>
      <div class="stage" style="gap:36px">
        ${fig(statusStates[0], 'Working', 'With elapsed time')}
        ${fig(statusStates[1], 'Approval', 'Waiting on you')}
        ${fig(statusStates[2], 'Input', 'A question to answer')}
        ${fig(statusStates[3], 'Failed')}
        ${fig(statusStates[4], 'Done')}
        ${fig(statusStates[5], 'Idle')}
      </div>
    </div>`),

  'gallery-3': page(`
    <div class="page">
      <h1>Act without switching windows</h1>
      <p class="sub">Approve a command, stop a runaway turn, or dictate your next prompt with one key.</p>
      <div class="stage" style="gap:0">
        <div class="group">
          ${fig(keys.approve, 'Waiting', 'Lights up for approval')}
          <div class="arrow">→</div>
          ${fig(renderApprove({ kind: 'sent', decision: 'approved' }), 'Approved', 'Press once')}
        </div>
        <div class="divider"></div>
        <div class="group">
          ${fig(keys.stop, 'Running', 'Red while a turn runs')}
          <div class="arrow">→</div>
          ${fig(renderStop({ kind: 'stopping' }), 'Stopping', 'Press to stop')}
        </div>
        <div class="divider"></div>
        <div class="group">
          ${fig(renderDictate({ kind: 'idle', hint: 'Hold to talk' }), 'Push to Talk', 'Hold the key and speak')}
          ${fig(keys.dictate, 'Listening', 'Release to finish')}
        </div>
      </div>
    </div>`),

  'gallery-4': page(`
    <div class="page">
      <h1>Never get surprised by a limit</h1>
      <p class="sub">See how much of your Claude and Codex limits and each thread's context window is left. On Stream Deck +, the touch strip shows every window at once.</p>
      <div class="stage" style="gap:40px">
        ${fig(keys.usage, 'Plenty left', 'Green above 30%')}
        ${fig(renderGauge({ title: 'Codex · Weekly', remainingPercent: 22, detail: 'resets 3d 4h' }), 'Running low', 'Amber at 30%, red at 10%')}
        ${fig(keys.context, 'Context Window', 'Per thread')}
        <div class="divider" style="margin:0 12px"></div>
        <figure>
          <div class="key" style="width:540px;height:270px;border-radius:22px"><img src="${renderDialBars('Claude', [
            { label: 'Session', remainingPercent: 64, detail: '2h 14m' },
            { label: 'Weekly', remainingPercent: 22, detail: '4d 2h' },
          ])}"></div>
          <figcaption>Stream Deck + touch strip<small style="max-width:none">Turn the dial to switch provider, press to refresh</small></figcaption>
        </figure>
      </div>
    </div>`),
};

// ---- Screenshot with a headless Chromium browser ----------------------------------

function findBrowser(): string {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ];
  const found = candidates.find((c) => c && fs.existsSync(c));
  if (!found) throw new Error('No Chrome or Edge found; set CHROME_PATH');
  return found;
}

const browser = findBrowser();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-assets-'));

function screenshot(name: string, html: string, out: string, width: number, height: number): void {
  const file = path.join(tmp, `${name}.html`);
  fs.writeFileSync(file, html);
  execFileSync(browser, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--user-data-dir=${path.join(tmp, 'profile')}`,
    `--window-size=${width},${height}`,
    `--screenshot=${out}`,
    pathToFileURL(file).href,
  ], { stdio: 'ignore' });
  console.log(`wrote ${path.relative(process.cwd(), out)}`);
}

for (const [out, size] of icons) {
  const html = `<!doctype html><html><head><style>html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden}svg{display:block}</style></head><body>${brandIcon(size)}</body></html>`;
  screenshot(path.basename(out, '.png'), html, out, size, size);
}
for (const [name, html] of Object.entries(pages)) {
  screenshot(name, html, path.join(OUT, `${name}.png`), W, H);
}
fs.rmSync(tmp, { recursive: true, force: true });
