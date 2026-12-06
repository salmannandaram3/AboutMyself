// What each section's background is, and how it is treated.
//
// These are looks, not artwork: the pixels come from the supplied photography
// and the supplied clips. A section picks one by name in the HTML (data-plate),
// so re-assigning a background is a one-word edit.
//
//   mode 0  still - cover-fitted photograph, slow drift
//   mode 1  reel  - the room darkened, the clip shown sharp in a framed panel
//
// Optional per-plate settings:
//   focus    [x, y]  uv offset applied after the cover fit, so a subject can be
//                    parked clear of a copy column without re-cropping the file
//   scroll   number  multiplier on the scroll travel (the photo drifts against
//                    the 3D layer as the section passes)

export const PLATES = {
  // About: the red-lit desk frame. The subject sits left, so the plate samples
  // further right (positive focus.x shifts the picture left) and the copy
  // column stays clear of the face. The CSS base photograph below gets the
  // same treatment through baseSize/basePos, so the two layers agree.
  intro: {
    mode: 0,
    still: 'intro',
    zoom: 1.24,
    drift: [0.005, 0.004],
    grade: 0.82,
    vignette: 0.52,
    focus: [0.075, 0.0],
    baseSize: 'auto 115%',
    basePos: '100% 50%',
    scroll: 1.1,
    tintA: [0.030, 0.010, 0.012],
    tintB: [1.0, 0.86, 0.76],
  },
  ferrariWide: {
    mode: 0,
    still: 'ferrari-wide',
    zoom: 1.03,
    drift: [0.011, 0.008],
    grade: 0.98,
    vignette: 0.56,
    tintA: [0.022, 0.012, 0.014],
    tintB: [0.99, 0.89, 0.79],
  },
  ferrariAlt: {
    mode: 0,
    still: 'ferrari',
    zoom: 1.14,
    drift: [0.008, 0.013],
    grade: 1.06,
    vignette: 0.68,
    scroll: 1.4,
    tintA: [0.020, 0.011, 0.015],
    tintB: [0.97, 0.87, 0.77],
  },
  ferrariWideAlt: {
    mode: 0,
    still: 'ferrari-wide',
    zoom: 1.09,
    drift: [0.013, 0.009],
    grade: 1.02,
    vignette: 0.62,
    tintA: [0.024, 0.012, 0.014],
    tintB: [0.99, 0.90, 0.80],
  },
  // Skills: the studio frame, kept bright and almost ungraded because the
  // section is a light scene. The same photograph also becomes the reflection
  // map for the 3D lettering (skillsScene.js).
  skillsBg: {
    mode: 0,
    still: 'skills-bg',
    zoom: 1.08,
    drift: [0.004, 0.003],
    grade: 0.30,
    vignette: 0.18,
    focus: [-0.07, 0.0],
    scroll: 2.6,
    tintA: [0.16, 0.05, 0.06],
    tintB: [1.0, 0.96, 0.92],
  },
};

// Deliberately no video plate here: the walking footage is the hero's, and the
// sections below it are stills only. The shader's REEL mode (mode 1) and the
// poster/loop-seam machinery stay intact for a future section.

/** Which still bucket covers this viewport (device pixels, dpr-capped). */
export function stillWant(vw, vh, dpr) {
  return Math.ceil(Math.max(vw, vh * 1.4) * dpr * 0.75);
}

/**
 * The framed panel the reel is presented in, in normalised screen space.
 * Portrait: centred and tall. Landscape: held to the right, clear of the
 * headline column. The clip is 9:16, so the panel is too.
 */
export function panelRect(vw, vh, portrait) {
  let pw, ph;
  if (portrait) {
    ph = Math.min(vh * 0.54, vw * 0.72 * (16 / 9));
    pw = ph * (9 / 16);
  } else {
    pw = Math.min(vw * 0.29, 430);
    ph = pw * (16 / 9);
    if (ph > vh * 0.84) { ph = vh * 0.84; pw = ph * (9 / 16); }
  }
  const x = portrait ? (vw - pw) / 2 : vw * 0.905 - pw;
  const y = portrait ? vh * 0.5 - ph / 2 : vh * 0.5 - ph / 2;
  return [x / vw, y / vh, pw / vw, ph / vh];
}
