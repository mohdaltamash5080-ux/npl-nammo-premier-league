import './ui/styles.css';
import { Engine } from './core/Engine.js';
import { loadSettings, saveSettings } from './core/Settings.js';
import { AssetManager, loadedSummary } from './core/AssetManager.js';
import { HUD } from './ui/HUD.js';
import { Input } from './ui/Input.js';
import { AudioManager } from './audio/AudioManager.js';
import { Game } from './Game.js';

const $ = (id) => document.getElementById(id);
const settings = loadSettings();
const hud = new HUD();
const audio = new AudioManager();
audio.enabled = settings.sound;

async function boot() {
  let engine;
  try {
    engine = new Engine($('game'), settings);
  } catch (e) {
    $('load-text').textContent = 'This game needs WebGL 2. Please use an up-to-date browser.';
    console.error(e);
    return;
  }
  hud.setLoading(0.1, 'Loading assets…');
  const assetMgr = new AssetManager(engine.renderer);
  const assets = await assetMgr.loadAll((p, k) => hud.setLoading(0.1 + p * 0.3, `Checking ${k}…`));
  console.info('[assets]', loadedSummary(assets));
  hud.setLoading(0.45, 'Building stadium…');
  await nextFrame();

  const game = new Game(engine, assets, hud, audio, settings);
  window.__game = game; // handy for debugging
  hud.setLoading(0.8, 'Compiling shaders…');
  await nextFrame();
  engine.renderer.compile(engine.scene, engine.camera);
  hud.setLoading(1, 'Ready');
  $('gpu-info').textContent = `${engine.gpuName.slice(0, 40)} → ${engine.detected.quality.toUpperCase()}`;

  // ---------------------------------------------------------------- input
  const input = new Input($('game'));
  input.on('swipe', (e) => game.onSwipe(e, engine.camera));
  input.on('tap', (e) => game.onTap(e));
  input.on('drag', (e) => game.onDrag(e, engine.camera));
  input.on('down', () => audio.unlock());

  // ---------------------------------------------------------------- menus
  const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
  setTimeout(() => { show('loading', false); show('menu'); }, 350);

  document.querySelectorAll('#menu [data-mode]').forEach((b) => b.addEventListener('click', () => {
    audio.unlock();
    audio.click();
    goFullscreen();
    const overs = Number($('overs-select').value);
    settings.overs = overs; saveSettings(settings);
    show('menu', false);
    show('hud');
    game.start(b.dataset.mode, overs);
  }));
  $('overs-select').value = String(settings.overs);

  // settings panel
  const segs = {
    'quality-seg': ['q', settings.quality, (v) => { settings.quality = v; engine.applyQuality(v); }],
    'fps-seg': ['fps', String(settings.targetFps), (v) => { settings.targetFps = Number(v); }],
    'adaptive-seg': ['a', settings.adaptive ? '1' : '0', (v) => { settings.adaptive = v === '1'; if (!settings.adaptive) { engine.renderScale = 1; engine.resize(); } }],
    'sound-seg': ['s', settings.sound ? '1' : '0', (v) => { settings.sound = v === '1'; audio.setEnabled(settings.sound); }],
    'replay-seg': ['r', settings.replays, (v) => { settings.replays = v; }],
    'running-seg': ['run', settings.running, (v) => { settings.running = v; }],
  };
  for (const [id, [key, cur, fn]] of Object.entries(segs)) {
    const btns = $(id).querySelectorAll('button');
    const mark = (v) => btns.forEach((b) => b.classList.toggle('active', b.dataset[key] === v));
    mark(cur);
    btns.forEach((b) => b.addEventListener('click', () => { mark(b.dataset[key]); fn(b.dataset[key]); saveSettings(settings); }));
  }
  let settingsReturn = 'menu';
  $('settings-open').onclick = () => { settingsReturn = 'menu'; show('menu', false); show('settings'); };
  $('pause-settings').onclick = () => { settingsReturn = 'pause'; show('pause', false); show('settings'); };
  $('settings-close').onclick = () => { show('settings', false); show(settingsReturn); };

  // pause
  $('pause-btn').onclick = () => { game.paused = true; show('pause'); };
  $('resume-btn').onclick = () => { game.paused = false; show('pause', false); };
  const quit = () => {
    game.paused = false;
    show('pause', false); show('result', false); show('hud', false); show('menu');
    game.quit();
  };
  $('quit-btn').onclick = quit;
  game.onQuit = quit;

  // innings break / result
  game.onInningsEnd = (r, finished) => {
    $('result-title').textContent = r.title;
    $('result-text').textContent = r.text;
    $('result-btn').textContent = finished ? 'MAIN MENU' : 'START 2ND INNINGS';
    show('result');
    if (finished) { game.fireworks.show(8); game.stadium.cheer(1, 5); audio.cheer(1, 4); }
  };
  $('result-btn').onclick = () => { show('result', false); game.continueAfterBreak(); };

  // HUD buttons
  $('cam-btn').onclick = () => { const v = game.toggleCamera(); hud.timing(v === 'batter' ? 'BATTER CAM' : 'BROADCAST CAM', 'good'); };
  $('replay-btn').onclick = () => { if (game.phase === 'replay') game.skipReplay(); };
  $('next-btn').onclick = () => game.skipReplay();
  $('loft-btn').onclick = (e) => {
    e.stopPropagation();
    game.ui.loft = !game.ui.loft;
    $('loft-btn').classList.toggle('on', game.ui.loft);
    $('loft-btn').querySelector('span').textContent = game.ui.loft ? 'ON · AIR' : 'OFF · SIXES';
  };
  document.querySelectorAll('[data-foot]').forEach((b) => b.addEventListener('click', () => {
    game.ui.foot = b.dataset.foot;
    document.querySelectorAll('[data-foot]').forEach((x) => x.classList.toggle('active', x === b));
  }));
  document.querySelectorAll('#delivery-types button').forEach((b) => b.addEventListener('click', () => {
    game.setDeliveryType(b.dataset.type);
    document.querySelectorAll('#delivery-types button').forEach((x) => x.classList.toggle('active', x === b));
  }));
  document.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => {
    game.setSide(b.dataset.side);
    document.querySelectorAll('[data-side]').forEach((x) => x.classList.toggle('active', x === b));
  }));
  $('bowl-btn').onclick = () => game.bowlPress();
  $('run-btn').addEventListener('pointerdown', (e) => { e.stopPropagation(); game.callRun(); });
  addEventListener('keydown', (e) => { if (e.code === 'KeyR') game.callRun(); });
  addEventListener('keydown', (e) => { if (e.code === 'KeyB') game.bowlPress(); });

  // ---------------------------------------------------------------- loop
  let last = performance.now();
  let fpsTimer = 0;
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    // 30 FPS cap when requested (saves battery on phones)
    if (settings.targetFps === 30) {
      acc += dt;
      if (acc < 1 / 31) { last = now; return; }
      last = now;
      const step = acc; acc = 0;
      tick(step);
      return;
    }
    last = now;
    tick(dt);
  }
  function tick(dt) {
    engine.adapt(dt);
    game.update(dt);
    fpsTimer += dt;
    if (fpsTimer > 0.5) { fpsTimer = 0; hud.fps(engine); }
  }
  requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.phase !== 'menu') { game.paused = true; show('pause'); }
  });
}

function nextFrame() { return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); }

function goFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen && matchMedia('(pointer: coarse)').matches) {
    el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  }
}

// ---------------------------------------------------------------- PWA
let deferredPrompt;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  $('install-btn').classList.remove('hidden');
});
$('install-btn').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $('install-btn').classList.add('hidden');
});
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

boot();
