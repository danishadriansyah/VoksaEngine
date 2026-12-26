import JSZip from 'jszip';
import { BUILTIN_TILE_PALETTE } from './tilePalette';
import type { VoksaProject } from '../types/project';

export interface StandaloneExportOptions {
  title?: string;
  showRestartButton?: boolean;
  showControlsBar?: boolean;
  /** Embed Three.js ESM + GLTFLoader locally inside the .zip (zero CDN, 100% offline). Defaults to true. */
  offlineBundle?: boolean;
  /** Include PWA manifest.webmanifest + offline Service Worker (sw.js). Defaults to true. */
  includePwaManifest?: boolean;
}

export interface DesktopExportOptions {
  title?: string;
  appId?: string;
  windowWidth?: number;
  windowHeight?: number;
  startFullscreen?: boolean;
  showRestartButton?: boolean;
  showControlsBar?: boolean;
}

export type AndroidOrientation = 'landscape' | 'portrait' | 'unspecified';

export interface AndroidExportOptions {
  title?: string;
  appId?: string;
  versionName?: string;
  versionCode?: number;
  orientation?: AndroidOrientation;
  showRestartButton?: boolean;
  showControlsBar?: boolean;
}

export function generatePwaServiceWorkerJs(
  project: VoksaProject,
  offlineBundle = true
): string {
  const cacheName = `voksa-${sanitizeZipName(project.name)}-v1`;
  const precacheFiles = [
    './',
    './index.html',
    './runtime.js',
    './game-data.js',
    './manifest.webmanifest',
    ...(offlineBundle
      ? [
          './vendor/three.module.js',
          './vendor/three.core.js',
          './vendor/addons/loaders/GLTFLoader.js',
          './vendor/addons/utils/BufferGeometryUtils.js',
        ]
      : []),
  ];

  return `// Voksa Engine Offline PWA Service Worker
const CACHE_NAME = ${JSON.stringify(cacheName)};
const ASSETS = ${JSON.stringify(precacheFiles, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
`;
}

export function generatePwaManifestJson(
  project: VoksaProject,
  options: StandaloneExportOptions = {}
): string {
  const title = (options.title?.trim() || project.name || 'Voksa Game').slice(0, 64);
  return JSON.stringify(
    {
      name: title,
      short_name: title.slice(0, 18),
      start_url: './index.html',
      display: 'standalone',
      orientation: 'landscape',
      background_color: '#0d0e13',
      theme_color: '#e07a42',
      description: `Standalone HTML5 game exported from Voksa Engine (${project.name}).`,
    },
    null,
    2
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeZipName(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'voksa_game'
  );
}

export function generateStandaloneIndexHtml(
  project: VoksaProject,
  options: StandaloneExportOptions = {}
): string {
  const title = escapeHtml(options.title?.trim() || project.name || 'Voksa Game');
  const showRestart = options.showRestartButton !== false;
  const showControls = options.showControlsBar !== false;
  const offline = options.offlineBundle !== false;
  const includeManifest = options.includePwaManifest !== false;

  const importMapJson = offline
    ? `{
    "imports": {
      "three": "./vendor/three.module.js",
      "three/addons/": "./vendor/addons/"
    }
  }`
    : `{
    "imports": {
      "three": "https://unpkg.com/three@0.174.0/build/three.module.js",
      "three/addons/": "https://unpkg.com/three@0.174.0/examples/jsm/"
    }
  }`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#e07a42" />
  ${includeManifest ? '<link rel="manifest" href="./manifest.webmanifest" />' : ''}
  <title>${title}</title>
  <script type="importmap">
  ${importMapJson}
  </script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #0d0e13; color: #e3e2e8; font-family: system-ui, -apple-system, sans-serif; user-select: none; }
    #stage { position: fixed; inset: 0; }
    #stage canvas { width: 100%; height: 100%; display: block; }
    #vignette { position: fixed; inset: 0; pointer-events: none; z-index: 6; opacity: 0; transition: opacity 200ms ease; }
    #hud { position: fixed; inset: 0; pointer-events: none; z-index: 10; }
    .hud-pos { position: absolute; }
    .panel { background: rgba(18,19,24,0.88); border: 1px solid #2f3035; border-radius: 8px; padding: 8px 12px; backdrop-filter: blur(6px); }
    .hp-wrap { min-width: 190px; }
    .hp-row { display: flex; justify-content: space-between; font: 700 11px ui-monospace, monospace; margin-bottom: 5px; }
    .hp-track { height: 8px; background: #0d0e13; border: 1px solid #2f3035; border-radius: 99px; overflow: hidden; }
    .hp-fill { height: 100%; background: #4ade80; transition: width 160ms ease; }
    .score-val { font: 700 13px ui-monospace, monospace; color: #ffb692; }
    #top-controls { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; pointer-events: auto; z-index: 15; }
    .btn { background: #1e1f24; color: #e3e2e8; border: 1px solid #3f4149; border-radius: 6px; padding: 5px 10px; font: 600 11px ui-monospace, monospace; cursor: pointer; }
    .btn:hover { background: #e07a42; color: #1a0a00; border-color: #ffb692; }
    .hud-bottom { position: absolute; left: 0; right: 0; bottom: 12px; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 0 14px; }
    #prompt { display: none; padding: 6px 14px; border-radius: 99px; background: rgba(0,78,90,0.95); border: 1px solid #5cd6ed; font: 600 12px ui-monospace, monospace; color: #fff; }
    #dialogue { display: none; width: min(600px, 94vw); background: rgba(18,19,24,0.96); border: 2px solid #e07a42; border-radius: 10px; padding: 14px; pointer-events: auto; }
    #dlg-speaker { font: 700 12px system-ui, sans-serif; text-transform: uppercase; letter-spacing: 0.08em; color: #ffb692; margin-bottom: 6px; }
    #dlg-text { font-size: 13px; line-height: 1.5; min-height: 36px; color: #e3e2e8; }
    #dlg-choices { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    #controls { font: 500 11px ui-monospace, monospace; color: #b4b3bc; background: rgba(18,19,24,0.8); border: 1px solid #2f3035; padding: 4px 10px; border-radius: 6px; }
    #banner { display: none; background: rgba(61,45,37,0.92); border: 1px solid #e07a42; color: #ffb692; padding: 6px 14px; border-radius: 6px; font: 700 12px system-ui, sans-serif; white-space: nowrap; }
    #custom-hud { position: absolute; inset: 0; pointer-events: none; }
    .custom-widget { position: absolute; padding: 4px 10px; border-radius: 6px; border: 1px solid #3f4149; font: 700 11px ui-monospace, monospace; white-space: nowrap; }
    #gameover { display: none; position: fixed; inset: 0; background: rgba(10,11,16,0.84); backdrop-filter: blur(4px); z-index: 30; align-items: center; justify-content: center; pointer-events: auto; }
    #gameover-card { background: #1a1b20; border: 2px solid #e07a42; border-radius: 12px; padding: 24px; text-align: center; width: min(360px, 90vw); }
    #gameover-title { font: 800 22px system-ui, sans-serif; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 8px; }
    #gameover-sub { font-size: 13px; color: #b4b3bc; margin-bottom: 14px; }
    #hotbar { display: none; position: absolute; bottom: 42px; left: 50%; transform: translateX(-50%); gap: 6px; padding: 6px 8px; border-radius: 8px; background: rgba(18,19,24,0.9); border: 1px solid #2f3035; pointer-events: auto; z-index: 15; }
    .hb-slot { min-width: 48px; padding: 5px 6px; border-radius: 6px; background: #1a1b20; border: 1px solid #2f3035; color: #e3e2e8; font: 600 10px ui-monospace, monospace; cursor: pointer; text-align: center; }
    .hb-slot.active { background: #3d2d25; border-color: #e07a42; color: #ffb692; }
    #touch-pad { display: none; position: fixed; left: 14px; right: 14px; bottom: 52px; justify-content: space-between; align-items: flex-end; pointer-events: none; z-index: 20; }
    .touch-grid { display: grid; grid-template-columns: repeat(3, 44px); gap: 4px; pointer-events: auto; }
    .touch-act { display: grid; grid-template-columns: repeat(2, 50px); gap: 8px; pointer-events: auto; }
    .tbtn { height: 44px; border-radius: 8px; background: rgba(18,19,24,0.85); border: 1px solid #3f4149; color: #e3e2e8; font: 700 11px ui-monospace, monospace; touch-action: none; }
    .tbtn.round { height: 50px; border-radius: 99px; border-color: #e07a42; color: #ffb692; }
    .tbtn.jump { background: rgba(224,122,66,0.92); color: #1a0a00; }
  </style>
</head>
<body>
  <div id="stage"></div>
  <div id="vignette"></div>
  <div id="lb-top" style="position:fixed;top:0;left:0;right:0;height:0;background:#000;z-index:25;pointer-events:none;transition:height 0.3s ease;"></div>
  <div id="lb-bot" style="position:fixed;bottom:0;left:0;right:0;height:0;background:#000;z-index:25;pointer-events:none;transition:height 0.3s ease;"></div>
  <div id="scene-fade" style="position:fixed;inset:0;background:#0d0e13;opacity:0;pointer-events:none;z-index:45;transition:opacity 0.22s ease;"></div>
  <div id="gameover">
    <div id="gameover-card">
      <div id="gameover-title"></div>
      <div id="gameover-sub"></div>
      <button id="btn-retry-end" class="btn" style="background:#e07a42;color:#1a0a00;border-color:#ffb692;padding:8px 18px;" type="button">Play Again</button>
    </div>
  </div>
  <div id="hud">
    <div id="hp-panel" class="panel hp-wrap hud-pos" style="left:2%;top:2.5%;">
      <div class="hp-row"><span id="hp-label">HP</span><span id="hp-nums">100 / 100</span></div>
      <div class="hp-track"><div id="hp-fill" class="hp-fill" style="width:100%"></div></div>
    </div>
    <div id="banner" class="hud-pos" style="left:50%;top:2.5%;"></div>
    <div id="score-panel" class="panel hud-pos" style="left:78%;top:2.5%;"><span id="score-label" style="font:600 11px ui-monospace,monospace;color:#76767d;margin-right:6px;">SCORE</span><span id="score-val" class="score-val">0</span></div>
    <div id="custom-hud"></div>
    <canvas id="minimap" width="120" height="86" style="display:none;position:absolute;top:52px;right:12px;border-radius:6px;background:rgba(13,14,19,0.9);border:1px solid rgba(92,214,237,0.6);z-index:22;pointer-events:none;"></canvas>
    <div id="touch-pad">
      <div class="touch-grid">
        <div></div><button class="tbtn" data-key="KeyW" type="button">▲</button><div></div>
        <button class="tbtn" data-key="KeyA" type="button">◀</button><button class="tbtn" data-key="KeyS" type="button">▼</button><button class="tbtn" data-key="KeyD" type="button">▶</button>
      </div>
      <div class="touch-act">
        <button class="tbtn round" data-key="ShiftLeft" type="button">DASH</button>
        <button class="tbtn round" data-key="KeyE" type="button">ACT</button>
        <button class="tbtn round" data-key="KeyK" type="button">BOLT</button>
        <button class="tbtn round" data-key="KeyJ" type="button">ATK</button>
        <button class="tbtn round jump" data-key="Space" type="button">JUMP</button>
      </div>
    </div>
    <div id="hotbar"></div>
    <div id="top-controls">
      <button id="btn-lang" class="btn" style="display:none;" type="button">EN</button>
      <button id="btn-mute" class="btn" type="button">SFX: ON</button>
      ${showRestart ? '<button id="btn-restart" class="btn" type="button">Restart</button>' : ''}
    </div>
    <div class="hud-bottom">
      <div id="prompt"></div>
      <div id="dialogue">
        <div id="dlg-speaker"></div>
        <div id="dlg-text"></div>
        <div id="dlg-choices"></div>
      </div>
      ${showControls ? '<div id="controls">WASD: Move · Space: Jump · Shift: Dash · J: Slash · K: Bolt · E: Talk/Portal · Powered by Voksa Engine</div>' : ''}
    </div>
  </div>
  <script src="./game-data.js"></script>
  <script type="module" src="./runtime.js"></script>
  ${
    includeManifest
      ? `<script>
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
    }
  </script>`
      : ''
  }
</body>
</html>
`;
}

export function generateStandaloneRuntimeJs(): string {
  const paletteJson = JSON.stringify(BUILTIN_TILE_PALETTE);
  return `// Voksa Engine Standalone HTML5 Game Runtime (itch.io / Netlify ready)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BUILTIN_TILES = ${paletteJson};
const DEG2RAD = Math.PI / 180;
const EPS = 0.0005;

function cloneProject(p) { return JSON.parse(JSON.stringify(p)); }
function getActiveScene(p) { return p.scenes.find((s) => s.id === p.activeSceneId) || p.scenes[0]; }
function parseTileKey(k) {
  const pts = k.split(',').map(Number);
  return pts.length >= 2 && pts.every(Number.isFinite) ? [Math.trunc(pts[0]), Math.trunc(pts[1]), Math.trunc(pts[2] || 0)] : null;
}

class RetroAudio {
  constructor(settings) {
    this.ctx = null;
    this.els = new Set();
    this.settings = Object.assign({ masterVolume: 0.85, bgmVolume: 0.55, sfxVolume: 0.8, muted: false, retroSfxEnabled: true }, settings || {});
  }
  vol(base, ch) {
    if (this.settings.muted) return 0;
    return Math.max(0, Math.min(1, base * (ch === 'bgm' ? this.settings.bgmVolume : this.settings.sfxVolume) * this.settings.masterVolume));
  }
  playClip(dataUrl, opts = {}) {
    const a = new Audio(dataUrl);
    a.loop = Boolean(opts.loop);
    a.volume = this.vol(opts.volume ?? 0.8, opts.channel || 'sfx');
    this.els.add(a);
    a.addEventListener('ended', () => { if (!a.loop) this.els.delete(a); });
    a.play().catch(() => this.els.delete(a));
  }
  playSfx(kind) {
    if (this.settings.muted || !this.settings.retroSfxEnabled) return;
    const g = this.vol(0.32, 'sfx');
    if (g <= 0.001) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) this.ctx = new AC();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const now = this.ctx.currentTime;
    const tone = (type, f0, f1, off, dur, scale = 1) => {
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, now + off);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + off + dur);
      gn.gain.setValueAtTime(g * scale, now + off);
      gn.gain.exponentialRampToValueAtTime(0.001, now + off + dur);
      o.connect(gn).connect(this.ctx.destination);
      o.start(now + off); o.stop(now + off + dur + 0.01);
    };
    if (kind === 'jump') tone('square', 220, 560, 0, 0.11, 0.7);
    else if (kind === 'attack') tone('sawtooth', 460, 120, 0, 0.09, 0.8);
    else if (kind === 'coin') { tone('square', 987, 987, 0, 0.06, 0.65); tone('square', 1318, 1318, 0.06, 0.12, 0.65); }
    else if (kind === 'checkpoint') { tone('triangle', 523, 523, 0, 0.08, 0.85); tone('triangle', 659, 659, 0.08, 0.08, 0.85); tone('triangle', 784, 1046, 0.16, 0.16, 0.9); }
    else if (kind === 'explosion') tone('sawtooth', 160, 40, 0, 0.24, 1.0);
    else if (kind === 'dialogue') tone('square', 520, 480, 0, 0.035, 0.35);
  }
  stopAll() { for (const a of this.els) { a.pause(); a.currentTime = 0; } this.els.clear(); }
}

function stripTs(src) {
  return src
    .replace(/\\b(?:export\\s+)?interface\\s+\\w+[^{]*\\{[^}]*\\}/gm, '')
    .replace(/\\b(?:export\\s+)?type\\s+\\w+\\s*=\\s*[^;\\n]+;?/gm, '')
    .replace(/\\bexport\\s+(async\\s+)?function\\s+/g, '$1function ')
    .replace(/\\bexport\\s+(const|let|var)\\s+/g, '$1 ')
    .replace(/(\\bfunction\\s+\\w+\\s*\\([^)]*\\))\\s*:\\s*[A-Za-z0-9_<>\\[\\]|&\\s.?]+(?=\\s*\\{)/g, '$1')
    .replace(/(\\bfunction\\s+\\w+\\s*\\()([^)]*)(\\))/g, (_, o, p, c) => o + p.split(',').map((x) => x.replace(/(\\??)\\s*:\\s*[A-Za-z0-9_<>\\[\\]|&\\s.?]+(?=$|\\s*=)/, '')).join(',') + c)
    .replace(/\\b(const|let|var)\\s+(\\w+)\\s*:\\s*[A-Za-z0-9_<>\\[\\]|&\\s.?]+(?=\\s*=)/g, '$1 $2')
    .replace(/\\s+as\\s+[A-Za-z0-9_<>\\[\\]|.]+/g, '');
}

const animatedTileTexs = [];
function makeTileMat(tileId) {
  const def = BUILTIN_TILES.find((t) => t.id === tileId) || BUILTIN_TILES[0];
  const c = document.createElement('canvas'); c.width = 16; c.height = 16;
  const ctx = c.getContext('2d');
  if (def.pattern === 'ladder') {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = def.accentColor; ctx.fillRect(2, 0, 2, 16); ctx.fillRect(12, 0, 2, 16);
    ctx.fillStyle = def.trimColor; for (let y = 2; y < 16; y += 4) ctx.fillRect(3, y, 10, 2);
  } else {
    ctx.fillStyle = def.baseColor; ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = def.accentColor; ctx.fillRect(0, 2, 16, 3); ctx.fillRect(0, 9, 16, 3);
    ctx.fillStyle = def.trimColor; ctx.fillRect(2, 2, 5, 2); ctx.fillRect(9, 10, 5, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  if (def.animated) {
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    animatedTileTexs.push({ tex, sx: def.pattern === 'water' ? 0.35 : 0.22, sy: def.pattern === 'lava' ? 0.08 : 0 });
  }
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: def.pattern === 'ice' ? 0.18 : 0.82,
    metalness: def.pattern === 'copper' ? 0.35 : 0.08,
    emissive: def.pattern === 'lava' ? new THREE.Color('#c2410c') : def.pattern === 'bounce' ? new THREE.Color('#14532d') : new THREE.Color('#000000'),
    alphaTest: def.pattern === 'ladder' ? 0.4 : 0,
    transparent: def.pattern === 'water' || def.pattern === 'ladder',
    opacity: def.pattern === 'water' ? 0.72 : 1,
  });
}

function evalDayNight(hRaw) {
  const h = ((hRaw % 24) + 24) % 24;
  const stops = [
    [0, [11,14,28], [46,62,108], 0.36, [110,145,220], 0.35],
    [5.5, [34,28,52], [130,96,118], 0.52, [232,134,88], 0.75],
    [7.5, [86,118,168], [188,174,164], 0.76, [255,212,162], 1.35],
    [12.5, [108,158,214], [212,224,245], 0.92, [255,248,232], 1.65],
    [17.5, [92,62,86], [196,128,106], 0.68, [244,132,78], 1.15],
    [20, [22,22,42], [78,86,132], 0.44, [132,156,224], 0.48],
    [24, [11,14,28], [46,62,108], 0.36, [110,145,220], 0.35],
  ];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) if (h >= stops[i][0] && h <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
  const t = Math.max(0, Math.min(1, (h - a[0]) / Math.max(0.001, b[0] - a[0])));
  const lc = (x, y) => new THREE.Color((x[0]+(y[0]-x[0])*t)/255, (x[1]+(y[1]-x[1])*t)/255, (x[2]+(y[2]-x[2])*t)/255);
  return { sky: lc(a[1], b[1]), amb: lc(a[2], b[2]), ambI: a[3] + (b[3] - a[3]) * t, sun: lc(a[4], b[4]), sunI: a[5] + (b[5] - a[5]) * t, elev: ((h - 6) / 24) * Math.PI * 2 };
}

function bootGame(sourceProject) {
  const stage = document.getElementById('stage');
  stage.innerHTML = '';
  const project = cloneProject(sourceProject);
  const sceneData = getActiveScene(project);
  const hud = project.hud || { enabled: true, showHpBar: true, hpLabel: 'HP', hpCurrent: 100, hpMax: 100, hpColor: '#4ade80', showScore: true, scoreLabel: 'SCORE', scoreValue: 0, bannerText: '' };
  project.hud = hud;

  const pp = sceneData.postProcessing;
  const renderer = new THREE.WebGLRenderer({ antialias: !(pp && pp.enabled && pp.pixelateEnabled) });
  renderer.setPixelRatio(pp && pp.enabled && pp.pixelateEnabled ? Math.max(0.2, 1 / Math.max(1, pp.pixelSize || 3)) : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (pp && pp.enabled) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0 + (pp.bloomEnabled ? Math.min(0.45, (pp.bloomStrength || 0.35) * 0.28) : 0);
    const sat = Number.isFinite(pp.saturation) ? pp.saturation : 1.05;
    const con = Number.isFinite(pp.contrast) ? pp.contrast : 1.04;
    renderer.domElement.style.filter = 'saturate(' + sat + ') contrast(' + con + ')';
    if (pp.pixelateEnabled) renderer.domElement.style.imageRendering = 'pixelated';
    const vigEl = document.getElementById('vignette');
    if (vigEl) {
      if (pp.vignetteEnabled && pp.vignetteIntensity > 0) {
        vigEl.style.opacity = '1';
        vigEl.style.background = 'radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(5,6,10,' + Math.min(0.88, pp.vignetteIntensity) + ') 100%)';
      } else {
        vigEl.style.opacity = '0';
      }
    }
  }
  stage.appendChild(renderer.domElement);

  const threeScene = new THREE.Scene();
  threeScene.background = new THREE.Color(sceneData.backgroundColor || '#0f1118');
  if (sceneData.fogEnabled) threeScene.fog = new THREE.Fog(sceneData.fogColor || sceneData.backgroundColor, sceneData.fogNear ?? 12, sceneData.fogFar ?? 32);
  const ambientLightObj = new THREE.AmbientLight(sceneData.ambientLightColor || '#8d9ec4', sceneData.ambientLightIntensity ?? 0.68);
  threeScene.add(ambientLightObj);
  const glbMixers = [];

  const fallbackCam = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 200);
  fallbackCam.position.set(0, 3.5, 8.5);
  fallbackCam.lookAt(0, 0.5, 0);

  const audio = new RetroAudio(project.settings?.audioMixer);
  const gltfLoader = new GLTFLoader();
  const tileMats = new Map();
  const records = new Map();
  const simStates = new Map();
  const keysDown = new Set();
  const keysPressed = new Set();
  const DEFAULT_IMAP = {
    moveLeft: ['KeyA', 'ArrowLeft'], moveRight: ['KeyD', 'ArrowRight'],
    moveUp: ['KeyW', 'ArrowUp'], moveDown: ['KeyS', 'ArrowDown'],
    jump: ['Space'], dash: ['ShiftLeft', 'ShiftRight'],
    attack: ['KeyJ', 'Enter'], fire: ['KeyK'], interact: ['KeyE'],
    useItem: ['KeyQ', 'KeyU'], pause: ['Escape', 'KeyP'],
  };
  const customImap = project.settings?.inputMap || {};
  const getActionKeys = (name) => (Array.isArray(customImap[name]) && customImap[name].length > 0 ? customImap[name] : DEFAULT_IMAP[name] || []);
  const actDown = (name) => getActionKeys(name).some((k) => keysDown.has(k));
  const actPressed = (name) => getActionKeys(name).some((k) => keysPressed.has(k));
  let activeDialogue = null;
  let interactPrompt = null;
  let gameStatus = hud.showTitleScreen ? 'title' : 'playing';
  let mainCamObj = null;
  let hitstopMs = 0, timeScale = 1, shakeAmp = 0, shakeDur = 0, shakeRem = 0, shakePhase = 0;
  let lastShakeOff = [0, 0], camLookX = 0, activeCutscene = null;
  const tr = (raw) => {
    if (!raw || !String(raw).startsWith('@')) return raw || '';
    const key = String(raw).slice(1).trim(), loc = project.localization;
    const entry = loc?.entries?.find((e) => e.key === key);
    if (!entry) return raw;
    return (entry[loc.activeLocale || 'en'] || entry.en || raw);
  };
  const startCutscene = (qRaw) => {
    const q = String(qRaw || '').trim().toLowerCase();
    for (const e of Object.values(sceneData.entities)) {
      const cs = e.components.find((c) => c.type === 'CutsceneSequencer' && c.enabled && c.steps?.length);
      if (cs && (!q || e.id === qRaw || e.name.toLowerCase() === q || (cs.cutsceneName || '').toLowerCase() === q)) {
        activeCutscene = { ent: e, cs, idx: 0, el: 0, init: false, panStart: null };
        const lbT = document.getElementById('lb-top'), lbB = document.getElementById('lb-bot');
        if (cs.letterboxBars && lbT && lbB) { lbT.style.height = '44px'; lbB.style.height = '44px'; }
        return true;
      }
    }
    return false;
  };

  const triggerShake = (intensity = 0.3, durationMs = 220) => {
    const ni = Math.max(0.02, Math.min(3, intensity)), nd = Math.max(40, Math.min(3000, durationMs));
    if (ni >= shakeAmp || shakeRem <= 0) { shakeAmp = ni; shakeDur = nd; shakeRem = nd; }
  };
  const triggerHitstop = (ms = 50) => { hitstopMs = Math.max(hitstopMs, Math.max(0, Math.min(600, ms))); };
  const spatialAtten = (a, b, refD = 2.5, maxD = 14) => {
    const d = Math.hypot((a[0] || 0) - (b[0] || 0), (a[1] || 0) - (b[1] || 0), (a[2] || 0) - (b[2] || 0));
    if (d <= refD) return 1;
    if (d >= maxD) return 0;
    return Math.max(0, Math.min(1, 1 - (d - refD) / Math.max(0.01, maxD - refD)));
  };

  const getSim = (id) => {
    if (!simStates.has(id)) simStates.set(id, { vel: [0, 0, 0], kb: [0, 0], grounded: false, groundId: null, coyote: 0, jbuf: 0, wasJumpHeld: false, dashMs: 0, dashCd: 0, dashDir: [1, 0, 0], atk: 0, inv: 0, dir: 'right', origin: null, pdir: 1, animatorStateId: null, triggers: new Set() });
    return simStates.get(id);
  };

  const FX_MODES = { none: 0, outline: 1, dissolve: 2, water_sway: 3, hit_flash: 4, hologram: 5 };
  const FX_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
  const FX_FS = 'uniform sampler2D uMap; uniform vec2 uUvRepeat; uniform vec2 uUvOffset; uniform vec2 uTexSize; uniform vec3 uTint; uniform float uOpacity; uniform int uMode; uniform vec3 uFxColor; uniform float uIntensity; uniform float uSpeed; uniform float uThickness; uniform float uTime; varying vec2 vUv; float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } void main(){ vec2 lv=vUv; if(uMode==3){ lv.x=clamp(lv.x+sin(lv.y*14.0+uTime*uSpeed)*uIntensity*0.04,0.001,0.999); } vec2 auv=lv*uUvRepeat+uUvOffset; vec4 t=texture2D(uMap,auv); vec3 col=t.rgb*uTint; float a=t.a*uOpacity; if(uMode==1 && t.a<0.5){ vec2 st=(vec2(max(1.0,uThickness))/max(uTexSize,vec2(1.0)))*abs(uUvRepeat); float nb=max(max(texture2D(uMap,auv+vec2(st.x,0.0)).a,texture2D(uMap,auv-vec2(st.x,0.0)).a),max(texture2D(uMap,auv+vec2(0.0,st.y)).a,texture2D(uMap,auv-vec2(0.0,st.y)).a)); if(nb>=0.5){ gl_FragColor=vec4(uFxColor,uOpacity); return; } discard; } if(a<0.05) discard; if(uMode==2){ float n=h21(floor(lv*28.0)); if(n<uIntensity) discard; col=mix(col,uFxColor,smoothstep(uIntensity+0.14,uIntensity,n)); } if(uMode==4){ col=mix(col,uFxColor,clamp(uIntensity,0.0,1.0)); } if(uMode==5){ float sc=0.72+0.28*sin(lv.y*64.0-uTime*uSpeed*4.0); col=mix(col,uFxColor,0.55)*sc; a*=mix(0.95,0.55,clamp(uIntensity,0.0,1.0)); } gl_FragColor=vec4(col,a); }';
  const makeSpriteFxMat = (tex, fx, tint, opacity) => new THREE.ShaderMaterial({
    vertexShader: FX_VS, fragmentShader: FX_FS, transparent: true, side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: tex }, uUvRepeat: { value: new THREE.Vector2(1, 1) }, uUvOffset: { value: new THREE.Vector2(0, 0) },
      uTexSize: { value: new THREE.Vector2(tex.image?.width || 32, tex.image?.height || 32) },
      uTint: { value: new THREE.Color(tint || '#ffffff') }, uOpacity: { value: opacity ?? 1 },
      uMode: { value: FX_MODES[fx.preset] || 0 }, uFxColor: { value: new THREE.Color(fx.color || '#5cd6ed') },
      uIntensity: { value: fx.intensity ?? 0.65 }, uSpeed: { value: fx.speed ?? 2.5 },
      uThickness: { value: fx.thickness ?? 1.5 }, uTime: { value: 0 },
    },
  });

  const makeParallaxTex = (preset) => {
    const c = document.createElement('canvas'); c.width = 160; c.height = 96;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    if (preset === 'sanctum_pillars') {
      const g = ctx.createLinearGradient(0, 0, 0, 96); g.addColorStop(0, '#0d0f18'); g.addColorStop(0.6, '#151927'); g.addColorStop(1, '#23191d');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 160, 96);
      for (let i = 0; i < 4; i++) { const gx = i * 40 + 20; ctx.fillStyle = 'rgba(224,122,66,0.22)'; ctx.fillRect(gx - 8, 44, 16, 22); ctx.fillStyle = '#e07a42'; ctx.fillRect(gx - 2, 50, 4, 6); }
      for (let x = 0; x < 160; x += 40) { ctx.fillStyle = '#1b2030'; ctx.fillRect(x, 6, 12, 90); ctx.fillRect(x, 0, 40, 10); ctx.fillStyle = '#252c40'; ctx.fillRect(x + 2, 6, 3, 90); }
    } else if (preset === 'distant_mountains') {
      const g = ctx.createLinearGradient(0, 0, 0, 96); g.addColorStop(0, '#0c1020'); g.addColorStop(0.65, '#1b243b'); g.addColorStop(1, '#2c293d');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 160, 96);
      ctx.fillStyle = '#1d2640'; for (let x = 0; x < 160; x++) { const h = Math.floor(38 + Math.sin((x / 160) * Math.PI * 4) * 14); ctx.fillRect(x, h, 1, 96 - h); }
      ctx.fillStyle = '#131829'; for (let x = 0; x < 160; x++) { const h = Math.floor(54 + Math.sin(((x + 30) / 160) * Math.PI * 4) * 16); ctx.fillRect(x, h, 1, 96 - h); }
    } else if (preset === 'starfield') {
      ctx.fillStyle = '#090b13'; ctx.fillRect(0, 0, 160, 96);
      [[12,14],[34,22],[58,9],[82,31],[104,16],[128,25],[148,12],[20,48],[46,62],[72,44],[96,58],[118,42],[142,66]].forEach(([sx, sy], i) => {
        ctx.fillStyle = i % 3 === 0 ? '#5cd6ed' : i % 4 === 0 ? '#ffb692' : '#e3e2e8'; ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
      });
    } else {
      ctx.fillStyle = '#151722'; ctx.fillRect(0, 0, 160, 96); ctx.fillStyle = '#1f2333';
      for (let r = 0; r < 12; r++) for (let col = -1; col < 11; col++) ctx.fillRect(col * 16 + (r % 2) * 8 + 1, r * 8 + 1, 14, 6);
    }
    const tx = new THREE.CanvasTexture(c);
    tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestFilter; tx.generateMipmaps = false;
    tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = THREE.RepeatWrapping; tx.wrapT = THREE.ClampToEdgeWrapping; tx.needsUpdate = true;
    return tx;
  };

  const buildAutoNormalCanvas = (img) => {
    const w = img.naturalWidth || img.width || 1, h = img.naturalHeight || img.height || 1;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.drawImage(img, 0, 0);
    const src = ctx.getImageData(0, 0, w, h).data;
    const af = new Float32Array(w * h), hf = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) af[i] = src[i * 4 + 3] / 255;
    const sa = (x, y) => af[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = af[i]; if (a <= 0.005) continue;
      const p = i * 4, lum = (0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2]) / 255;
      const na = (sa(x-1,y-1)+sa(x,y-1)+sa(x+1,y-1)+sa(x-1,y)+a+sa(x+1,y)+sa(x-1,y+1)+sa(x,y+1)+sa(x+1,y+1))/9;
      hf[i] = a * (0.25 + 0.75 * (0.35 * lum + 0.65 * (0.42 * lum + 0.58 * na)));
    }
    const sh = (x, y) => hf[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
    const out = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4, a = src[p + 3];
      if (!a) { out.data[p] = 128; out.data[p+1] = 128; out.data[p+2] = 255; out.data[p+3] = 0; continue; }
      const dx = (sh(x+1,y-1)+2*sh(x+1,y)+sh(x+1,y+1)-(sh(x-1,y-1)+2*sh(x-1,y)+sh(x-1,y+1)))*0.25;
      const dy = (sh(x-1,y+1)+2*sh(x,y+1)+sh(x+1,y+1)-(sh(x-1,y-1)+2*sh(x,y-1)+sh(x+1,y-1)))*0.25;
      let nx = -dx * 1.8, ny = dy * 1.8, nz = 1.0, ln = Math.hypot(nx, ny, nz) || 1;
      out.data[p] = Math.round(((nx/ln)*0.5+0.5)*255); out.data[p+1] = Math.round(((ny/ln)*0.5+0.5)*255); out.data[p+2] = Math.round(((nz/ln)*0.5+0.5)*255); out.data[p+3] = a;
    }
    ctx.putImageData(out, 0, 0);
    return c;
  };

  for (const ent of Object.values(sceneData.entities)) {
    const group = new THREE.Group();
    group.position.set(...ent.transform.position);
    group.rotation.set(ent.transform.rotation[0] * DEG2RAD, ent.transform.rotation[1] * DEG2RAD, ent.transform.rotation[2] * DEG2RAD);
    group.scale.set(...ent.transform.scale);
    group.visible = ent.visible;
    const rec = { group, sprites: [], lights: [], particles: [], parallax: [] };
    records.set(ent.id, rec);

    const entShaderFx = ent.components.find((c) => c.type === 'ShaderEffect' && c.enabled && c.preset && c.preset !== 'none') || null;
    for (const c of ent.components) {
      if (!c.enabled) continue;
      if (c.type === 'SpriteRenderer') {
        const asset = c.assetId ? project.assets[c.assetId] : null;
        const ppu = Math.max(1, c.pixelsPerUnit || 32);
        const w = asset?.kind === 'spritesheet' ? asset.metadata.meta.tileWidth / ppu : 1;
        const h = asset?.kind === 'spritesheet' ? asset.metadata.meta.tileHeight / ppu : 1;
        const geom = new THREE.PlaneGeometry(w, h);
        if (c.pivotY === 'bottom') geom.translate(0, h / 2, 0);
        const useNorm = Boolean(c.lit && c.useNormalMap !== false && !entShaderFx);
        const ns = Math.max(0.05, c.normalScale ?? 1.2);
        const mat = c.lit
          ? new THREE.MeshStandardMaterial({
              color: c.tint || '#fff',
              roughness: useNorm ? 0.78 : 0.9,
              normalScale: new THREE.Vector2(c.flipX ? -ns : ns, c.flipY ? -ns : ns),
              alphaTest: 0.5,
              side: THREE.DoubleSide,
            })
          : new THREE.MeshBasicMaterial({ color: c.tint || '#fff', alphaTest: 0.5, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.castShadow = c.castShadow; mesh.receiveShadow = c.receiveShadow;
        group.add(mesh);
        const sp = { comp: c, asset, mesh, mat, fx: entShaderFx, tex: null, normTex: null, frame: c.currentFrame || 0, elapsed: 0, lastTag: c.activeTag };
        const attachNormal = (source) => {
          if (!useNorm || !sp.mat.isMeshStandardMaterial) return;
          const nt = new THREE.Texture(source);
          nt.magFilter = THREE.NearestFilter; nt.minFilter = THREE.NearestFilter; nt.generateMipmaps = false; nt.colorSpace = THREE.NoColorSpace; nt.needsUpdate = true;
          sp.normTex = nt; sp.mat.normalMap = nt; sp.mat.needsUpdate = true;
        };
        if (asset?.imageDataUrl) {
          const img = new Image();
          img.onload = () => {
            const tex = new THREE.Texture(img);
            tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
            sp.tex = tex;
            if (entShaderFx) {
              const fxMat = makeSpriteFxMat(tex, entShaderFx, c.tint, c.opacity);
              sp.mat.dispose(); sp.mat = fxMat; mesh.material = fxMat;
            } else {
              sp.mat.map = tex; sp.mat.needsUpdate = true;
            }
            mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
            if (useNorm && !asset.normalMapDataUrl) {
              try { attachNormal(buildAutoNormalCanvas(img)); } catch {}
            }
          };
          img.src = asset.imageDataUrl;
        }
        if (useNorm && asset?.normalMapDataUrl) {
          const nImg = new Image();
          nImg.onload = () => attachNormal(nImg);
          nImg.src = asset.normalMapDataUrl;
        }
        rec.sprites.push(sp);
      } else if (c.type === 'ParallaxLayer') {
        const g = new THREE.PlaneGeometry(Math.max(1, c.width || 34), Math.max(1, c.height || 12));
        const pm = new THREE.MeshBasicMaterial({ color: c.tint || '#ffffff', transparent: true, opacity: c.opacity ?? 0.9, depthWrite: false });
        const mesh = new THREE.Mesh(g, pm);
        mesh.position.z = c.depthZ ?? -5.5; mesh.renderOrder = -10;
        group.add(mesh);
        const pRec = { comp: c, mesh, tex: null, autoOff: 0 };
        const linked = c.assetId ? project.assets[c.assetId] : null;
        if (c.preset === 'custom_texture' && linked?.imageDataUrl) {
          const im = new Image();
          im.onload = () => {
            const tx = new THREE.Texture(im);
            tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestFilter; tx.generateMipmaps = false; tx.colorSpace = THREE.SRGBColorSpace;
            tx.wrapS = THREE.RepeatWrapping; tx.wrapT = THREE.ClampToEdgeWrapping; tx.repeat.set(Math.max(1, c.repeatX || 4), 1); tx.needsUpdate = true;
            pRec.tex = tx; pm.map = tx; pm.needsUpdate = true;
          };
          im.src = linked.imageDataUrl;
        } else {
          const tx = makeParallaxTex(c.preset || 'sanctum_pillars');
          tx.repeat.set(Math.max(1, c.repeatX || 4), 1);
          pRec.tex = tx; pm.map = tx; pm.needsUpdate = true;
        }
        rec.parallax.push(pRec);
      } else if (c.type === 'MeshRenderer') {
        if (c.source === 'asset' && c.assetId && project.assets[c.assetId]?.kind === 'model3d') {
          gltfLoader.load(project.assets[c.assetId].dataUrl, (gltf) => {
            gltf.scene.traverse((ch) => { if (ch.isMesh) { ch.castShadow = c.castShadow; ch.receiveShadow = c.receiveShadow; } });
            group.add(gltf.scene);
            if (gltf.animations && gltf.animations.length > 0) {
              const mixer = new THREE.AnimationMixer(gltf.scene);
              const q = (c.animationClip || '').trim().toLowerCase();
              const clip = (q ? gltf.animations.find((a) => a.name.toLowerCase() === q) || gltf.animations.find((a) => a.name.toLowerCase().includes(q)) : null) || gltf.animations[0];
              if (clip) {
                const act = mixer.clipAction(clip);
                act.setLoop(c.animationLoop !== false ? THREE.LoopRepeat : THREE.LoopOnce, c.animationLoop !== false ? Infinity : 1);
                act.clampWhenFinished = c.animationLoop === false;
                if (c.animationPlaying !== false) act.play();
              }
              glbMixers.push({ mixer, speed: c.animationSpeed ?? 1, playing: c.animationPlaying !== false });
            }
          });
        } else {
          const g = c.primitive === 'sphere' ? new THREE.SphereGeometry(0.5, 20, 16) : c.primitive === 'cylinder' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 18) : c.primitive === 'plane' ? new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) : new THREE.BoxGeometry(1, 1, 1);
          const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c.color || '#6e7385', roughness: c.roughness ?? 0.8, metalness: c.metalness ?? 0.1 }));
          m.castShadow = c.castShadow; m.receiveShadow = c.receiveShadow;
          group.add(m);
        }
      } else if (c.type === 'Tilemap') {
        const cell = Math.max(0.1, c.cellSize || 1);
        const depth = c.mode === '3d' ? cell : Math.min(0.45, cell * 0.45);
        const geom = new THREE.BoxGeometry(cell, cell, depth);
        const layers = Array.isArray(c.layers) && c.layers.length > 0 ? c.layers : [{ visible: true, collidable: true, zOffset: 0, opacity: 1, tiles: c.tiles || {} }];
        for (const layer of layers) {
          if (!layer.visible) continue;
          for (const [k, tid] of Object.entries(layer.tiles || {})) {
            const pts = parseTileKey(k); if (!pts || !tid) continue;
            if (!tileMats.has(tid)) tileMats.set(tid, makeTileMat(tid));
            const m = new THREE.Mesh(geom, tileMats.get(tid));
            m.position.set(pts[0] * cell, pts[1] * cell, pts[2] * cell + (layer.zOffset || 0));
            m.castShadow = layer.collidable !== false; m.receiveShadow = true;
            group.add(m);
          }
        }
      } else if (c.type === 'Light') {
        const l = c.lightType === 'directional' ? new THREE.DirectionalLight(c.color, c.intensity) : c.lightType === 'hemisphere' ? new THREE.HemisphereLight(c.color, '#181a24', c.intensity) : new THREE.PointLight(c.color, c.intensity, c.distance || 12);
        if (l.isDirectionalLight && c.castShadow) {
          l.castShadow = true; l.shadow.mapSize.set(2048, 2048);
          const d = 12; l.shadow.camera.left = -d; l.shadow.camera.right = d; l.shadow.camera.top = d; l.shadow.camera.bottom = -d;
        }
        group.add(l);
        rec.lights.push({ comp: c, light: l });
      } else if (c.type === 'Camera') {
        const aspect = window.innerWidth / window.innerHeight;
        const cam = c.projection === 'orthographic' ? new THREE.OrthographicCamera(-c.orthoSize * aspect, c.orthoSize * aspect, c.orthoSize, -c.orthoSize, c.near, c.far) : new THREE.PerspectiveCamera(c.fov || 45, aspect, c.near || 0.1, c.far || 120);
        group.add(cam);
        if (c.isMain) mainCamObj = cam;
      } else if (c.type === 'ParticleEmitter') {
        const maxP = 90;
        const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: c.startColor || '#ffb692' }), maxP);
        inst.frustumCulled = false;
        const dummy = new THREE.Object3D();
        const slots = Array.from({ length: maxP }, (_, idx) => { dummy.scale.set(0, 0, 0); dummy.updateMatrix(); inst.setMatrixAt(idx, dummy.matrix); return { active: false, age: 0, life: 1, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0 }; });
        group.add(inst);
        rec.particles.push({ comp: c, inst, slots, acc: 0, dummy });
      }
    }
  }

  for (const ent of Object.values(sceneData.entities)) {
    const rec = records.get(ent.id);
    const parent = ent.parentId && records.get(ent.parentId) ? records.get(ent.parentId).group : threeScene;
    parent.add(rec.group);
  }

  const spawnBurst = (entityId, count = 16) => {
    const rec = records.get(entityId);
    if (!rec) return;
    for (const p of rec.particles) {
      let n = 0;
      for (const s of p.slots) {
        if (s.active || n >= count) continue;
        const th = Math.random() * Math.PI * 2, ph = Math.random() * (p.comp.spread || 1.4), spd = (p.comp.speed || 2.5) * (0.6 + Math.random() * 0.7);
        s.active = true; s.age = 0; s.life = p.comp.lifetime || 0.6; s.px = 0; s.py = 0.1; s.pz = 0;
        s.vx = Math.sin(ph) * Math.cos(th) * spd; s.vy = Math.cos(ph) * spd; s.vz = Math.sin(ph) * Math.sin(th) * spd * 0.5;
        n++;
      }
    }
  };

  const renderHud = () => {
    const hpPanel = document.getElementById('hp-panel');
    const scorePanel = document.getElementById('score-panel');
    const hpPos = hud.hpPos || { x: 2, y: 12 };
    const scorePos = hud.scorePos || { x: 82, y: 12 };
    const bannerPos = hud.bannerPos || { x: 42, y: 12 };
    hpPanel.style.display = hud.enabled && hud.showHpBar ? 'block' : 'none';
    hpPanel.style.left = hpPos.x + '%'; hpPanel.style.top = hpPos.y + '%';
    scorePanel.style.display = hud.enabled && hud.showScore ? 'block' : 'none';
    scorePanel.style.left = scorePos.x + '%'; scorePanel.style.top = scorePos.y + '%';
    document.getElementById('hp-label').textContent = tr(hud.hpLabel || 'HP');
    document.getElementById('hp-nums').textContent = Math.round(hud.hpCurrent) + ' / ' + Math.round(hud.hpMax);
    document.getElementById('hp-fill').style.width = Math.max(0, Math.min(100, (hud.hpCurrent / Math.max(1, hud.hpMax)) * 100)) + '%';
    document.getElementById('hp-fill').style.backgroundColor = hud.hpColor || '#4ade80';
    document.getElementById('score-label').textContent = tr(hud.scoreLabel || 'SCORE');
    document.getElementById('score-val').textContent = String(hud.scoreValue || 0);
    const b = document.getElementById('banner');
    b.style.display = hud.bannerText ? 'block' : 'none'; b.textContent = tr(hud.bannerText || '');
    b.style.left = bannerPos.x + '%'; b.style.top = bannerPos.y + '%';
    const customBox = document.getElementById('custom-hud');
    if (customBox) {
      customBox.innerHTML = '';
      if (hud.enabled && Array.isArray(hud.customWidgets)) {
        for (const w of hud.customWidgets) {
          const el = document.createElement('div');
          el.className = 'custom-widget';
          el.textContent = w.text || '';
          el.style.left = (w.x ?? 4) + '%';
          el.style.top = (w.y ?? 14) + '%';
          el.style.color = w.color || '#ffb692';
          el.style.background = w.bgColor || 'rgba(18,19,24,0.88)';
          customBox.appendChild(el);
        }
      }
    }
    const pEl = document.getElementById('prompt');
    pEl.style.display = interactPrompt && !activeDialogue ? 'block' : 'none'; pEl.textContent = interactPrompt || '';
    const dEl = document.getElementById('dialogue');
    const goEl = document.getElementById('gameover');
    if (goEl) {
      if (gameStatus === 'playing') { goEl.style.display = 'none'; }
      else {
        goEl.style.display = 'flex';
        const gt = document.getElementById('gameover-title');
        const gs = document.getElementById('gameover-sub');
        const btnEnd = document.getElementById('btn-retry-end');
        if (gameStatus === 'paused') {
          gt.textContent = 'Paused'; gt.style.color = '#5cd6ed';
          gs.textContent = 'Press Esc or Resume to continue';
          if (btnEnd) { btnEnd.textContent = 'Resume'; btnEnd.onclick = () => { gameStatus = 'playing'; renderHud(); }; }
        } else if (gameStatus === 'title') {
          gt.textContent = project.name || 'Voksa Game'; gt.style.color = '#ffb692';
          gs.textContent = hud.titleSubtitle || 'Press Start to Play';
          if (btnEnd) { btnEnd.textContent = 'Start Game'; btnEnd.onclick = () => { gameStatus = 'playing'; renderHud(); }; }
        } else {
          gt.textContent = gameStatus === 'victory' ? 'Sanctum Cleared!' : 'Game Over';
          gt.style.color = gameStatus === 'victory' ? '#ffb692' : '#f87171';
          gs.textContent = 'Final ' + (hud.scoreLabel || 'SCORE') + ': ' + hud.scoreValue;
          if (btnEnd) { btnEnd.textContent = 'Play Again'; btnEnd.onclick = doRestart; }
        }
      }
    }
    const hbEl = document.getElementById('hotbar');
    if (hbEl) {
      if (hud.enabled && hud.showHotbar && Array.isArray(hud.hotbarSlots) && hud.hotbarSlots.length > 0 && gameStatus === 'playing') {
        hbEl.style.display = 'flex'; hbEl.innerHTML = '';
        hud.hotbarSlots.slice(0, 5).forEach((sl, idx) => {
          const btn = document.createElement('button');
          btn.className = 'hb-slot' + ((hud.activeHotbarIndex || 0) === idx ? ' active' : '');
          btn.textContent = (idx + 1) + ':' + sl.name.slice(0, 6) + ' x' + sl.count;
          btn.onclick = () => {
            if ((hud.activeHotbarIndex || 0) === idx && sl.count > 0) {
              if (sl.effect === 'heal') { hud.hpCurrent = Math.min(hud.hpMax, hud.hpCurrent + (sl.effectValue || 30)); sl.count -= 1; audio.playSfx('checkpoint'); }
              else if (sl.effect === 'score') { hud.scoreValue += (sl.effectValue || 50); sl.count -= 1; audio.playSfx('coin'); }
            } else hud.activeHotbarIndex = idx;
            renderHud();
          };
          hbEl.appendChild(btn);
        });
      } else { hbEl.style.display = 'none'; }
    }
    if (!activeDialogue) { dEl.style.display = 'none'; return; }
    dEl.style.display = 'block';
    document.getElementById('dlg-speaker').textContent = tr(activeDialogue.node.speaker);
    document.getElementById('dlg-text').textContent = tr(activeDialogue.node.text);
    const chBox = document.getElementById('dlg-choices'); chBox.innerHTML = '';
    if (activeDialogue.node.choices && activeDialogue.node.choices.length > 0) {
      for (const ch of activeDialogue.node.choices) {
        const btn = document.createElement('button'); btn.className = 'btn'; btn.textContent = tr(ch.label);
        btn.onclick = () => advanceDialogue(ch.id);
        chBox.appendChild(btn);
      }
    } else {
      const btn = document.createElement('button'); btn.className = 'btn'; btn.textContent = activeDialogue.node.nextNodeId ? 'Continue [Space]' : 'Finish [Space]';
      btn.onclick = () => advanceDialogue();
      chBox.appendChild(btn);
    }
  };

  const startDialogue = (assetId) => {
    const a = project.assets[assetId]; if (!a || a.kind !== 'dialogue') return;
    const node = a.nodes.find((n) => n.id === a.startNodeId) || a.nodes[0];
    if (!node) return;
    activeDialogue = { asset: a, node }; audio.playSfx('dialogue'); renderHud();
  };

  const advanceDialogue = (choiceId) => {
    if (!activeDialogue) return;
    let nextId = activeDialogue.node.nextNodeId;
    if (choiceId && activeDialogue.node.choices) {
      const ch = activeDialogue.node.choices.find((c) => c.id === choiceId);
      if (ch) {
        nextId = ch.nextNodeId;
        if (ch.scoreDelta) { hud.scoreValue += ch.scoreDelta; audio.playSfx('coin'); }
        if (ch.hpDelta) hud.hpCurrent = Math.max(0, Math.min(hud.hpMax, hud.hpCurrent + ch.hpDelta));
      }
    }
    const nextNode = nextId ? activeDialogue.asset.nodes.find((n) => n.id === nextId) : null;
    activeDialogue = nextNode ? { asset: activeDialogue.asset, node: nextNode } : null;
    if (activeDialogue) audio.playSfx('dialogue');
    renderHud();
  };

  const collectColliders = (excludeId) => {
    const solids = [], triggers = [];
    for (const ent of Object.values(sceneData.entities)) {
      if (!ent.visible || ent.id === excludeId) continue;
      const col = ent.components.find((c) => c.type === 'Collider' && c.enabled);
      if (col) {
        const [px, py, pz] = ent.transform.position;
        const [sx, sy, sz] = ent.transform.scale.map((v) => Math.abs(v || 1));
        const b = { id: ent.id, oneWay: Boolean(col.oneWay), slope: col.slope || 'none', minX: px + col.offset[0] * sx - (col.size[0] * sx) / 2, maxX: px + col.offset[0] * sx + (col.size[0] * sx) / 2, minY: py + col.offset[1] * sy - (col.size[1] * sy) / 2, maxY: py + col.offset[1] * sy + (col.size[1] * sy) / 2, minZ: pz + col.offset[2] * sz - (col.size[2] * sz) / 2, maxZ: pz + col.offset[2] * sz + (col.size[2] * sz) / 2 };
        (col.isTrigger ? triggers : solids).push(b);
      }
      const tm = ent.components.find((c) => c.type === 'Tilemap' && c.enabled && c.autoColliders !== false);
      if (tm) {
        const cell = tm.cellSize || 1, half = cell / 2, hz = tm.mode === '2d' ? Math.max(0.5, half) : half;
        const layers = Array.isArray(tm.layers) && tm.layers.length > 0 ? tm.layers : [{ visible: true, collidable: true, zOffset: 0, tiles: tm.tiles || {} }];
        for (const layer of layers) {
          if (!layer.visible || !layer.collidable) continue;
          for (const [k, tid] of Object.entries(layer.tiles || {})) {
            const pts = parseTileKey(k); if (!pts || !tid) continue;
            const cx = ent.transform.position[0] + pts[0] * cell, cy = ent.transform.position[1] + pts[1] * cell, cz = ent.transform.position[2] + pts[2] * cell + (layer.zOffset || 0);
            const tDef = BUILTIN_TILES.find((t) => t.id === tid) || BUILTIN_TILES[0];
            const tb = { id: ent.id, oneWay: false, slope: 'none', tileBehavior: tDef.behavior || 'solid', tileDamage: tDef.damagePerTouch || 0, tileBounce: tDef.bounceVelocity || 0, minX: cx - half, maxX: cx + half, minY: cy - half, maxY: cy + half, minZ: cz - hz, maxZ: cz + hz };
            (tDef.solid === false ? triggers : solids).push(tb);
          }
        }
      }
    }
    return { solids, triggers };
  };

  const overlaps = (a, b) => a.minX < b.maxX - EPS && a.maxX > b.minX + EPS && a.minY < b.maxY - EPS && a.maxY > b.minY + EPS && a.minZ < b.maxZ - EPS && a.maxZ > b.minZ + EPS;

  const raycastSolids = (origin, dir, maxDist = 30, excludeIds = []) => {
    const len = Math.hypot(dir[0], dir[1], dir[2] || 0);
    if (len < 1e-6) return null;
    const dx = dir[0] / len, dy = dir[1] / len, dz = (dir[2] || 0) / len;
    const excl = new Set(excludeIds);
    const { solids } = collectColliders();
    let best = null;
    for (const b of solids) {
      if (excl.has(b.id)) continue;
      let tmin = 0, tmax = maxDist;
      const axes = [[origin[0], dx, b.minX, b.maxX], [origin[1], dy, b.minY, b.maxY], [origin[2] || 0, dz, b.minZ, b.maxZ]];
      let hit = true;
      for (const [o, d, mn, mx] of axes) {
        if (Math.abs(d) < 1e-8) { if (o < mn || o > mx) { hit = false; break; } }
        else {
          let t1 = (mn - o) / d, t2 = (mx - o) / d;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) { hit = false; break; }
        }
      }
      if (hit && tmin >= 0 && tmin <= maxDist && (!best || tmin < best.distance)) {
        best = { entityId: b.id, distance: tmin, point: [origin[0] + dx * tmin, origin[1] + dy * tmin, (origin[2] || 0) + dz * tmin] };
      }
    }
    return best;
  };

  const findGridPathAStar = (start, goal, plane = 'xy', excludeIds = []) => {
    const excl = new Set(excludeIds);
    const solids = collectColliders().solids.filter((s) => !excl.has(s.id) && !s.oneWay);
    const sx = Math.round(start[0]), sy = Math.round(plane === 'xz' ? start[2] : start[1]);
    const gx = Math.round(goal[0]), gy = Math.round(plane === 'xz' ? goal[2] : goal[1]);
    if (sx === gx && sy === gy) return [[...goal]];
    const blocked = (cx, cy) => {
      const b = plane === 'xz'
        ? { minX: cx - 0.35, maxX: cx + 0.35, minY: start[1] + 0.1, maxY: start[1] + 1.0, minZ: cy - 0.35, maxZ: cy + 0.35 }
        : { minX: cx - 0.35, maxX: cx + 0.35, minY: cy + 0.1, maxY: cy + 0.9, minZ: (start[2] || 0) - 0.35, maxZ: (start[2] || 0) + 0.35 };
      return solids.some((s) => overlaps(b, s));
    };
    const key = (x, y) => x + ',' + y;
    const open = [{ x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) }];
    const came = new Map(), gScore = new Map([[key(sx, sy), 0]]), closed = new Set();
    let iter = 0;
    while (open.length && iter++ < 160) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift();
      const ck = key(cur.x, cur.y);
      if (cur.x === gx && cur.y === gy) {
        const out = []; let k = ck;
        while (k && k !== key(sx, sy)) {
          const [px, py] = k.split(',').map(Number);
          out.unshift(plane === 'xz' ? [px, start[1], py] : [px, py, start[2] || 0]);
          k = came.get(k);
        }
        return out;
      }
      closed.add(ck);
      for (const [nx, ny] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const tx = cur.x + nx, ty = cur.y + ny, tk = key(tx, ty);
        if (closed.has(tk)) continue;
        if ((tx !== gx || ty !== gy) && blocked(tx, ty)) continue;
        const tg = cur.g + 1;
        if (tg < (gScore.get(tk) ?? Infinity)) {
          came.set(tk, ck); gScore.set(tk, tg);
          open.push({ x: tx, y: ty, g: tg, f: tg + Math.abs(gx - tx) + Math.abs(gy - ty) });
        }
      }
    }
    return [];
  };

  const resolveAnimatorState = (anim, currentId) => {
    if (!anim || !Array.isArray(anim.states) || !anim.states.length) return null;
    const activeId = currentId && anim.states.some((s) => s.id === currentId) ? currentId : (anim.defaultStateId || anim.states[0].id);
    const paramMap = new Map((anim.parameters || []).map((p) => [p.name, p.value]));
    const checkCond = (c) => {
      const val = paramMap.get(c.parameter);
      if (val === undefined) return false;
      if (typeof val === 'boolean') return c.operator === '!=' ? val !== Boolean(c.threshold) : val === Boolean(c.threshold);
      const n = Number(val), t = Number(c.threshold);
      if (c.operator === '>') return n > t;
      if (c.operator === '>=') return n >= t;
      if (c.operator === '<') return n < t;
      if (c.operator === '<=') return n <= t;
      if (c.operator === '!=') return Math.abs(n - t) > 1e-4;
      return Math.abs(n - t) <= 1e-4;
    };
    for (const tr of anim.transitions || []) {
      if (tr.fromStateId !== 'ANY' && tr.fromStateId !== activeId) continue;
      if (tr.fromStateId === 'ANY' && tr.toStateId === activeId) continue;
      if ((tr.conditions || []).length > 0 && tr.conditions.every(checkCond)) {
        const found = anim.states.find((s) => s.id === tr.toStateId);
        if (found) return found;
      }
    }
    return anim.states.find((s) => s.id === activeId) || anim.states[0];
  };

  const charBox = (ent, pos) => {
    const col = ent.components.find((c) => c.type === 'Collider' && c.enabled && !c.isTrigger);
    const [px, py, pz] = pos || ent.transform.position;
    if (col) {
      const [sx, sy, sz] = ent.transform.scale.map((v) => Math.abs(v || 1));
      return { minX: px + col.offset[0] * sx - (col.size[0] * sx) / 2, maxX: px + col.offset[0] * sx + (col.size[0] * sx) / 2, minY: py + col.offset[1] * sy - (col.size[1] * sy) / 2, maxY: py + col.offset[1] * sy + (col.size[1] * sy) / 2, minZ: pz + col.offset[2] * sz - (col.size[2] * sz) / 2, maxZ: pz + col.offset[2] * sz + (col.size[2] * sz) / 2 };
    }
    return { minX: px - 0.35, maxX: px + 0.35, minY: py, maxY: py + 1.1, minZ: pz - 0.35, maxZ: pz + 0.35 };
  };

  const fireRules = (ent, trig, param) => {
    const runVisualNodes = (g) => {
      if (!Array.isArray(g.nodes) || !g.nodes.length || trig === 'onTriggerExit') return;
      const entryKind = trig === 'onStart' ? 'trigger_start' : trig === 'onUpdate' ? 'trigger_update' : trig === 'onKeyPress' ? 'trigger_key' : 'trigger_enter';
      const arg = trig === 'onTriggerEnter' && param ? (sceneData.entities[param]?.name || param) : (param || '');
      const nmap = new Map(g.nodes.map((n) => [n.id, n]));
      const edges = g.edges || [];
      const q = [];
      for (const n of g.nodes) {
        if (n.kind !== entryKind) continue;
        if (entryKind === 'trigger_key' && n.param?.trim() && n.param.trim().toLowerCase() !== arg.toLowerCase()) continue;
        if (entryKind === 'trigger_enter' && n.param?.trim() && arg && n.param.trim().toLowerCase() !== arg.toLowerCase()) continue;
        for (const e of edges) if (e.fromNodeId === n.id && e.fromPort === 'out') q.push(e.toNodeId);
      }
      let steps = 0;
      while (q.length && steps++ < 48) {
        const nd = nmap.get(q.shift()); if (!nd) continue;
        if (nd.kind.startsWith('cond_')) {
          const th = Number(nd.param) || 0;
          let ok = false;
          if (nd.kind === 'cond_compare_score') ok = (hud.scoreValue || 0) >= th;
          else if (nd.kind === 'cond_compare_hp') ok = (hud.hpCurrent || 0) <= th;
          else if (nd.kind === 'cond_has_item') ok = (hud.hotbarSlots || []).some((s) => s.name.toLowerCase() === (nd.param || '').trim().toLowerCase() && s.count > 0);
          else if (nd.kind === 'cond_random') ok = Math.random() * 100 < th;
          const port = ok ? 'true' : 'false';
          for (const e of edges) if (e.fromNodeId === nd.id && e.fromPort === port) q.push(e.toNodeId);
        } else if (nd.kind.startsWith('action_')) {
          if (nd.kind === 'action_add_score') { hud.scoreValue += Number(nd.param) || 10; audio.playSfx('coin'); renderHud(); }
          else if (nd.kind === 'action_modify_hp') { hud.hpCurrent = Math.max(0, Math.min(hud.hpMax, hud.hpCurrent + (Number(nd.param) || 0))); renderHud(); }
          else if (nd.kind === 'action_sfx') audio.playSfx(nd.param || 'coin');
          else if (nd.kind === 'action_shake') { const [iR, dR] = (nd.param || '0.3,200').split(','); triggerShake(Number(iR) || 0.3, Number(dR) || 200); }
          else if (nd.kind === 'action_hitstop') triggerHitstop(Number(nd.param) || 50);
          else if (nd.kind === 'action_burst') spawnBurst(ent.id, 20);
          else if (nd.kind === 'action_dialogue') startDialogue(nd.param);
          else if (nd.kind === 'action_teleport') { const pts = (nd.param || '').split(',').map(Number); if (pts.length >= 2 && pts.every(Number.isFinite)) ent.transform.position = [pts[0], pts[1], pts[2] || 0]; }
          else if (nd.kind === 'action_anim_tag') { const sp = ent.components.find((c) => c.type === 'SpriteRenderer'); if (sp) { sp.activeTag = nd.param || ''; sp.playing = true; } }
          for (const e of edges) if (e.fromNodeId === nd.id && e.fromPort === 'out') q.push(e.toNodeId);
        }
      }
    };
    for (const g of ent.components.filter((c) => c.type === 'EventGraph' && c.enabled)) {
      for (const r of g.rules || []) {
        if (!r.enabled || r.trigger !== trig) continue;
        if ((trig === 'onTriggerEnter' || trig === 'onTriggerExit') && r.triggerParam && param && r.triggerParam !== param && sceneData.entities[param]?.name.toLowerCase() !== r.triggerParam.toLowerCase()) continue;
        const tgt = !r.targetEntityId || r.targetEntityId === 'self' ? ent : sceneData.entities[r.targetEntityId];
        if (!tgt) continue;
        if (r.action === 'ADD_SCORE') { hud.scoreValue += Number(r.actionValue) || 10; audio.playSfx('coin'); renderHud(); }
        else if (r.action === 'MODIFY_HP') { hud.hpCurrent = Math.max(0, Math.min(hud.hpMax, hud.hpCurrent + (Number(r.actionValue) || -10))); renderHud(); }
        else if (r.action === 'SPAWN_PARTICLE_BURST') spawnBurst(tgt.id, 30);
        else if (r.action === 'PLAY_SFX') audio.playSfx(r.actionValue || 'checkpoint');
        else if (r.action === 'PLAY_AUDIO') {
          const ac = tgt.components.find((c) => c.type === 'AudioSource');
          if (ac?.assetId && project.assets[ac.assetId]?.dataUrl) {
            const listener = Object.values(sceneData.entities).find((e) => e.components.some((c) => c.type === 'CharacterController' && c.enabled)) || ent;
            const att = ac.spatial ? spatialAtten(tgt.transform.position, listener.transform.position, ac.refDistance ?? 2.5, ac.maxDistance ?? 14) : 1;
            audio.playClip(project.assets[ac.assetId].dataUrl, { volume: ac.volume * att, loop: ac.loop, channel: ac.channel });
          }
        }
        else if (r.action === 'SHAKE_CAMERA') { const [iR, dR] = (r.actionValue || '0.32,220').split(','); triggerShake(Number(iR) || 0.32, Number(dR) || 220); }
        else if (r.action === 'HITSTOP') { triggerHitstop(Number(r.actionValue) || 55); }
        else if (r.action === 'SET_LIGHT_INTENSITY') { const l = tgt.components.find((c) => c.type === 'Light'); if (l) l.intensity = Number(r.actionValue) || l.intensity; }
        else if (r.action === 'SET_ANIMATION_TAG') { const sp = tgt.components.find((c) => c.type === 'SpriteRenderer'); if (sp) { sp.activeTag = r.actionValue || ''; sp.playing = true; } }
        else if (r.action === 'PLAY_ANIMATION_CLIP') { const ap = tgt.components.find((c) => c.type === 'AnimationPlayer' && c.enabled); if (ap && ap.clips?.length) { const cl = ap.clips.find((x) => x.id === r.actionValue || x.name.toLowerCase() === (r.actionValue || '').toLowerCase()) || ap.clips[0]; const ss = getSim(tgt.id); ss.animClipId = cl.id; ss.animTime = 0; ss.animPlaying = true; } }
        else if (r.action === 'TELEPORT_ENTITY') { const pts = (r.actionValue || '').split(',').map(Number); if (pts.length >= 2 && pts.every(Number.isFinite)) tgt.transform.position = [pts[0], pts[1], pts[2] || 0]; }
        else if (r.action === 'MOVE_ENTITY') { const pts = (r.actionValue || '').split(',').map(Number); if (pts.length >= 2 && pts.every(Number.isFinite)) { tgt.transform.position[0] += pts[0]; tgt.transform.position[1] += pts[1]; tgt.transform.position[2] += pts[2] || 0; } }
        else if (r.action === 'START_DIALOGUE') startDialogue(r.actionValue);
        else if (r.action === 'TOGGLE_VISIBILITY') tgt.visible = !tgt.visible;
        else if (r.action === 'DESTROY_ENTITY') tgt.visible = false;
      }
      runVisualNodes(g);
    }
  };

  const samplePathPt = (pts, tNorm, curve, closed) => {
    const n = pts.length;
    if (n < 2) return pts[0] || [0, 0, 0];
    const spans = closed ? n : n - 1;
    const ct = closed ? ((tNorm % 1) + 1) % 1 : Math.max(0, Math.min(1, tNorm));
    const sc = ct * spans, si = Math.min(spans - 1, Math.floor(sc)), lt = sc - si;
    const gp = (i) => closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    const p1 = gp(si), p2 = gp(si + 1);
    if (curve === 'linear' || n < 3) return [p1[0] + (p2[0] - p1[0]) * lt, p1[1] + (p2[1] - p1[1]) * lt, p1[2] + (p2[2] - p1[2]) * lt];
    const p0 = gp(si - 1), p3 = gp(si + 2), t2 = lt * lt, t3 = t2 * lt;
    const cr = (a, b, c, d) => 0.5 * (2*b + (-a+c)*lt + (2*a-5*b+4*c-d)*t2 + (-a+3*b-3*c+d)*t3);
    return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2])];
  };

  const makeCtx = (ent) => ({
    entity: ent,
    scene: sceneData,
    input: {
      isDown: (code) => keysDown.has(code),
      wasPressed: (code) => keysPressed.has(code),
      isActionDown: (name) => actDown(name),
      wasActionPressed: (name) => actPressed(name),
    },
    log: console.log,
    setTag: (tag) => { const sp = ent.components.find((c) => c.type === 'SpriteRenderer'); if (sp) { sp.activeTag = tag; sp.playing = true; } },
    move: (dx, dy, dz = 0) => { ent.transform.position[0] += dx; ent.transform.position[1] += dy; ent.transform.position[2] += dz; },
    teleport: (pos) => { ent.transform.position = [...pos]; },
    findEntity: (q) => sceneData.entities[q] || Object.values(sceneData.entities).find((e) => e.name.toLowerCase() === String(q).toLowerCase()),
    hud: {
      addScore: (d) => { hud.scoreValue += d; renderHud(); },
      modifyHp: (d) => { hud.hpCurrent = Math.max(0, Math.min(hud.hpMax, hud.hpCurrent + d)); renderHud(); },
      setBanner: (t) => { hud.bannerText = t; renderHud(); },
    },
    sfx: (k) => audio.playSfx(k),
    burst: (id) => spawnBurst(id || ent.id),
    startDialogue,
    playClip: (q) => { const ap = ent.components.find((c) => c.type === 'AnimationPlayer' && c.enabled); if (ap?.clips?.length) { const cl = ap.clips.find((x) => x.id === q || x.name.toLowerCase() === String(q).toLowerCase()) || ap.clips[0]; const ss = getSim(ent.id); ss.animClipId = cl.id; ss.animTime = 0; ss.animPlaying = true; } },
    setAnimParam: (name, val) => { const an = ent.components.find((c) => c.type === 'Animator' && c.enabled); if (!an) return; const p = (an.parameters || []).find((x) => x.name === name); if (p) p.value = val; else { an.parameters = an.parameters || []; an.parameters.push({ name, type: typeof val === 'boolean' ? 'bool' : 'float', value: val }); } },
    raycast: (o, d, md = 30) => raycastSolids(o, d, md, [ent.id]),
    findPath: (g, pl = 'xy') => findGridPathAStar(ent.transform.position, g, pl, [ent.id]),
    shakeCamera: (i = 0.3, d = 220) => triggerShake(i, d),
    hitstop: (ms = 50) => triggerHitstop(ms),
    setTimeScale: (sc) => { timeScale = Math.max(0.05, Math.min(4, Number(sc) || 1)); },
    playCutscene: (q) => startCutscene(q),
    t: (s) => tr(s),
    setLocale: (l) => { if (project.localization) { project.localization.activeLocale = l; renderHud(); } },
    data: {
      getItem: (q) => (project.dataTables?.items || []).find((i) => i.id === q || i.name.toLowerCase() === String(q).toLowerCase()),
      getQuest: (q) => (project.dataTables?.quests || []).find((x) => x.id === q || x.title.toLowerCase() === String(q).toLowerCase()),
      rollLoot: (q) => {
        const lt = (project.dataTables?.lootTables || []).find((t) => t.id === q || t.name.toLowerCase() === String(q).toLowerCase());
        if (!lt || !lt.entries?.length) return null;
        const tot = lt.entries.reduce((s, e) => s + Math.max(0, e.weight), 0);
        let r = Math.random() * tot, pick = lt.entries[lt.entries.length - 1];
        for (const e of lt.entries) { if (r < e.weight) { pick = e; break; } r -= e.weight; }
        const item = (project.dataTables?.items || []).find((i) => i.id === pick.itemId);
        return item ? { item, quantity: pick.minQty || 1 } : null;
      },
      completeQuest: (q) => {
        const qt = (project.dataTables?.quests || []).find((x) => x.id === q || x.title.toLowerCase() === String(q).toLowerCase());
        if (!qt || qt.completed) return false;
        qt.completed = true;
        if (qt.rewardScore) hud.scoreValue += qt.rewardScore;
        audio.playSfx('checkpoint'); renderHud(); return true;
      },
    },
  });

  // Compile & start user scripts + playOnStart audio
  const scripts = [];
  for (const ent of Object.values(sceneData.entities)) {
    fireRules(ent, 'onStart');
    for (const c of ent.components) {
      if (c.type === 'AudioSource' && c.enabled && c.playOnStart && c.assetId && project.assets[c.assetId]?.dataUrl) {
        audio.playClip(project.assets[c.assetId].dataUrl, { volume: c.volume, loop: c.loop, channel: c.channel });
      }
      if (c.type === 'Script' && c.enabled) {
        try {
          const fn = new Function('"use strict";' + stripTs(c.code) + ';return {onStart:typeof onStart==="function"?onStart:null,onUpdate:typeof onUpdate==="function"?onUpdate:null};');
          const hooks = fn();
          scripts.push({ ent, hooks });
          if (hooks.onStart) hooks.onStart(makeCtx(ent));
        } catch (err) { console.error(err); }
      }
    }
  }

  const onKeyDown = (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (!keysDown.has(e.code)) keysPressed.add(e.code);
    keysDown.add(e.code);
  };
  const onKeyUp = (e) => keysDown.delete(e.code);
  const onResize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    const cam = mainCamObj || fallbackCam;
    if (cam.isPerspectiveCamera) { cam.aspect = window.innerWidth / window.innerHeight; cam.updateProjectionMatrix(); }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);

  const touchPad = document.getElementById('touch-pad');
  if (touchPad) {
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) touchPad.style.display = 'flex';
    touchPad.querySelectorAll('[data-key]').forEach((btn) => {
      const code = btn.getAttribute('data-key');
      const setK = (dn) => { if (dn) { if (!keysDown.has(code)) keysPressed.add(code); keysDown.add(code); } else keysDown.delete(code); };
      btn.addEventListener('pointerdown', (ev) => { ev.preventDefault(); setK(true); });
      btn.addEventListener('pointerup', () => setK(false));
      btn.addEventListener('pointerleave', () => setK(false));
      btn.addEventListener('pointercancel', () => setK(false));
    });
  }
  const prevPadKeys = new Set();
  const pollGamepad = () => {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const cur = new Set();
    for (const p of navigator.getGamepads() || []) {
      if (!p || !p.connected) continue;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      const b = (i) => Boolean(p.buttons[i]?.pressed);
      if (ax < -0.24 || b(14)) cur.add('KeyA');
      if (ax > 0.24 || b(15)) cur.add('KeyD');
      if (ay < -0.24 || b(12)) cur.add('KeyW');
      if (ay > 0.24 || b(13)) cur.add('KeyS');
      if (b(0)) cur.add('Space'); if (b(2)) cur.add('KeyJ'); if (b(1)) cur.add('KeyK'); if (b(3)) cur.add('KeyE'); if (b(4) || b(5)) cur.add('KeyQ'); if (b(6) || b(7)) cur.add('ShiftLeft'); if (b(9)) cur.add('Escape');
    }
    for (const k of prevPadKeys) if (!cur.has(k)) keysDown.delete(k);
    for (const k of cur) { if (!prevPadKeys.has(k)) keysPressed.add(k); keysDown.add(k); }
    prevPadKeys.clear(); for (const k of cur) prevPadKeys.add(k);
  };

  const btnLang = document.getElementById('btn-lang');
  if (btnLang && project.localization?.entries?.length) {
    btnLang.style.display = 'inline-block';
    btnLang.textContent = (project.localization.activeLocale || 'en').toUpperCase();
    btnLang.onclick = () => {
      const ord = ['en', 'id', 'jp'];
      const nxt = ord[(ord.indexOf(project.localization.activeLocale || 'en') + 1) % ord.length];
      project.localization.activeLocale = nxt; btnLang.textContent = nxt.toUpperCase(); renderHud();
    };
  }
  const btnMute = document.getElementById('btn-mute');
  btnMute.onclick = () => { audio.settings.muted = !audio.settings.muted; btnMute.textContent = audio.settings.muted ? 'SFX: OFF' : 'SFX: ON'; };
  const applyDmg = (tgt, amount, kbX = 0) => {
    const hp = tgt.components.find((c) => c.type === 'Health' && c.enabled);
    if (!hp) return;
    const s = getSim(tgt.id); if (s.inv > 0) return;
    hp.current = Math.max(0, hp.current - amount);
    s.inv = hp.invincibilityMs || 400;
    if (kbX) s.kb = [Math.sign(kbX) * 5, 3];
    if (hp.syncWithHud) { hud.hpCurrent = hp.current; hud.hpMax = hp.max; }
    spawnBurst(tgt.id, 14); audio.playSfx(hp.current <= 0 ? 'explosion' : 'attack');
    const mainCamComp = Object.values(sceneData.entities).flatMap((e) => e.components).find((c) => c.type === 'Camera' && c.enabled && c.isMain);
    if (!mainCamComp || mainCamComp.shakeOnDamage !== false) triggerShake(hp.current <= 0 ? 0.45 : 0.26, hp.current <= 0 ? 280 : 180);
    const pCtrl = Object.values(sceneData.entities).flatMap((e) => e.components).find((c) => c.type === 'CharacterController' && c.enabled);
    if ((pCtrl?.hitstopOnHitMs ?? 45) > 0) triggerHitstop(pCtrl?.hitstopOnHitMs ?? 45);
    if (hp.current <= 0) {
      if (tgt.components.some((c) => c.type === 'CharacterController')) gameStatus = 'game_over';
      else { hud.scoreValue += hp.scoreOnDefeat || 50; if (hp.destroyOnZero) tgt.visible = false; }
    }
    renderHud();
  };

  const switchScene = (targetId, spawnPos) => {
    const fadeEl = document.getElementById('scene-fade');
    if (fadeEl) fadeEl.style.opacity = '1';
    const nextProj = cloneProject(sourceProject);
    nextProj.activeSceneId = targetId;
    nextProj.hud = Object.assign({}, hud);
    const ds = getActiveScene(nextProj);
    for (const e of Object.values(ds.entities)) {
      if (e.components.some((c) => c.type === 'CharacterController')) {
        if (spawnPos) e.transform.position = [...spawnPos];
        const hp = e.components.find((c) => c.type === 'Health' && c.syncWithHud);
        if (hp) hp.current = Math.max(1, Math.min(hp.max, hud.hpCurrent));
      }
    }
    dead = true; audio.stopAll(); window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('resize', onResize); renderer.dispose();
    setTimeout(() => { bootGame(nextProj); if (fadeEl) fadeEl.style.opacity = '0'; }, 180);
  };

  const btnRestart = document.getElementById('btn-restart');
  const btnRetryEnd = document.getElementById('btn-retry-end');
  let dead = false;
  const doRestart = () => { dead = true; audio.stopAll(); window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('resize', onResize); renderer.dispose(); bootGame(sourceProject); };
  if (btnRestart) btnRestart.onclick = doRestart;
  if (btnRetryEnd) btnRetryEnd.onclick = doRestart;

  renderHud();
  let lastT = performance.now(), clock = 0;

  function tick() {
    if (dead) return;
    requestAnimationFrame(tick);
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now; clock += dt;
    pollGamepad();

    if (gameStatus === 'title') {
      if (keysPressed.has('Enter') || keysPressed.has('Space')) { gameStatus = 'playing'; renderHud(); }
      keysPressed.clear(); renderer.render(threeScene, mainCamObj || fallbackCam); return;
    }
    if (!activeDialogue && (gameStatus === 'playing' || gameStatus === 'paused') && actPressed('pause')) {
      gameStatus = gameStatus === 'playing' ? 'paused' : 'playing'; renderHud();
    }
    if (gameStatus !== 'playing') { keysPressed.clear(); renderer.render(threeScene, mainCamObj || fallbackCam); return; }

    const rawDt = dt;
    if (hitstopMs > 0) {
      hitstopMs = Math.max(0, hitstopMs - rawDt * 1000);
      if (shakeRem > 0 && shakeDur > 0) {
        shakeRem = Math.max(0, shakeRem - rawDt * 1000);
        shakePhase += rawDt * 52;
      }
      keysPressed.clear();
      renderer.render(threeScene, mainCamObj || fallbackCam);
      return;
    }
    const simDt = rawDt * timeScale;

    for (const s of simStates.values()) { if (s.inv > 0) s.inv = Math.max(0, s.inv - simDt * 1000); }

    if (activeDialogue) {
      if (!(activeDialogue.node.choices?.length) && (keysPressed.has('Space') || keysPressed.has('KeyE') || keysPressed.has('Enter'))) advanceDialogue();
      else if (keysPressed.has('Escape')) { activeDialogue = null; renderHud(); }
    } else {
      const platDeltas = new Map();
      for (const ent of Object.values(sceneData.entities)) {
        if (!ent.visible) continue;
        const mp = ent.components.find((c) => c.type === 'MovingPlatform' && c.enabled);
        if (mp && Array.isArray(mp.waypoints) && mp.waypoints.length >= 2) {
          const sim = getSim(ent.id);
          if (!sim.origin) { sim.origin = [...ent.transform.position]; sim.wpIdx = 1; sim.wpDir = 1; sim.wpPause = 0; }
          if (sim.wpPause > 0) { sim.wpPause = Math.max(0, sim.wpPause - dt * 1000); continue; }
          const wp = mp.waypoints[sim.wpIdx] || mp.waypoints[0];
          const tx = sim.origin[0] + wp[0], ty = sim.origin[1] + wp[1], tz = sim.origin[2] + wp[2];
          const px = ent.transform.position[0], py = ent.transform.position[1], pz = ent.transform.position[2];
          const d = Math.hypot(tx - px, ty - py, tz - pz), step = Math.max(0.05, mp.speed || 2) * dt;
          if (d <= step) {
            ent.transform.position = [tx, ty, tz]; sim.wpPause = mp.pauseMs || 0;
            if (mp.mode === 'loop') sim.wpIdx = (sim.wpIdx + 1) % mp.waypoints.length;
            else { sim.wpIdx += sim.wpDir; if (sim.wpIdx >= mp.waypoints.length) { sim.wpDir = -1; sim.wpIdx = Math.max(0, mp.waypoints.length - 2); } else if (sim.wpIdx < 0) { sim.wpDir = 1; sim.wpIdx = Math.min(mp.waypoints.length - 1, 1); } }
          } else {
            const k = step / d;
            ent.transform.position = [px + (tx - px) * k, py + (ty - py) * k, pz + (tz - pz) * k];
          }
          if (mp.carryPlayer !== false) platDeltas.set(ent.id, [ent.transform.position[0] - px, ent.transform.position[1] - py, ent.transform.position[2] - pz]);
        }
        const pf = ent.components.find((c) => c.type === 'PathFollower' && c.enabled && c.playing);
        if (pf && Array.isArray(pf.points) && pf.points.length >= 2) {
          const sim = getSim(ent.id);
          if (!sim.pathOrigin) { sim.pathOrigin = [...ent.transform.position]; sim.pathT = 0; sim.pathDir = 1; }
          const closed = pf.mode === 'loop';
          const stepT = (Math.max(0.05, pf.speed || 2) * simDt) / Math.max(1, pf.points.length * 2.5);
          if (pf.mode === 'loop') sim.pathT = (sim.pathT + stepT) % 1;
          else if (pf.mode === 'pingpong') { sim.pathT += stepT * sim.pathDir; if (sim.pathT >= 1) { sim.pathT = 1; sim.pathDir = -1; } else if (sim.pathT <= 0) { sim.pathT = 0; sim.pathDir = 1; } }
          else sim.pathT = Math.min(1, sim.pathT + stepT);
          const p = samplePathPt(pf.points, sim.pathT, pf.curve || 'catmullRom', closed);
          const ox = pf.relativeToStart !== false ? sim.pathOrigin[0] : 0, oy = pf.relativeToStart !== false ? sim.pathOrigin[1] : 0, oz = pf.relativeToStart !== false ? sim.pathOrigin[2] : 0;
          const prev = [...ent.transform.position];
          ent.transform.position = [ox + p[0], oy + p[1], oz + p[2]];
          platDeltas.set(ent.id, [ent.transform.position[0] - prev[0], ent.transform.position[1] - prev[1], ent.transform.position[2] - prev[2]]);
        }
      }
      for (const ent of Object.values(sceneData.entities)) {
        if (!ent.visible) continue;
        const ctrl = ent.components.find((c) => c.type === 'CharacterController' && c.enabled);
        if (ctrl) {
          if (activeCutscene?.cs?.lockPlayerInput) continue;
          const sim = getSim(ent.id);
          const carry = sim.groundId ? platDeltas.get(sim.groundId) : null;
          if (carry) { ent.transform.position[0] += carry[0]; ent.transform.position[1] += carry[1]; ent.transform.position[2] += carry[2]; }
          const mx = (actDown('moveRight') ? 1 : 0) - (actDown('moveLeft') ? 1 : 0);
          const mz = (actDown('moveDown') ? 1 : 0) - (actDown('moveUp') ? 1 : 0);
          if (mx !== 0) sim.dir = mx < 0 ? 'left' : 'right';
          const jump = actPressed('jump') || (ctrl.mode === 'platformer' && actPressed('moveUp'));
          const jumpHeld = actDown('jump') || (ctrl.mode === 'platformer' && actDown('moveUp'));
          const dashPressed = actPressed('dash');
          sim.dashCd = Math.max(0, (sim.dashCd || 0) - simDt * 1000);
          sim.dashMs = Math.max(0, (sim.dashMs || 0) - simDt * 1000);
          if (ctrl.dashEnabled !== false && dashPressed && sim.dashCd <= 0 && sim.dashMs <= 0) {
            const dDur = Math.max(60, ctrl.dashDurationMs ?? 150);
            sim.dashMs = dDur; sim.dashCd = Math.max(dDur + 80, ctrl.dashCooldownMs ?? 650); sim.inv = Math.max(sim.inv, dDur + 40);
            if (ctrl.mode === 'platformer') sim.dashDir = [mx !== 0 ? Math.sign(mx) : (sim.dir === 'left' ? -1 : 1), 0, 0];
            else { const l = Math.hypot(mx, mz) || 1; sim.dashDir = mx || mz ? [mx / l, sceneData.cameraMode === '2D' ? -mz / l : 0, sceneData.cameraMode === '2D' ? 0 : mz / l] : [sim.dir === 'left' ? -1 : 1, 0, 0]; }
            audio.playSfx('jump'); spawnBurst(ent.id, 10);
          }
          const atk = actPressed('attack') || actPressed('fire');
          if (atk && sim.atk <= 0) {
            sim.atk = ctrl.attackDurationMs || 260; audio.playSfx('attack'); spawnBurst(ent.id, 12);
            const dxDir = sim.dir === 'left' ? -1 : 1, rng = ctrl.attackRange || 1.45;
            const [ax, ay, az] = ent.transform.position;
            const hb = { minX: dxDir > 0 ? ax : ax - rng, maxX: dxDir > 0 ? ax + rng : ax, minY: ay - 0.1, maxY: ay + 1.3, minZ: az - 0.8, maxZ: az + 0.8 };
            for (const t of Object.values(sceneData.entities)) if (t.visible && t.id !== ent.id && t.components.some((c) => c.type === 'Health') && overlaps(hb, charBox(t))) applyDmg(t, ctrl.attackDamage || 25, dxDir);
          }
          sim.atk = Math.max(0, sim.atk - simDt * 1000);
          if (Math.abs(sim.kb[0]) > 0.05) { sim.vel[1] = Math.max(sim.vel[1], sim.kb[1]); sim.kb[1] = 0; sim.kb[0] *= Math.exp(-8 * simDt); } else sim.kb[0] = 0;

          const { solids: rawSolids } = collectColliders(ent.id);
          const solids = rawSolids.filter((s) => !sceneData.entities[s.id]?.components.some((c) => c.type === 'EnemyAI' && c.enabled));
          if (mx !== 0 || (ctrl.mode !== 'platformer' && mz !== 0)) {
            const pDx = mx ? Math.sign(mx) * ctrl.moveSpeed * 0.65 * simDt : 0;
            const pDz = ctrl.mode !== 'platformer' && mz ? Math.sign(mz) * ctrl.moveSpeed * 0.65 * simDt : 0;
            const cb = charBox(ent);
            const pb = { minX: cb.minX + Math.min(0, pDx) - (mx < 0 ? 0.08 : 0), maxX: cb.maxX + Math.max(0, pDx) + (mx > 0 ? 0.08 : 0), minY: cb.minY, maxY: cb.maxY, minZ: cb.minZ + Math.min(0, pDz) - (mz < 0 ? 0.08 : 0), maxZ: cb.maxZ + Math.max(0, pDz) + (mz > 0 ? 0.08 : 0) };
            for (const s of solids) {
              const cr = sceneData.entities[s.id];
              const crRb = cr?.components.find((c) => c.type === 'RigidBody' && c.enabled && c.pushable);
              if (crRb && overlaps(pb, s)) { cr.transform.position[0] += pDx; if (!crRb.lockZ) cr.transform.position[2] += pDz; }
            }
          }
          const pos = [...ent.transform.position];
          const b0 = charBox(ent, pos);
          const ox0 = b0.minX - pos[0], ox1 = b0.maxX - pos[0], oy0 = b0.minY - pos[1], oy1 = b0.maxY - pos[1], oz0 = b0.minZ - pos[2], oz1 = b0.maxZ - pos[2];
          const mk = (p) => ({ minX: p[0] + ox0, maxX: p[0] + ox1, minY: p[1] + oy0, maxY: p[1] + oy1, minZ: p[2] + oz0, maxZ: p[2] + oz1 });
          const dashing = sim.dashMs > 0;
          const dSpd = Math.max(ctrl.moveSpeed, ctrl.dashSpeed ?? 13.5);

          if (ctrl.mode === 'topdown') {
            const len = Math.hypot(mx, mz) || 1;
            const dx = dashing ? sim.dashDir[0] * dSpd * simDt : (mx / len) * ctrl.moveSpeed * simDt;
            const dz = dashing ? (sceneData.cameraMode === '2D' ? -sim.dashDir[1] : sim.dashDir[2]) * dSpd * simDt : (mz / len) * ctrl.moveSpeed * simDt;
            sim.vel[0] = dx / Math.max(1e-4, simDt); sim.vel[2] = dz / Math.max(1e-4, simDt);
            pos[0] += dx; for (const s of solids) if (overlaps(mk(pos), s)) pos[0] = dx > 0 ? s.minX - ox1 : s.maxX - ox0;
            if (sceneData.cameraMode === '2D') { pos[1] -= dz; for (const s of solids) if (overlaps(mk(pos), s)) pos[1] = -dz > 0 ? s.minY - oy1 : s.maxY - oy0; }
            else { pos[2] += dz; for (const s of solids) if (overlaps(mk(pos), s)) pos[2] = dz > 0 ? s.minZ - oz1 : s.maxZ - oz0; }
          } else {
            const coyMax = Math.max(0, ctrl.coyoteTimeMs ?? 120), bufMax = Math.max(0, ctrl.jumpBufferMs ?? 120);
            sim.coyote = sim.grounded ? coyMax : Math.max(0, sim.coyote - simDt * 1000);
            sim.jbuf = jump ? bufMax : Math.max(0, sim.jbuf - simDt * 1000);
            if (!dashing && sim.jbuf > 0 && sim.coyote > 0) { sim.vel[1] = ctrl.jumpForce; sim.grounded = false; sim.coyote = 0; sim.jbuf = 0; audio.playSfx('jump'); spawnBurst(ent.id, 10); }
            else if (!dashing && !jumpHeld && sim.wasJumpHeld && sim.vel[1] > 1.5) { sim.vel[1] *= Math.max(0.15, Math.min(1, ctrl.variableJumpCut ?? 0.5)); }
            if (dashing) sim.vel[1] = 0; else sim.vel[1] += ctrl.gravity * simDt;
            const prevMinY = b0.minY;
            sim.vel[0] = dashing ? sim.dashDir[0] * dSpd : (mx * ctrl.moveSpeed + sim.kb[0]);
            sim.vel[2] = ctrl.mode === 'thirdperson3d' ? (dashing ? sim.dashDir[2] * dSpd : mz * ctrl.moveSpeed) : 0;
            const dx = sim.vel[0] * simDt, dz = sim.vel[2] * simDt, dy = sim.vel[1] * simDt;
            pos[0] += dx; for (const s of solids) if (!s.oneWay && s.slope === 'none' && overlaps(mk(pos), s)) pos[0] = dx > 0 ? s.minX - ox1 : s.maxX - ox0;
            if (dz !== 0) { pos[2] += dz; for (const s of solids) if (!s.oneWay && s.slope === 'none' && overlaps(mk(pos), s)) pos[2] = dz > 0 ? s.minZ - oz1 : s.maxZ - oz0; }
            sim.grounded = false; sim.groundId = null;
            pos[1] += dy; for (const s of solids) {
              if (s.slope && s.slope !== 'none') continue;
              if (s.oneWay && (dy > 0 || prevMinY < s.maxY - 0.14)) continue;
              if (overlaps(mk(pos), s)) { if (dy < 0) { pos[1] = s.maxY - oy0; sim.grounded = true; sim.groundId = s.id; sim.vel[1] = 0; } else { pos[1] = s.minY - oy1; sim.vel[1] = 0; } }
            }
            if (dy <= 0.05) {
              const bx = mk(pos);
              for (const s of solids) {
                if (!s.slope || s.slope === 'none') continue;
                if (bx.maxX > s.minX + EPS && bx.minX < s.maxX - EPS && bx.maxZ > s.minZ + EPS && bx.minZ < s.maxZ - EPS) {
                  const t = Math.max(0, Math.min(1, ((bx.minX + bx.maxX) * 0.5 - s.minX) / Math.max(0.001, s.maxX - s.minX)));
                  const sy = s.slope === 'left_up' ? s.maxY - t * (s.maxY - s.minY) : s.minY + t * (s.maxY - s.minY);
                  if (bx.minY <= sy + 0.14 && bx.maxY > s.minY + EPS) { pos[1] = sy - oy0; sim.grounded = true; sim.groundId = s.id; sim.vel[1] = 0; }
                }
              }
            }
          }
          sim.wasJumpHeld = jumpHeld;
          ent.transform.position = pos;
          const hasAnim = ent.components.some((c) => c.type === 'Animator' && c.enabled);
          const sp = ent.components.find((c) => c.type === 'SpriteRenderer');
          if (sp) {
            if (ctrl.autoFlipX && mx !== 0) sp.flipX = mx < 0;
            if (!hasAnim) {
              const want = sim.atk > 0 ? ctrl.attackTag : !sim.grounded && ctrl.mode !== 'topdown' ? ctrl.jumpTag : (mx !== 0 || dashing || (ctrl.mode !== 'platformer' && mz !== 0)) ? ctrl.walkTag : ctrl.idleTag;
              const asset = sp.assetId ? project.assets[sp.assetId] : null;
              const found = asset?.metadata?.tags?.find((t) => t.name.toLowerCase() === want.toLowerCase());
              sp.activeTag = found ? found.name : (asset?.metadata?.tags?.[0]?.name || '');
            }
          }
          continue;
        }
        const ai = ent.components.find((c) => c.type === 'EnemyAI' && c.enabled);
        if (ai) {
          const sim = getSim(ent.id); if (!sim.origin) sim.origin = [...ent.transform.position];
          const pl = Object.values(sceneData.entities).find((e) => e.visible && e.components.some((c) => c.type === 'CharacterController'));
          let vx = 0;
          if (ai.behavior !== 'stationary') {
            let chasing = false;
            if (pl && ai.behavior === 'chase') {
              const ddx = pl.transform.position[0] - ent.transform.position[0];
              const ddy = pl.transform.position[1] - ent.transform.position[1];
              const dist = Math.hypot(ddx, ddy);
              if (dist <= (ai.detectRange || 5)) {
                let canSee = true;
                if (ai.requireLineOfSight) {
                  const hit = raycastSolids([ent.transform.position[0], ent.transform.position[1] + 0.5, ent.transform.position[2]], [ddx, ddy, 0], dist, [ent.id, pl.id]);
                  if (hit && hit.distance < dist - 0.35) canSee = false;
                }
                if (canSee) {
                  chasing = true;
                  if (ai.usePathfinding) {
                    const wp = findGridPathAStar(ent.transform.position, pl.transform.position, 'xy', [ent.id, pl.id])[0];
                    if (wp) vx = Math.sign(wp[0] - ent.transform.position[0]) * ai.moveSpeed;
                  }
                  if (!vx && Math.abs(ddx) > 0.15) vx = Math.sign(ddx) * ai.moveSpeed;
                }
              }
            }
            if (!chasing) {
              if (ent.transform.position[0] - sim.origin[0] >= ai.patrolDistance) sim.pdir = -1;
              else if (ent.transform.position[0] - sim.origin[0] <= -ai.patrolDistance) sim.pdir = 1;
              vx = sim.pdir * ai.moveSpeed;
            }
          }
          sim.vel[1] += ai.gravity * simDt;
          const { solids } = collectColliders(ent.id);
          const fSolids = pl ? solids.filter((s) => s.id !== pl.id) : solids;
          const pos = [...ent.transform.position];
          const b0 = charBox(ent, pos);
          const ox0 = b0.minX - pos[0], ox1 = b0.maxX - pos[0], oy0 = b0.minY - pos[1], oy1 = b0.maxY - pos[1], oz0 = b0.minZ - pos[2], oz1 = b0.maxZ - pos[2];
          const mk = (p) => ({ minX: p[0] + ox0, maxX: p[0] + ox1, minY: p[1] + oy0, maxY: p[1] + oy1, minZ: p[2] + oz0, maxZ: p[2] + oz1 });
          pos[0] += vx * simDt; for (const s of fSolids) if (overlaps(mk(pos), s)) { pos[0] = vx > 0 ? s.minX - ox1 : s.maxX - ox0; sim.pdir = -sim.pdir; }
          pos[1] += sim.vel[1] * simDt; for (const s of fSolids) if (overlaps(mk(pos), s)) { if (sim.vel[1] < 0) { pos[1] = s.maxY - oy0; sim.vel[1] = 0; } else { pos[1] = s.minY - oy1; sim.vel[1] = 0; } }
          ent.transform.position = pos;
          if (pl && ai.contactDamage > 0 && overlaps(charBox(ent), charBox(pl))) applyDmg(pl, ai.contactDamage, pl.transform.position[0] >= ent.transform.position[0] ? 1 : -1);
        }
      }

      // Pressure Plates & Cutscene Sequencer
      for (const pEnt of Object.values(sceneData.entities)) {
        if (!pEnt.visible) continue;
        const pp = pEnt.components.find((c) => c.type === 'PressurePlate' && c.enabled);
        if (!pp) continue;
        const [px, py, pz] = pEnt.transform.position;
        const pBox = { minX: px - 0.65, maxX: px + 0.65, minY: py - 0.35, maxY: py + 0.65, minZ: pz - 0.65, maxZ: pz + 0.65 };
        const downNow = Object.values(sceneData.entities).some((a) => a.visible && a.id !== pEnt.id && a.components.some((c) => c.enabled && (c.type === 'CharacterController' || (c.type === 'RigidBody' && c.pushable))) && overlaps(charBox(a), pBox));
        const tgt = sceneData.entities[pp.targetEntityId];
        if (downNow && !pp.pressed) {
          pp.pressed = true; audio.playSfx('checkpoint'); spawnBurst(pEnt.id, 12);
          if (pp.action === 'hideTarget' && tgt) tgt.visible = false;
          else if (pp.action === 'showTarget' && tgt) tgt.visible = true;
          else if (pp.action === 'addScore') { hud.scoreValue += Number(pp.actionValue) || 50; renderHud(); }
          else if (pp.action === 'playCutscene') startCutscene(pp.actionValue || pp.targetEntityId);
        } else if (!downNow && pp.pressed && !pp.stayPressed) {
          pp.pressed = false;
          if (pp.action === 'hideTarget' && tgt) tgt.visible = true;
          else if (pp.action === 'showTarget' && tgt) tgt.visible = false;
        }
      }
      if (activeCutscene) {
        const st = activeCutscene.cs.steps[activeCutscene.idx];
        if (!st) { activeCutscene = null; const tEl = document.getElementById('lb-top'), bEl = document.getElementById('lb-bot'); if (tEl && bEl) { tEl.style.height = '0'; bEl.style.height = '0'; } }
        else {
          if (!activeCutscene.init) {
            activeCutscene.init = true; activeCutscene.el = 0;
            if (st.kind === 'banner') { hud.bannerText = st.value; renderHud(); }
            else if (st.kind === 'shake') { const [iR, dR] = (st.value || '0.3,240').split(','); triggerShake(Number(iR) || 0.3, Number(dR) || 240); }
            else if (st.kind === 'sfx') audio.playSfx(st.value || 'checkpoint');
            else if (st.kind === 'dialogue') startDialogue(st.value);
          }
          activeCutscene.el += simDt;
          if (st.kind !== 'dialogue' && activeCutscene.el >= Math.max(0.05, st.durationSec || 0.5)) {
            activeCutscene.idx += 1; activeCutscene.init = false;
          } else if (st.kind === 'dialogue' && !activeDialogue) {
            activeCutscene.idx += 1; activeCutscene.init = false;
          }
        }
      }

      // Triggers & Dialogue prompts
      const { triggers } = collectColliders();
      let nextPrompt = null;
      for (const actor of Object.values(sceneData.entities)) {
        if (!actor.visible || !actor.components.some((c) => c.type === 'CharacterController' && c.enabled)) continue;
        const ab = charBox(actor), sim = getSim(actor.id), inside = new Set();
        for (const tr of triggers) {
          if (tr.id === actor.id || !overlaps(ab, tr)) continue;
          inside.add(tr.id);
          const te = sceneData.entities[tr.id];
          const dlg = te?.components.find((c) => c.type === 'DialogueTrigger' && c.enabled && c.dialogueAssetId);
          if (!sim.triggers.has(tr.id)) {
            fireRules(actor, 'onTriggerEnter', tr.id);
            if (te) fireRules(te, 'onTriggerEnter', actor.id);
            if (dlg?.autoTriggerOnEnter) startDialogue(dlg.dialogueAssetId);
          }
          if (dlg && !activeDialogue) {
            nextPrompt = dlg.promptText || 'Press [E] to Talk';
            if (keysPressed.has(dlg.interactKey || 'KeyE')) startDialogue(dlg.dialogueAssetId);
          }
          const portal = te?.components.find((c) => c.type === 'PortalTrigger' && c.enabled);
          if (portal) {
            const go = !portal.requireInteract || keysPressed.has(portal.interactKey || 'KeyE');
            if (portal.requireInteract && !go) nextPrompt = portal.promptText || 'Press [E] to Travel';
            else if (go) {
              if (portal.isVictoryGoal) { gameStatus = 'victory'; audio.playSfx('checkpoint'); renderHud(); return; }
              else if (portal.targetSceneId) { switchScene(portal.targetSceneId, portal.spawnPosition); return; }
            }
          }
        }
        sim.triggers = inside;
      }
      if (nextPrompt !== interactPrompt) { interactPrompt = nextPrompt; renderHud(); }

      // EventGraph onUpdate / onKeyPress + Scripts
      for (const ent of Object.values(sceneData.entities)) {
        if (!ent.visible) continue;
        fireRules(ent, 'onUpdate');
        for (const k of keysPressed) {
          for (const g of ent.components.filter((c) => c.type === 'EventGraph' && c.enabled)) {
            for (const r of g.rules || []) {
              if (r.enabled && r.trigger === 'onKeyPress' && (!r.triggerParam || r.triggerParam.toLowerCase() === k.toLowerCase())) {
                fireRules(ent, 'onKeyPress', k);
              }
            }
          }
        }
      }
      for (const s of scripts) {
        if (s.hooks.onUpdate) {
          try { s.hooks.onUpdate(makeCtx(s.ent), dt); } catch {}
        }
      }

      // Animator Visual State Machine + AnimationPlayer Keyframe Tracks
      for (const ent of Object.values(sceneData.entities)) {
        if (!ent.visible) continue;
        const an = ent.components.find((c) => c.type === 'Animator' && c.enabled);
        if (an && Array.isArray(an.states) && an.states.length > 0) {
          const ss = getSim(ent.id);
          if (an.autoBindController) {
            const setP = (nm, val) => { an.parameters = an.parameters || []; const p = an.parameters.find((x) => x.name === nm); if (p) p.value = val; else an.parameters.push({ name: nm, type: typeof val === 'boolean' ? 'bool' : 'float', value: val }); };
            setP('speed', Math.round(Math.hypot(ss.vel[0], ss.vel[2]) * 100) / 100);
            setP('grounded', Boolean(ss.grounded));
            setP('attacking', ss.atk > 0);
          }
          const st = resolveAnimatorState(an, ss.animatorStateId);
          if (st) {
            const changed = ss.animatorStateId !== st.id;
            ss.animatorStateId = st.id;
            const sp = ent.components.find((c) => c.type === 'SpriteRenderer' && c.enabled);
            if (sp && st.spriteTag) {
              const asset = sp.assetId ? project.assets[sp.assetId] : null;
              const found = asset?.metadata?.tags?.find((t) => t.name.toLowerCase() === st.spriteTag.toLowerCase());
              sp.activeTag = found ? found.name : st.spriteTag;
            }
            if (changed && st.clipId) {
              const ap = ent.components.find((c) => c.type === 'AnimationPlayer' && c.enabled);
              if (ap?.clips?.length) { const cl = ap.clips.find((x) => x.id === st.clipId || x.name === st.clipId); if (cl) { ss.animClipId = cl.id; ss.animTime = 0; ss.animPlaying = true; } }
            }
          }
        }
        const ap = ent.components.find((c) => c.type === 'AnimationPlayer' && c.enabled);
        if (!ap || !Array.isArray(ap.clips) || ap.clips.length === 0) continue;
        const ss = getSim(ent.id);
        if (ss.animPlaying === undefined && ap.playOnStart) { ss.animPlaying = true; ss.animClipId = ap.activeClipId || ap.clips[0].id; ss.animTime = 0; }
        if (!ss.animPlaying) continue;
        const clip = ap.clips.find((c) => c.id === (ss.animClipId || ap.activeClipId)) || ap.clips[0];
        if (!clip) continue;
        const dur = Math.max(0.05, clip.duration || 1);
        ss.animTime = (ss.animTime || 0) + dt * (ap.speed || 1);
        if (ss.animTime >= dur) { if (clip.loop) ss.animTime %= dur; else { ss.animTime = dur; ss.animPlaying = false; } }
        for (const tr of clip.tracks || []) {
          const kfs = [...(tr.keyframes || [])].sort((a, b) => a.time - b.time);
          if (!kfs.length) continue;
          let val = kfs[0].value;
          if (ss.animTime >= kfs[kfs.length - 1].time) val = kfs[kfs.length - 1].value;
          else if (ss.animTime > kfs[0].time) {
            for (let i = 0; i < kfs.length - 1; i++) {
              if (ss.animTime >= kfs[i].time && ss.animTime <= kfs[i + 1].time) {
                const t = (ss.animTime - kfs[i].time) / Math.max(0.00001, kfs[i + 1].time - kfs[i].time);
                const e = kfs[i].easing === 'step' ? (t >= 1 ? 1 : 0) : kfs[i].easing === 'easeInOut' ? (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) : kfs[i].easing === 'easeOut' ? 1 - (1 - t) * (1 - t) : t;
                val = kfs[i].value + (kfs[i + 1].value - kfs[i].value) * e;
                break;
              }
            }
          }
          if (tr.property === 'position.x') ent.transform.position[0] = val;
          else if (tr.property === 'position.y') ent.transform.position[1] = val;
          else if (tr.property === 'position.z') ent.transform.position[2] = val;
          else if (tr.property === 'rotation.x') ent.transform.rotation[0] = val;
          else if (tr.property === 'rotation.y') ent.transform.rotation[1] = val;
          else if (tr.property === 'rotation.z') ent.transform.rotation[2] = val;
          else if (tr.property === 'scale.x') ent.transform.scale[0] = Math.max(0.01, val);
          else if (tr.property === 'scale.y') ent.transform.scale[1] = Math.max(0.01, val);
          else if (tr.property === 'scale.z') ent.transform.scale[2] = Math.max(0.01, val);
          else if (tr.property === 'light.intensity') { const l = ent.components.find((c) => c.type === 'Light'); if (l) l.intensity = Math.max(0, val); }
        }
      }

      // Camera Follow + Deadzone + Lookahead + Shake
      let shX = 0, shY = 0;
      if (shakeRem > 0 && shakeDur > 0) {
        shakeRem = Math.max(0, shakeRem - rawDt * 1000);
        shakePhase += rawDt * 52;
        const dec = shakeRem / shakeDur, amp = shakeAmp * dec * dec;
        shX = Math.sin(shakePhase * 1.7) * amp; shY = Math.cos(shakePhase * 2.3) * amp * 0.75;
      }
      for (const ent of Object.values(sceneData.entities)) {
        const cam = ent.components.find((c) => c.type === 'Camera' && c.enabled && (c.followTargetId || c.isMain));
        if (!cam) continue;
        const bx = ent.transform.position[0] - lastShakeOff[0], by = ent.transform.position[1] - lastShakeOff[1];
        let nx = bx, ny = by, nz = ent.transform.position[2];
        if (cam.followTargetId) {
          const tgt = sceneData.entities[cam.followTargetId];
          if (tgt) {
            const off = cam.followOffset || [0, 2.6, 8.6];
            const tSim = simStates.get(tgt.id);
            const look = (cam.lookaheadX || 0) > 0 && tSim ? (tSim.dir === 'left' ? -1 : 1) * cam.lookaheadX : 0;
            camLookX += (look - camLookX) * (1 - Math.exp(-5 * rawDt));
            let dx = tgt.transform.position[0] + off[0] + camLookX, dy = tgt.transform.position[1] + off[1], dz = tgt.transform.position[2] + off[2];
            const dzX = Math.max(0, cam.deadzone?.[0] || 0), dzY = Math.max(0, cam.deadzone?.[1] || 0);
            if (dzX > 0) { const df = dx - bx; dx = Math.abs(df) <= dzX ? bx : bx + (df - Math.sign(df) * dzX); }
            if (dzY > 0) { const df = dy - by; dy = Math.abs(df) <= dzY ? by : by + (df - Math.sign(df) * dzY); }
            if (cam.useBounds && cam.boundsMin && cam.boundsMax) {
              dx = Math.max(cam.boundsMin[0], Math.min(cam.boundsMax[0], dx));
              dy = Math.max(cam.boundsMin[1], Math.min(cam.boundsMax[1], dy));
            }
            const f = 1 - Math.exp(-(cam.followSmoothing || 7) * rawDt);
            nx = bx + (dx - bx) * f; ny = by + (dy - by) * f; nz = ent.transform.position[2] + (dz - ent.transform.position[2]) * f;
          }
        }
        ent.transform.position[0] = nx + shX; ent.transform.position[1] = ny + shY; ent.transform.position[2] = nz;
      }
      lastShakeOff = [shX, shY];
    }

    keysPressed.clear();
    const renderCam = mainCamObj || fallbackCam;

    // Sync transforms, sprites, particles, lights
    for (const ent of Object.values(sceneData.entities)) {
      const rec = records.get(ent.id); if (!rec) continue;
      rec.group.visible = ent.visible;
      rec.group.position.set(...ent.transform.position);
      rec.group.rotation.set(ent.transform.rotation[0] * DEG2RAD, ent.transform.rotation[1] * DEG2RAD, ent.transform.rotation[2] * DEG2RAD);
      rec.group.scale.set(...ent.transform.scale);
      for (const l of rec.lights) {
        const base = l.comp.intensity;
        l.light.intensity = l.comp.flicker ? Math.max(0.1, base * (1 + Math.sin(clock * (l.comp.flickerSpeed || 6)) * (l.comp.flickerAmount || 0.25))) : base;
      }
      for (const sp of rec.sprites) {
        if (sp.asset?.kind === 'spritesheet' && sp.tex) {
          const tags = sp.asset.metadata.tags || [];
          const tObj = tags.find((t) => t.name.toLowerCase() === (sp.comp.activeTag || '').toLowerCase());
          const from = tObj ? tObj.from : 0, to = tObj ? tObj.to : sp.asset.metadata.frames.length - 1;
          if (sp.lastTag !== sp.comp.activeTag) { sp.lastTag = sp.comp.activeTag; sp.frame = from; sp.elapsed = 0; }
          if (to > from) {
            sp.elapsed += dt * 1000 * (sp.comp.playbackSpeed || 1);
            const dur = sp.asset.metadata.frames[sp.frame]?.durationMs || 125;
            if (sp.elapsed >= dur) {
              sp.elapsed %= dur;
              const nf = sp.frame + 1 > to ? from : sp.frame + 1;
              if (nf !== sp.frame) {
                sp.frame = nf;
                for (const ev of (sp.comp.animationEvents || [])) {
                  if (ev.frameIndex === nf) {
                    if (ev.action === 'PLAY_SFX') audio.playSfx(ev.value || 'dialogue');
                    else if (ev.action === 'SPAWN_PARTICLE') spawnBurst(ent.id, 8);
                  }
                }
              }
            }
          }
          const fr = sp.asset.metadata.frames[sp.frame] || sp.asset.metadata.frames[0];
          const sw = sp.asset.sheetWidth || 1, sh = sp.asset.sheetHeight || 1;
          const u0 = fr.x / sw, us = fr.w / sw, vb = 1 - (fr.y + fr.h) / sh, vs = fr.h / sh;
          const rx = sp.comp.flipX ? -us : us, ox = sp.comp.flipX ? u0 + us : u0;
          sp.tex.repeat.set(rx, vs);
          sp.tex.offset.set(ox, vb);
          if (sp.normTex) {
            sp.normTex.repeat.set(rx, vs);
            sp.normTex.offset.set(ox, vb);
          }
          if (sp.mat?.isMeshStandardMaterial && sp.normTex) {
            const ns = Math.max(0.05, sp.comp.normalScale ?? 1.2);
            sp.mat.normalScale.set(sp.comp.flipX ? -ns : ns, sp.comp.flipY ? -ns : ns);
          }
          if (sp.mat?.isShaderMaterial && sp.mat.uniforms?.uUvRepeat) {
            sp.mat.uniforms.uUvRepeat.value.set(rx, vs);
            sp.mat.uniforms.uUvOffset.value.set(ox, vb);
            sp.mat.uniforms.uTime.value = clock;
          }
        } else if (sp.mat?.isShaderMaterial && sp.mat.uniforms?.uTime) {
          sp.mat.uniforms.uTime.value = clock;
        }
        if (sp.comp.billboard === 'y-axis') {
          const cp = new THREE.Vector3(), wp = new THREE.Vector3();
          renderCam.getWorldPosition(cp); sp.mesh.getWorldPosition(wp);
          sp.mesh.rotation.set(0, Math.atan2(cp.x - wp.x, cp.z - wp.z), 0);
        } else if (sp.comp.billboard === 'full') {
          sp.mesh.quaternion.copy(renderCam.quaternion);
        }
      }
      for (const px of rec.parallax || []) {
        if (!px.tex) continue;
        const cp = new THREE.Vector3(); renderCam.getWorldPosition(cp);
        px.autoOff += (px.comp.autoScrollX || 0) * rawDt;
        const w = Math.max(1, px.comp.width || 34), rep = Math.max(1, px.comp.repeatX || 4);
        px.tex.offset.x = ((cp.x * (px.comp.scrollFactorX ?? 0.28) * rep) / w + px.autoOff) % 1;
        px.mesh.position.x = cp.x * (1 - (px.comp.scrollFactorX ?? 0.28));
        px.mesh.position.y = cp.y * (1 - (px.comp.scrollFactorY ?? 0.08)) * 0.35;
      }
      for (const p of rec.particles) {
        if (p.comp.playing && p.comp.loop && p.comp.emitRate > 0) {
          p.acc += dt * p.comp.emitRate;
          while (p.acc >= 1) { p.acc -= 1; const slot = p.slots.find((s) => !s.active); if (!slot) break; const th = Math.random() * Math.PI * 2, ph = Math.random() * (p.comp.spread || 0.8), spd = (p.comp.speed || 1.6) * (0.6 + Math.random() * 0.7); slot.active = true; slot.age = 0; slot.life = p.comp.lifetime || 1; slot.px = 0; slot.py = 0; slot.pz = 0; slot.vx = Math.sin(ph) * Math.cos(th) * spd; slot.vy = Math.cos(ph) * spd; slot.vz = Math.sin(ph) * Math.sin(th) * spd * 0.5; }
        }
        let dirty = false;
        p.slots.forEach((s, i) => {
          if (!s.active) return; dirty = true; s.age += dt;
          if (s.age >= s.life) { s.active = false; p.dummy.scale.set(0, 0, 0); p.dummy.updateMatrix(); p.inst.setMatrixAt(i, p.dummy.matrix); return; }
          s.vy += (p.comp.gravity || 0) * dt; s.px += s.vx * dt; s.py += s.vy * dt; s.pz += s.vz * dt;
          const k = s.age / s.life, sz = Math.max(0.01, (p.comp.startSize || 0.14) + ((p.comp.endSize || 0.02) - (p.comp.startSize || 0.14)) * k);
          p.dummy.position.set(s.px, s.py, s.pz); p.dummy.scale.set(sz, sz, sz); p.dummy.updateMatrix(); p.inst.setMatrixAt(i, p.dummy.matrix);
        });
        if (dirty) p.inst.instanceMatrix.needsUpdate = true;
      }
    }

    for (const at of animatedTileTexs) { at.tex.offset.x = (at.tex.offset.x + at.sx * rawDt) % 1; at.tex.offset.y = (at.tex.offset.y + at.sy * rawDt) % 1; }
    for (const gm of glbMixers) { if (gm.playing) gm.mixer.update(simDt * (gm.speed || 1)); }
    if (sceneData.dayNightCycle && sceneData.dayNightCycle.enabled) {
      if (sceneData.dayNightCycle.autoAdvance) sceneData.dayNightCycle.timeOfDay = (sceneData.dayNightCycle.timeOfDay + (simDt / Math.max(5, sceneData.dayNightCycle.cycleDurationSec || 120)) * 24) % 24;
      const dnS = evalDayNight(sceneData.dayNightCycle.timeOfDay);
      threeScene.background = dnS.sky;
      if (threeScene.fog) threeScene.fog.color.copy(dnS.sky);
      ambientLightObj.color.copy(dnS.amb); ambientLightObj.intensity = dnS.ambI;
      for (const rc of records.values()) for (const l of rc.lights) if (l.light.isDirectionalLight) { l.light.color.copy(dnS.sun); l.light.intensity = dnS.sunI; l.light.position.set(Math.cos(dnS.elev) * 14, Math.max(1.8, Math.sin(dnS.elev) * 14), 6); }
    }

    const mmCanvas = document.getElementById('minimap');
    if (mmCanvas && hud.enabled && hud.showMinimap) {
      mmCanvas.style.display = 'block';
      const ctx = mmCanvas.getContext('2d');
      ctx.clearRect(0, 0, 120, 86);
      const pl = Object.values(sceneData.entities).find((e) => e.visible && e.components.some((c) => c.type === 'CharacterController'));
      const useXZ = sceneData.cameraMode === '3D';
      const cx = pl ? pl.transform.position[0] : 0, cy = pl ? (useXZ ? -pl.transform.position[2] : pl.transform.position[1]) : 0, rng = 16;
      for (const e of Object.values(sceneData.entities)) {
        if (!e.visible) continue;
        const ex = e.transform.position[0], ey = useXZ ? -e.transform.position[2] : e.transform.position[1];
        const sx = 60 + ((ex - cx) / rng) * 54, sy = 43 - ((ey - cy) / rng) * 38;
        if (sx >= 2 && sx <= 118 && sy >= 2 && sy <= 84) {
          if (e.components.some((c) => c.type === 'CharacterController')) { ctx.fillStyle = '#5cd6ed'; ctx.fillRect(sx - 2, sy - 2, 5, 5); }
          else if (e.components.some((c) => c.type === 'EnemyAI')) { ctx.fillStyle = '#f87171'; ctx.fillRect(sx - 2, sy - 2, 4, 4); }
          else if (e.components.some((c) => c.type === 'PortalTrigger')) { ctx.fillStyle = '#e07a42'; ctx.fillRect(sx - 2, sy - 2, 4, 4); }
        }
      }
    } else if (mmCanvas) { mmCanvas.style.display = 'none'; }

    renderer.render(threeScene, renderCam);
  }
  tick();
}

if (window.__VOKSA_GAME_DATA__) {
  bootGame(window.__VOKSA_GAME_DATA__);
} else {
  fetch('./game-data.json').then((r) => r.json()).then(bootGame);
}
`;
}

export async function buildStandaloneHtml5ZipBlob(
  project: VoksaProject,
  options: StandaloneExportOptions = {}
): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  const projectJson = JSON.stringify(project, null, 2);
  const offline = options.offlineBundle !== false;
  const includeManifest = options.includePwaManifest !== false;

  zip.file('index.html', generateStandaloneIndexHtml(project, options));
  zip.file('runtime.js', generateStandaloneRuntimeJs());
  zip.file('game-data.json', projectJson);
  zip.file('game-data.js', `window.__VOKSA_GAME_DATA__ = ${projectJson};\n`);

  if (includeManifest) {
    zip.file('manifest.webmanifest', generatePwaManifestJson(project, options));
    zip.file('sw.js', generatePwaServiceWorkerJs(project, offline));
  }

  if (offline) {
    const { OFFLINE_THREE_VENDOR_FILES } = await import(
      'virtual:voksa-offline-three'
    );
    for (const [zipPath, source] of Object.entries(OFFLINE_THREE_VENDOR_FILES)) {
      zip.file(zipPath, source);
    }
  }

  zip.file(
    'README.txt',
    `Voksa Engine — Standalone HTML5 Game Export
Project: ${project.name}
Bundle Mode: ${offline ? '100% Self-Contained Offline (Local Three.js + GLTFLoader, Zero CDN)' : 'Lightweight CDN (unpkg Three.js 0.174.0)'}
PWA Manifest: ${includeManifest ? 'Included (manifest.webmanifest)' : 'Omitted'}

Publish to itch.io:
1. Upload this .zip file directly on itch.io.
2. Check "This file will be played in the browser".
3. Set Embed Options -> Viewport dimensions (e.g. 1280 x 720) and Save!

Publish to Netlify Drop:
1. Unzip this folder.
2. Drag the folder onto https://app.netlify.com/drop — live instantly!

Test Locally (Works 100% Offline):
- Run \`npx serve .\` inside the unzipped folder and open the printed URL.
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${sanitizeZipName(project.name)}_html5.zip`;
  return { blob, filename };
}

export async function downloadStandaloneHtml5Zip(
  project: VoksaProject,
  options: StandaloneExportOptions = {}
): Promise<string> {
  const { blob, filename } = await buildStandaloneHtml5ZipBlob(project, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

export function generateDesktopElectronMainJs(
  title: string,
  width: number,
  height: number,
  startFullscreen: boolean
): string {
  return `// Voksa Engine — Standalone PC Desktop Shell (Electron)
const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const APP_DIR = path.join(__dirname, 'app');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

function startLoopbackServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = (req.url || '/').split('?')[0];
      const rel = cleanPath === '/' ? '/index.html' : cleanPath;
      const safePath = path.normalize(path.join(APP_DIR, rel));
      if (!safePath.startsWith(APP_DIR) || !fs.existsSync(safePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(safePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

let staticServer = null;

app.whenReady().then(async () => {
  const started = await startLoopbackServer();
  staticServer = started.server;

  const win = new BrowserWindow({
    title: ${JSON.stringify(title)},
    width: ${Math.max(640, Math.round(width))},
    height: ${Math.max(480, Math.round(height))},
    fullscreen: ${Boolean(startFullscreen)},
    backgroundColor: '#0d0e13',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
    }
  });

  await win.loadURL('http://127.0.0.1:' + started.port + '/index.html');
});

app.on('window-all-closed', () => {
  if (staticServer) staticServer.close();
  if (process.platform !== 'darwin') app.quit();
});
`;
}

export async function buildDesktopElectronZipBlob(
  project: VoksaProject,
  options: DesktopExportOptions = {}
): Promise<{ blob: Blob; filename: string }> {
  const slug = sanitizeZipName(project.name);
  const title = options.title?.trim() || project.name || 'Voksa Game';
  const appId = options.appId?.trim() || `com.voksa.${slug.replace(/[^a-z0-9]/g, '') || 'game'}`;
  const width = options.windowWidth || 1280;
  const height = options.windowHeight || 720;
  const startFullscreen = Boolean(options.startFullscreen);

  const zip = new JSZip();
  const projectJson = JSON.stringify(project, null, 2);

  // 1. Offline web game inside app/
  zip.file(
    'app/index.html',
    generateStandaloneIndexHtml(project, {
      title,
      showRestartButton: options.showRestartButton,
      showControlsBar: options.showControlsBar,
      offlineBundle: true,
      includePwaManifest: false,
    })
  );
  zip.file('app/runtime.js', generateStandaloneRuntimeJs());
  zip.file('app/game-data.json', projectJson);
  zip.file('app/game-data.js', `window.__VOKSA_GAME_DATA__ = ${projectJson};\n`);

  const { OFFLINE_THREE_VENDOR_FILES } = await import(
    'virtual:voksa-offline-three'
  );
  for (const [zipPath, source] of Object.entries(OFFLINE_THREE_VENDOR_FILES)) {
    zip.file(`app/${zipPath}`, source);
  }

  // 2. Electron Desktop Wrapper + Builder config
  zip.file(
    'main.js',
    generateDesktopElectronMainJs(title, width, height, startFullscreen)
  );
  zip.file(
    'package.json',
    JSON.stringify(
      {
        name: slug.replace(/_/g, '-'),
        version: '1.0.0',
        description: `${title} — PC Desktop Game exported from Voksa Engine`,
        main: 'main.js',
        scripts: {
          start: 'electron .',
          'dist:win': 'electron-builder --win portable nsis',
          'dist:mac': 'electron-builder --mac dmg',
          'dist:linux': 'electron-builder --linux AppImage',
        },
        devDependencies: {
          electron: '^34.0.0',
          'electron-builder': '^25.1.8',
        },
        build: {
          appId,
          productName: title,
          directories: { output: 'release' },
          files: ['main.js', 'app/**/*'],
          win: { target: ['portable', 'nsis'] },
          mac: { target: ['dmg'] },
          linux: { target: ['AppImage'] },
        },
      },
      null,
      2
    )
  );

  // 3. 1-Click Local Build Scripts
  zip.file(
    'build-windows.bat',
    `@echo off\r\necho Installing Electron & building Windows .exe for ${title}...\r\ncall npm install\r\ncall npm run dist:win\r\necho Done! Check the "release" folder for your .exe\r\npause\r\n`
  );
  zip.file(
    'build-mac-linux.sh',
    `#!/usr/bin/env bash\nset -e\nnpm install\nif [[ "$OSTYPE" == "darwin"* ]]; then\n  npm run dist:mac\nelse\n  npm run dist:linux\nfi\necho "Done! Check the ./release folder."\n`
  );

  // 4. GitHub Actions Cloud Build Workflow (.exe / .dmg / .AppImage)
  zip.file(
    '.github/workflows/build-desktop.yml',
    `name: Build PC Desktop Executables
on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  build:
    strategy:
      matrix:
        include:
          - os: windows-latest
            cmd: npm run dist:win
            artifact: windows-exe
          - os: macos-latest
            cmd: npm run dist:mac
            artifact: macos-dmg
          - os: ubuntu-latest
            cmd: npm run dist:linux
            artifact: linux-appimage
    runs-on: \${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install
      - run: \${{ matrix.cmd }}
      - uses: actions/upload-artifact@v4
        with:
          name: \${{ matrix.artifact }}
          path: release/*
`
  );

  zip.file(
    'README-PC.txt',
    `Voksa Engine — PC Desktop Export Kit (Windows / macOS / Linux)
Game: ${title}
App ID: ${appId}
Window: ${width}x${height} (Press F11 anytime to toggle Fullscreen)

Option 1 — Build Windows .exe Locally (Requires Node.js 18+):
1. Unzip this folder.
2. Double-click build-windows.bat (or run: npm install && npm run dist:win).
3. Your standalone .exe is generated inside the "release/" folder!

Option 2 — Play Immediately Without Packaging:
- Run: npm install && npm start

Option 3 — Cloud Build (.exe, .dmg, .AppImage via GitHub Actions):
- Push this unzipped folder to a GitHub repository.
- Open the Actions tab -> "Build PC Desktop Executables" -> Download artifacts!
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${slug}_pc_desktop.zip`;
  return { blob, filename };
}

export async function downloadDesktopElectronZip(
  project: VoksaProject,
  options: DesktopExportOptions = {}
): Promise<string> {
  const { blob, filename } = await buildDesktopElectronZipBlob(project, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

export function sanitizeAndroidPackageId(raw: string, fallbackSlug: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '')
    .split('.')
    .filter(Boolean)
    .map((seg) => (/^[a-z]/.test(seg) ? seg : `v${seg}`));
  if (cleaned.length >= 2) return cleaned.join('.');
  const safeSlug = fallbackSlug.toLowerCase().replace(/[^a-z0-9]/g, '') || 'game';
  return `com.voksa.${/^[a-z]/.test(safeSlug) ? safeSlug : `g${safeSlug}`}`;
}

export function generateAndroidCapacitorConfigJson(
  appId: string,
  appName: string
): string {
  return JSON.stringify(
    {
      appId,
      appName,
      webDir: 'www',
      backgroundColor: '#0d0e13',
      server: {
        androidScheme: 'https',
      },
      android: {
        backgroundColor: '#0d0e13',
        allowMixedContent: false,
      },
    },
    null,
    2
  );
}

export function generateAndroidConfigureScript(
  orientation: AndroidOrientation,
  versionName: string,
  versionCode: number
): string {
  const androidOrient =
    orientation === 'landscape'
      ? 'sensorLandscape'
      : orientation === 'portrait'
        ? 'portrait'
        : 'unspecified';
  return `// Auto-configures AndroidManifest.xml orientation & build.gradle version after \`cap add android\`
import fs from 'node:fs';
import path from 'node:path';

const manifestPath = path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (!xml.includes('android:screenOrientation=')) {
    xml = xml.replace(
      /<activity([^>]*MainActivity[^>]*)>/,
      '<activity$1 android:screenOrientation="${androidOrient}">'
    );
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log('[Voksa Android] Applied screenOrientation=${androidOrient}');
  }
}

const gradlePath = path.join('android', 'app', 'build.gradle');
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\\s+\\d+/, 'versionCode ${Math.max(1, Math.trunc(versionCode))}');
  gradle = gradle.replace(/versionName\\s+"[^"]*"/, 'versionName "${versionName.replace(/"/g, '')}"');
  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log('[Voksa Android] Set versionCode=${Math.max(1, Math.trunc(versionCode))} versionName=${versionName}');
}
`;
}

export async function buildAndroidCapacitorZipBlob(
  project: VoksaProject,
  options: AndroidExportOptions = {}
): Promise<{ blob: Blob; filename: string }> {
  const slug = sanitizeZipName(project.name);
  const title = options.title?.trim() || project.name || 'Voksa Game';
  const appId = sanitizeAndroidPackageId(options.appId ?? '', slug);
  const versionName = options.versionName?.trim() || '1.0.0';
  const versionCode = Math.max(1, Math.trunc(options.versionCode ?? 1));
  const orientation: AndroidOrientation = options.orientation ?? 'landscape';

  const zip = new JSZip();
  const projectJson = JSON.stringify(project, null, 2);

  // 1. 100% Offline web game bundle inside www/
  zip.file(
    'www/index.html',
    generateStandaloneIndexHtml(project, {
      title,
      showRestartButton: options.showRestartButton ?? true,
      showControlsBar: options.showControlsBar ?? false,
      offlineBundle: true,
      includePwaManifest: true,
    })
  );
  zip.file('www/runtime.js', generateStandaloneRuntimeJs());
  zip.file('www/game-data.json', projectJson);
  zip.file('www/game-data.js', `window.__VOKSA_GAME_DATA__ = ${projectJson};\n`);
  zip.file(
    'www/manifest.webmanifest',
    generatePwaManifestJson(project, { title })
  );

  const { OFFLINE_THREE_VENDOR_FILES } = await import(
    'virtual:voksa-offline-three'
  );
  for (const [zipPath, source] of Object.entries(OFFLINE_THREE_VENDOR_FILES)) {
    zip.file(`www/${zipPath}`, source);
  }

  // 2. Capacitor 7 Project Manifest + Android Config Script
  zip.file(
    'capacitor.config.json',
    generateAndroidCapacitorConfigJson(appId, title)
  );
  zip.file(
    'scripts/configure-android.mjs',
    generateAndroidConfigureScript(orientation, versionName, versionCode)
  );
  zip.file(
    'package.json',
    JSON.stringify(
      {
        name: `${slug.replace(/_/g, '-')}-android`,
        version: versionName,
        private: true,
        description: `${title} — Android Mobile Game exported from Voksa Engine`,
        scripts: {
          'android:init': 'npx cap add android && node scripts/configure-android.mjs && npx cap sync android',
          'android:sync': 'node scripts/configure-android.mjs && npx cap sync android',
          'android:open': 'npx cap open android',
          'android:apk': 'cd android && ./gradlew assembleDebug',
          'android:aab': 'cd android && ./gradlew bundleRelease',
        },
        dependencies: {
          '@capacitor/core': '^7.0.0',
          '@capacitor/android': '^7.0.0',
        },
        devDependencies: {
          '@capacitor/cli': '^7.0.0',
        },
      },
      null,
      2
    )
  );

  // 3. Local 1-Click Build Scripts (Windows / macOS / Linux)
  zip.file(
    'build-android.bat',
    `@echo off\r\necho [Voksa Engine] Building Android Debug .apk for ${title}...\r\ncall npm install\r\nif not exist android (\r\n  call npx cap add android\r\n)\r\nnode scripts\\configure-android.mjs\r\ncall npx cap sync android\r\ncd android\r\ncall gradlew.bat assembleDebug\r\necho.\r\necho Done! Your APK is at: android\\app\\build\\outputs\\apk\\debug\\app-debug.apk\r\npause\r\n`
  );
  zip.file(
    'build-android.sh',
    `#!/usr/bin/env bash\nset -e\nnpm install\nif [ ! -d "android" ]; then\n  npx cap add android\nfi\nnode scripts/configure-android.mjs\nnpx cap sync android\ncd android\nchmod +x gradlew\n./gradlew assembleDebug\necho "Done! APK: android/app/build/outputs/apk/debug/app-debug.apk"\n`
  );

  // 4. GitHub Actions Zero-Local-SDK Cloud APK Builder!
  zip.file(
    '.github/workflows/build-android-apk.yml',
    `name: Build Android APK
on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 21
      - uses: android-actions/setup-android@v3
      - name: Install Capacitor & Generate Android Project
        run: |
          npm install
          npx cap add android
          node scripts/configure-android.mjs
          npx cap sync android
      - name: Build Debug APK
        run: |
          cd android
          chmod +x gradlew
          ./gradlew assembleDebug
      - name: Upload Installable APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${slug}-android-apk
          path: android/app/build/outputs/apk/debug/*.apk
`
  );

  zip.file(
    'README-ANDROID.txt',
    `Voksa Engine — Android Mobile Export Kit (Capacitor 7 -> .apk / .aab)
Game: ${title}
Package ID: ${appId}
Version: ${versionName} (code ${versionCode})
Orientation: ${orientation}

Option 1 — Zero Android Studio (GitHub Actions Cloud APK Build — Recommended):
1. Unzip this folder and push it to a GitHub repository.
2. Open the "Actions" tab -> "Build Android APK" -> wait ~2 minutes.
3. Download the "${slug}-android-apk" artifact -> install app-debug.apk on your Android phone!

Option 2 — Build Locally on PC (Requires Node.js 20+, JDK 21, and Android SDK):
1. Unzip this folder.
2. Windows: double-click build-android.bat
   macOS/Linux: chmod +x build-android.sh && ./build-android.sh
3. Grab your APK from: android/app/build/outputs/apk/debug/app-debug.apk

Option 3 — Open in Android Studio (for Play Store signed .aab):
- Run: npm install && npm run android:init && npm run android:open
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${slug}_android_apk_kit.zip`;
  return { blob, filename };
}

export async function downloadAndroidCapacitorZip(
  project: VoksaProject,
  options: AndroidExportOptions = {}
): Promise<string> {
  const { blob, filename } = await buildAndroidCapacitorZipBlob(project, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}
