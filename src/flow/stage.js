// The shared canvas.
//
// ONE WebGL context for every post-hero section. It is fixed to the viewport
// and transparent: the sections themselves stay transparent, so the canvas
// shows through beneath them. Sections never touch GL - boot.js decides which
// plate is on screen and hands it here.
//
// Premultiplied throughout, matching the hero compositor's blend mode.

import {
  createGL, program, unitQuad, texture, upload, bind, loadImage,
} from '../gl/renderer.js?v=2026-12-06.162245';
import { VERT, FRAG_PLATE } from './shaders.js?v=2026-12-06.162245';

const MAX_DPR = 1.75;      // the budget's cap, shared with the hero
const MAX_PIXELS = 2.6e6;  // a 4K window at 1.75 still fits comfortably

export class FlowStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = createGL(canvas, { alpha: true });
    this.ok = !!this.gl;
    this.texture = null;
    if (!this.ok) return;

    const gl = this.gl;
    this.quad = unitQuad(gl);
    this.prog = program(gl, VERT, FRAG_PLATE, 'plate');
    this.grain = texture(gl, { wrap: 'repeat' });
    this.tex = texture(gl);
    this.res = [1, 1];
    this.size = [1, 1];
  }

  async loadTextures() {
    if (!this.ok) return;
    const grain = await loadImage('public/tex/grain.png');
    upload(this.gl, this.grain, grain);
  }

  /** Device-pixel drawing buffer for a CSS viewport, dpr capped. */
  resize(w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    let W = Math.round(w * dpr);
    let H = Math.round(h * dpr);
    const over = Math.sqrt((W * H) / MAX_PIXELS);
    if (over > 1) { W = Math.round(W / over); H = Math.round(H / over); }
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.size = [w, h];
    this.res = [W, H];
    this.dpr = W / w;
    this.gl.viewport(0, 0, W, H);
  }

  clear() {
    if (!this.ok) return;
    const gl = this.gl;
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Draw one plate.
   * src: { el, w, h, kind } - an <img> or a <video>; poll() tells us when a new
   * video frame is available so we never re-upload the same frame.
   */
  draw(def, src, { time, progress, fade, clip }) {
    if (!this.ok || !src) return;
    const gl = this.gl;
    gl.bindVertexArray(this.quad);

    // The plate is a fullscreen quad, but a section only owns part of the
    // viewport while it is entering or leaving. clip (CSS px, top-left origin)
    // is that band; without it the plate would paint over the hero behind it.
    if (clip) {
      const x = Math.round(clip.x * this.dpr);
      const y = Math.round(clip.y * this.dpr);
      const w = Math.max(1, Math.round(clip.w * this.dpr));
      const h = Math.max(1, Math.round(clip.h * this.dpr));
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, this.res[1] - y - h, w, h);
    } else {
      gl.disable(gl.SCISSOR_TEST);
    }

    if (src.kind === 'reel') {
      // one upload per decoded frame, never one per rAF
      if (src.poll()) { upload(gl, this.tex, src.el); src.got = true; }
      // until the decoder produces a frame, show the poster instead of the
      // 1x1 placeholder texture (which would read as a black hole)
      else if (!src.got && src.fallback && this.texture !== src.fallback) {
        upload(gl, this.tex, src.fallback);
        this.texture = src.fallback;
      }
    } else if (this.texture !== src.el) {
      upload(gl, this.tex, src.el);
      this.texture = src.el;
    }

    const p = this.prog;
    gl.useProgram(p.p);
    gl.uniform1i(p.u.uTex, bind(gl, this.tex, 0));
    gl.uniform1i(p.u.uGrain, bind(gl, this.grain, 1));
    gl.uniform2f(p.u.uRes, this.res[0], this.res[1]);
    gl.uniform2f(p.u.uMedia, src.w || 1, src.h || 1);
    gl.uniform1f(p.u.uTime, time);
    gl.uniform1f(p.u.uProgress, progress);
    gl.uniform1f(p.u.uFade, fade);
    gl.uniform1f(p.u.uMode, def.mode || 0);
    gl.uniform1f(p.u.uZoom, def.zoom || 1.03);
    gl.uniform1f(p.u.uGrade, def.grade ?? 1);
    gl.uniform1f(p.u.uVignette, def.vignette ?? 0.6);
    gl.uniform2f(p.u.uDrift, ...(def.drift || [0.01, 0.01]));
    gl.uniform2f(p.u.uFocus, ...(def.focus || [0, 0]));
    gl.uniform1f(p.u.uScroll, def.scroll ?? 1);
    gl.uniform3f(p.u.uTintA, ...(def.tintA || [0.02, 0.012, 0.016]));
    gl.uniform3f(p.u.uTintB, ...(def.tintB || [0.96, 0.9, 0.83]));
    const panel = def.panel || [0, 0, 1, 1];
    gl.uniform4f(p.u.uPanel, panel[0], panel[1], panel[2], panel[3]);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
  }
}
