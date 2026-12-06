// Lifecycle for the shared canvas.
//
// Rules it exists to enforce:
//   - one GL context for the whole page below the hero
//   - nothing loads until its section is within ~1.2 viewports
//   - no decoding and no rendering for sections that are not on screen
//   - prefers-reduced-motion gets a static frame, no drift, no autoplay
//
// The canvas paints the plate of whichever section owns the viewport centre,
// and crossfades to the neighbour as that centre crosses a section boundary.
// A fixed canvas cannot "scroll", so the crossfade is what makes the change
// read as a dissolve rather than a cut.

import { FlowStage } from './stage.js?v=2026-12-06.194234';
import { PLATES, stillWant, panelRect } from './plates.js?v=2026-12-06.194234';
import { loadManifest, loadStill, createReel, loadPoster } from './media.js?v=2026-12-06.194234';
import { initSmoothScroll } from './scroll.js?v=2026-12-06.194234';

const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const FADE_COVERAGE = 0.26;   // viewport coverage over which a plate dissolves in

export function bootFlow() {
  const canvas = document.getElementById('flow-stage');
  if (!canvas) return;

  const list = [...document.querySelectorAll('[data-plate]')]
    .map((el) => ({ el, id: el.dataset.plate, def: PLATES[el.dataset.plate], src: null, loading: false }))
    .filter((s) => s.def);

  // Base photographs for every section: ensures images are always visible even
  // if the WebGL canvas fails to initialise or never becomes live (common on
  // mobile GPUs). The canvas paints the graded version on top when available.
  function applyBaseImages() {
    // pick the bucket that covers this screen, so the photo is not upscaled
    const want = Math.max(window.innerWidth, window.innerHeight)
      * Math.min(window.devicePixelRatio || 1, 2);
    const bucket = want > 960 ? 1920 : 960;
    for (const el of document.querySelectorAll('[data-plate]')) {
      const def = PLATES[el.dataset.plate];
      if (!def || !def.still) continue;
      // Pinned sections are several viewports tall, so `cover` on the section
      // would magnify the photo many times over (it reads as blurred). Put the
      // photo on the sticky stage that actually fills the viewport instead.
      const target = el.querySelector('.skills-stage, .proj-sticky') || el;
      // Portrait screens cannot show a wide photograph's left side at all, so
      // the subject-composition settings only apply to landscape frames.
      const landscape = window.innerWidth / window.innerHeight > 1.05;
      target.style.backgroundImage = `url('public/img/${def.still}-${bucket}.jpg')`;
      target.style.backgroundSize = (landscape && def.baseSize) || 'cover';
      target.style.backgroundPosition = (landscape && def.basePos) || '50% 50%';
      target.style.backgroundRepeat = 'no-repeat';
    }
  }
  applyBaseImages();

  let stage;
  try {
    stage = new FlowStage(canvas);
  } catch (e) {
    console.error('[flow] stage failed to initialise', e);
    document.documentElement.classList.add('is-noflow');
    return;
  }
  if (!stage.ok) {
    console.warn('[flow] WebGL unavailable; sections use base photographs');
    document.documentElement.classList.add('is-noflow');
    return;
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    document.documentElement.classList.add('is-noflow');
  }, { once: true });

  let reduced = reduceMQ.matches;
  reduceMQ.addEventListener?.('change', (e) => {
    reduced = e.matches;
    schedule();
  });

  stage.loadTextures().catch(() => {});

  const t0 = performance.now();
  let raf = 0;
  let live = 0;          // how many sections currently intersect the viewport

  // ---------------------------------------------------------------- layout
  function measure() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    stage.resize(vw, vh);
    const portrait = vh / vw > 1.05;
    const panel = panelRect(vw, vh, portrait);
    const sy = window.scrollY;
    for (const s of list) {
      const r = s.el.getBoundingClientRect();
      s.top = r.top + sy;
      s.height = Math.max(1, r.height);
      s.def.panel = panel;
    }
    schedule();
  }

  // ------------------------------------------------------------ media load
  async function ensure(s) {
    if (s.src || s.loading) return;
    s.loading = true;
    try {
      if (s.def.mode === 1) {
        const man = await loadManifest();
        const info = man.video[s.def.clip];
        if (!info) throw new Error(`no clip ${s.def.clip}`);
        s.src = reduced ? await loadPoster(info) : createReel(info);
        // the poster doubles as the frame shown until the decoder delivers one
        if (!reduced) loadPoster(info).then((p) => { s.src.fallback = p.el; }).catch(() => {});
      } else {
        s.src = await loadStill(s.def.still,
          stillWant(window.innerWidth, window.innerHeight, Math.min(devicePixelRatio || 1, 1.75)));
      }
    } catch (e) {
      console.warn('[flow] plate unavailable:', s.id, e);
    } finally {
      s.loading = false;
      schedule();
    }
  }

  // ------------------------------------------------------------- observers
  if ('IntersectionObserver' in window) {
    // load a little early so a plate is decoded before it is needed
    const pre = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const s = list.find((x) => x.el === e.target);
        if (s) ensure(s);
      }
    }, { rootMargin: '120% 0px' });

    const on = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const s = list.find((x) => x.el === e.target);
        if (!s) continue;
        s.onScreen = e.isIntersecting;
        if (e.isIntersecting) ensure(s);
      }
      live = list.filter((x) => x.onScreen).length;
      canvas.classList.toggle('is-live', live > 0);
      syncLoop();
    }, { threshold: 0 });

    for (const s of list) { pre.observe(s.el); on.observe(s.el); }
  } else {
    for (const s of list) ensure(s);
  }

  // --------------------------------------------------------------- drawing
  function paint(t) {
    stage.clear();
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const sy = window.scrollY;
    const drawn = new Set();

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s.src) continue;

      // the band of the viewport this section actually occupies right now
      const topPx = s.top - sy;
      const bandTop = Math.max(0, topPx);
      const bandBot = Math.min(vh, topPx + s.height);
      if (bandBot - bandTop < 2) continue;

      const clip = { x: 0, y: bandTop, w: vw, h: bandBot - bandTop };
      const coverage = (bandBot - bandTop) / vh;
      const prev = i > 0 ? list[i - 1] : null;
      // a section arriving from below dissolves over the plate it replaces;
      // the first one simply wipes in, because the hero is behind it
      const fade = prev && prev.src ? Math.min(1, coverage / FADE_COVERAGE) : 1;

      if (prev && prev.src && fade < 1) {
        stage.draw(prev.def, prev.src, { time: t, progress: 1, fade: 1, clip });
        drawn.add(prev);
      }

      const u = Math.min(1, Math.max(0, (sy + vh * 0.5 - s.top) / s.height));
      let f = fade;
      // hide a video's loop wrap rather than cutting on it
      if (s.src.kind === 'reel') f *= s.src.seam();
      stage.draw(s.def, s.src, { time: t, progress: u, fade: f, clip });
      drawn.add(s);
    }

    // decode only what is being looked at
    for (const x of list) {
      if (!x.src || x.src.kind !== 'reel') continue;
      const on = drawn.has(x);
      if (on && !reduced) { if (x.src.el.paused) x.src.el.play().catch(() => {}); }
      else if (!x.src.el.paused) x.src.el.pause();
    }
  }

  function schedule() {
    if (reduced) {
      // reduced motion is one static frame, redrawn only when the layout or the
      // scroll position moves - never a loop, never drifting
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { raf = 0; paint(0); });
      return;
    }
    syncLoop();
  }

  function syncLoop() {
    if (reduced) { schedule(); return; }
    const want = !document.hidden && live > 0;
    if (want && !raf) {
      raf = requestAnimationFrame(frame);
    } else if (!want && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      for (const x of list) {
        if (x.src && x.src.kind === 'reel' && !x.src.el.paused) x.src.el.pause();
      }
    }
  }

  function frame(now) {
    raf = 0;
    if (document.hidden || live === 0) return;
    paint((now - t0) / 1000);
    raf = requestAnimationFrame(frame);
  }

  // --------------------------------------------------------------- plumbing
  let resizeId = 0;
  const onResize = () => {
    clearTimeout(resizeId);
    resizeId = setTimeout(measure, 140);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(measure, 220));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else {
      syncLoop();
    }
  });

  // reduced motion has no loop to move the plate, so a scroll has to redraw it
  window.addEventListener('scroll', () => {
    if (reduced) schedule();
  }, { passive: true });

  if ('ResizeObserver' in window && list.length) {
    // section heights move as their own content loads; plates must follow
    const ro = new ResizeObserver(() => measure());
    for (const s of list) ro.observe(s.el);
  }

  // first paint after fonts and the first images have settled
  measure();
  if (document.fonts?.ready) document.fonts.ready.then(() => setTimeout(measure, 60));
  window.addEventListener('load', () => setTimeout(measure, 120));

  if (!reduced) initSmoothScroll().catch(() => {});
  return { measure, list };
}
