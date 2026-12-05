// Smooth scrolling, vendored (no CDN, no build step).
//
// Lenis is imported dynamically: it is ~30KB and nothing below the hero is
// interactive until the visitor scrolls, so there is no reason to put it on
// the critical path of the opening. Reduced motion never calls this at all -
// the site keeps the browser's own scrolling.

let started = null;
let instance = null;

export function initSmoothScroll() {
  started ||= import('../../public/vendor/lenis/lenis.mjs').then(({ default: Lenis }) => {
    const lenis = new Lenis({
      duration: 1.05,
      wheelMultiplier: 0.92,
      touchMultiplier: 1.1,
      smoothWheel: true,
      // let the hero's own rAF loops keep priority; lenis runs its own ticker
      syncTouch: false,
    });
    const tick = (time) => {
      lenis.raf(time);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    instance = lenis;
    // a tuning handle, like window.__gallery in the hero scenes
    window.__flowScroll = lenis;
    // anchor links must still work: Lenis only takes over the wheel
    return lenis;
  });
  return started;
}

/**
 * Programmatic scroll that honours Lenis when it is running. The carousel and
 * the chapter chips use this so a click moves the page and --sp stays the one
 * source of truth.
 */
export function scrollToY(y) {
  if (instance) {
    instance.scrollTo(y, { duration: 0.95 });
  } else {
    window.scrollTo({ top: y, behavior: 'smooth' });
  }
}
