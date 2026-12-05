// Lazy access to the vendored animation libraries.
//
// Both are dynamic imports on purpose. Three.js is ~600KB and GSAP + the
// ScrollTrigger plugin are another ~120KB; neither is needed for the hero or
// for first paint, so they are fetched only when a section that actually uses
// them comes near the viewport.

let threeMod = null;
let motionMod = null;

/** Resolves to the three namespace (module served from public/vendor). */
export function loadThree() {
  threeMod ||= import('../../public/vendor/three/three.module.js');
  return threeMod;
}

/** Resolves to { gsap, ScrollTrigger }, registered with each other. */
export function loadMotion() {
  motionMod ||= Promise.all([
    import('../../public/vendor/gsap/index.js'),
    import('../../public/vendor/gsap/ScrollTrigger.js'),
  ]).then(([core, st]) => {
    const { gsap } = core;
    const { ScrollTrigger } = st;
    gsap.registerPlugin(ScrollTrigger);
    return { gsap, ScrollTrigger };
  });
  return motionMod;
}

/**
 * Resolve a promise once `el` is within `margin` of the viewport.
 * Used to gate the heavy libraries behind the section that needs them.
 */
export function whenNear(el, margin = '150%') {
  return new Promise((resolve) => {
    if (!el) { resolve(null); return; }
    if (!('IntersectionObserver' in window)) { resolve(el); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); resolve(el); }
    }, { rootMargin: `${margin} 0px` });
    io.observe(el);
  });
}
