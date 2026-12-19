// Unified touch / mouse gesture input on the game canvas: swipes, taps and drags.

export class Input {
  constructor(el) {
    this.el = el;
    this.handlers = { swipe: [], tap: [], drag: [], down: [], up: [] };
    this.active = null;
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    addEventListener('pointermove', (e) => this.onMove(e));
    addEventListener('pointerup', (e) => this.onUp(e));
    addEventListener('pointercancel', (e) => this.onUp(e));
    // keyboard for desktop testing: arrows = direction, space = defend, L = loft
    this.keys = new Set();
    addEventListener('keydown', (e) => this.onKey(e, true));
    addEventListener('keyup', (e) => this.onKey(e, false));
  }

  on(type, fn) { this.handlers[type].push(fn); }
  emit(type, ev) { for (const fn of this.handlers[type]) fn(ev); }

  onDown(e) {
    if (this.active) return;
    this.active = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), fired: false };
    this.emit('down', { x: e.clientX, y: e.clientY });
    this.emit('drag', { x: e.clientX, y: e.clientY, start: true });
  }

  onMove(e) {
    const a = this.active;
    if (!a || a.id !== e.pointerId) return;
    a.x = e.clientX; a.y = e.clientY;
    this.emit('drag', { x: a.x, y: a.y });
    // fire swipes early (on movement) so batting feels instant
    const dx = a.x - a.x0, dy = a.y - a.y0;
    const len = Math.hypot(dx, dy);
    const scale = Math.min(innerWidth, innerHeight);
    if (!a.fired && len > scale * 0.07) {
      a.fired = true;
      this.emit('swipe', { dx, dy, len: len / scale, dur: (performance.now() - a.t0) / 1000 });
    }
  }

  onUp(e) {
    const a = this.active;
    if (!a || a.id !== e.pointerId) return;
    this.active = null;
    this.emit('up', { x: a.x, y: a.y });
    if (a.fired) return;
    const dx = a.x - a.x0, dy = a.y - a.y0;
    const len = Math.hypot(dx, dy);
    const scale = Math.min(innerWidth, innerHeight);
    if (len < scale * 0.04) this.emit('tap', { x: a.x, y: a.y });
    else this.emit('swipe', { dx, dy, len: len / scale, dur: (performance.now() - a.t0) / 1000 });
  }

  onKey(e, down) {
    if (!down) return;
    const map = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      KeyQ: [-1, 1], KeyE: [1, 1], KeyZ: [-1, -1], KeyC: [1, -1], KeyS: [0, 1],
    };
    if (map[e.code]) {
      const [x, y] = map[e.code];
      this.emit('swipe', { dx: x * 100, dy: y * 100, len: 0.3, dur: 0.1, key: true });
    } else if (e.code === 'Space') {
      this.emit('tap', { x: innerWidth / 2, y: innerHeight / 2, key: true });
    }
  }
}
