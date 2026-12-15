// Zeichenfläche: Kariertes Papier + Striche in normalisierten Koordinaten (0..1),
// damit dieselbe Zeichnung auf jedem Bildschirm (und später online) gleich aussieht.
import { T, playerColor } from './theme.js';

const WIDTH = 0.016;   // Strichbreite relativ zur Breite
const CELLS = 14;      // Karos über die Breite

export class Board {
  /**
   * @param {HTMLElement} host  Element, das die Fläche ausfüllt
   * @param {object} o  { strokes, aspect, fill (ganze Fläche statt eingepasst) }
   */
  constructor(host, o) {
    this.o = o;
    this.strokes = o.strokes;
    this.aspect = o.aspect;
    this.limit = null;          // Replay: wie viele Punkte je Strich sichtbar (Map) – null = alle
    this.dim = null;            // Replay: Set von Strich-Indizes, die blass gezeichnet werden
    this.turn = null;           // aktiver Zug (Zeichnen)
    this.drawing = null;
    this.host = host;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'board-canvas';
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(host);
    this.layout();
  }

  destroy() { this.ro.disconnect(); this.unbind?.(); }

  layout() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    let w = r.width, h = r.height;
    if (!this.o.fill) {
      if (w / h > this.aspect) w = h * this.aspect; else h = w / this.aspect;
    }
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    Object.assign(this.canvas.style, { width: w + 'px', height: h + 'px' });
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  render() {
    const { ctx, w, h } = this;
    if (!w) return;
    ctx.fillStyle = T.paper;
    ctx.fillRect(0, 0, w, h);
    // Karos
    const cell = w / CELLS;
    ctx.strokeStyle = T.grid;
    ctx.lineWidth = Math.max(1, w / 400);
    ctx.beginPath();
    for (let x = cell; x < w; x += cell) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); }
    for (let y = cell; y < h; y += cell) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); }
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, WIDTH * w);
    this.strokes.forEach((s, i) => {
      // Replay: limit = Anzahl sichtbarer Punkte, auch gebrochen (z. B. 3.4 → 3 Punkte + 40 % bis zum 4.)
      let n = s.pts.length, frac = 0;
      if (this.limit) {
        const l = Math.min(s.pts.length, this.limit.get(i) ?? 0);
        n = Math.floor(l);
        frac = l - n;
      }
      if (n <= 0) return;
      ctx.globalAlpha = this.dim && this.dim.has(i) ? 0.18 : 1;
      ctx.strokeStyle = playerColor(s.p);
      ctx.fillStyle = playerColor(s.p);
      const [x0, y0] = s.pts[0];
      if (n === 1 && !(frac > 0 && s.pts.length > 1)) {
        ctx.beginPath();
        ctx.arc(x0 * w, y0 * h, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(x0 * w, y0 * h);
      for (let k = 1; k < n; k++) ctx.lineTo(s.pts[k][0] * w, s.pts[k][1] * h);
      if (frac > 0 && n < s.pts.length) {
        const [ax, ay] = s.pts[n - 1], [bx, by] = s.pts[n];
        ctx.lineTo((ax + (bx - ax) * frac) * w, (ay + (by - ay) * frac) * h);
      }
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  /** Zeichnen erlauben: player p im Zug turn, max Striche (0 = beliebig). */
  enableDrawing(p, turn, max, onChange) {
    this.turn = turn;
    this.max = max;
    this.player = p;
    this.onChange = onChange;
    const c = this.canvas;
    c.style.touchAction = 'none';
    const pos = e => {
      const r = c.getBoundingClientRect();
      return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
    };
    const down = e => {
      if (this.drawing || !this.canDrawMore || this.locked) return;
      e.preventDefault();
      c.setPointerCapture?.(e.pointerId);
      this.pointer = e.pointerId;
      this.drawing = { p, t: turn, pts: [pos(e)] };
      this.strokes.push(this.drawing);
      this.render();
      onChange('start');
    };
    const move = e => {
      if (!this.drawing || e.pointerId !== this.pointer) return;
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      const pts = this.drawing.pts;
      for (const ev of evs.length ? evs : [e]) {
        const q = pos(ev), last = pts[pts.length - 1];
        if (Math.hypot((q[0] - last[0]) * this.w, (q[1] - last[1]) * this.h) >= 2) pts.push(q);
      }
      this.render();
    };
    const up = e => {
      if (!this.drawing || e.pointerId !== this.pointer) return;
      this.drawing = null;
      onChange('end');
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    this.unbind = () => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
    };
  }

  /** Laufenden Strich sofort beenden (z. B. Zeit um). */
  lock() {
    this.locked = true;
    if (this.drawing) { this.drawing = null; }
    this.unbind?.();
    this.unbind = null;
  }

  get turnCount() { return this.strokes.filter(s => s.t === this.turn).length; }
  get canDrawMore() { return this.max === 0 || this.turnCount < this.max; }
  get isDrawing() { return !!this.drawing; }

  undoTurnStroke() {
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      if (this.strokes[i].t === this.turn) { this.strokes.splice(i, 1); break; }
    }
    this.render();
  }
}
