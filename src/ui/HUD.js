const $ = (id) => document.getElementById(id);

/** DOM overlay: broadcast scoreboard, speed gun, banners, timing feedback and control panels. */
export class HUD {
  constructor() {
    this.el = {
      hud: $('hud'), menu: $('menu'), settings: $('settings'), pause: $('pause'), result: $('result'), loading: $('loading'),
      banner: $('banner'), bannerMain: $('banner-main'), bannerSub: $('banner-sub'), timing: $('timing'),
      speedGun: $('speed-gun'), speedVal: $('speed-val'), deliveryName: $('delivery-name'),
      batControls: $('bat-controls'), bowlControls: $('bowl-controls'), modeLabel: $('mode-label'),
      next: $('next-btn'), fps: $('fps-meter'), needle: $('meter-needle'), bowlBtn: $('bowl-btn'),
      loft: $('loft-btn'),
    };
    this.bannerTimer = null;
    this.timingTimer = null;
  }

  show(id, on = true) { (this.el[id] || $(id)).classList.toggle('hidden', !on); }

  setLoading(p, text) {
    $('load-fill').style.width = `${Math.round(p * 100)}%`;
    if (text) $('load-text').textContent = text;
  }

  mode(label) { this.el.modeLabel.textContent = label; }

  banner(main, sub = '', { out = false, ms = 2200 } = {}) {
    const b = this.el.banner;
    b.classList.remove('hidden', 'out');
    if (out) b.classList.add('out');
    this.el.bannerMain.textContent = main;
    this.el.bannerSub.textContent = sub;
    // restart animation
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
  }

  timing(text, cls) {
    const t = this.el.timing;
    t.className = cls;
    t.textContent = text;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    clearTimeout(this.timingTimer);
    this.timingTimer = setTimeout(() => t.classList.add('hidden'), 1300);
  }

  speed(kph, name) {
    this.el.speedGun.classList.remove('hidden');
    this.el.speedVal.textContent = kph.toFixed(1);
    this.el.deliveryName.textContent = name;
  }

  hideSpeed() { this.el.speedGun.classList.add('hidden'); }

  scoreboard(match) {
    const inn = match.inn;
    $('sb-team').textContent = inn.bat.short;
    $('sb-runs').textContent = inn.runs;
    $('sb-wkts').textContent = inn.wkts;
    $('sb-overs').textContent = inn.oversText;
    const s = inn.batters[inn.striker], ns = inn.batters[inn.nonStriker];
    $('sb-bat1').textContent = s.name;
    $('sb-bat1-score').textContent = `${s.runs} (${s.balls})`;
    $('sb-bat2').textContent = ns.name;
    $('sb-bat2-score').textContent = `${ns.runs} (${ns.balls})`;
    const b = inn.bowler;
    $('sb-bowler').textContent = b.name;
    $('sb-bowl-fig').textContent = `${b.wkts}-${b.runs} (${Math.floor(b.balls / 6)}.${b.balls % 6})`;
    $('sb-this-over').innerHTML = inn.thisOver.slice(-6).map((o) => `<span class="${o.cls}">${o.mark}</span>`).join('');
    $('sb-extra').textContent = match.needText();
    $('sb-extra').classList.toggle('free-hit', !!inn.freeHit);
    $('sb-team').parentElement.style.background = inn.bat.id === 'A'
      ? 'linear-gradient(180deg,#1a6cff,#0b3fa8)' : 'linear-gradient(180deg,#f4c20d,#b58a00)';
  }

  runButton(show, label, armed) {
    const b = document.getElementById('run-btn');
    b.classList.toggle('hidden', !show);
    b.classList.toggle('armed', !!armed);
    b.textContent = label;
  }

  meter(v) { this.el.needle.style.bottom = `${v * 100}%`; }

  fps(engine) {
    this.el.fps.textContent = `${Math.round(engine.fps)} FPS · ${engine.preset.name.toUpperCase()} ${Math.round(engine.renderScale * 100)}%`;
  }
}
