// Media for the shared canvas, loaded lazily and only when its section is
// nearly on screen.
//
// Nothing here is created at boot: a <video> element that exists is a decoder
// that runs, so the element is built on demand and torn down to a poster when
// the section leaves. Stills negotiate their own format by trying AVIF, then
// WebP, then JPEG - one 404-free fallback chain, no capability sniffing hacks.

const MEDIA = 'public/media/plates/';
const IMG = 'public/img/';

let manifestPromise = null;

export function loadManifest() {
  manifestPromise ||= fetch(`${MEDIA}manifest.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`plate manifest ${r.status}`))));
  return manifestPromise;
}

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(url));
    img.src = url;
  });
}

/** AVIF -> WebP -> JPEG, at the smallest bucket that still covers the viewport. */
export async function loadStill(name, wantPx) {
  const buckets = [1920, 960];
  const bucket = buckets.find((b) => b >= wantPx) || buckets[buckets.length - 1];
  let lastErr;
  for (const ext of ['avif', 'webp', 'jpg']) {
    try {
      const img = await loadImg(`${IMG}${name}-${bucket}.${ext}`);
      return { el: img, w: img.naturalWidth, h: img.naturalHeight, kind: 'still' };
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

/**
 * A looping clip. Costs a decoder for as long as it lives, so the caller is
 * expected to pause it (or drop it) as soon as the section is off screen.
 */
export function createReel(info) {
  const v = document.createElement('video');
  v.muted = true;
  v.defaultMuted = true;
  v.loop = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', '');
  v.setAttribute('muted', '');
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  // the poster is the same real frame, so there is never a blank rectangle
  v.poster = MEDIA + info.poster;
  for (const [url, type] of [[`${MEDIA}${info.webm}`, 'video/webm'],
    [`${MEDIA}${info.mp4}`, 'video/mp4']]) {
    const s = document.createElement('source');
    s.src = url;
    s.type = type;
    v.appendChild(s);
  }
  v.load();
  return {
    el: v, kind: 'reel', w: info.w, h: info.h,
    duration: info.duration, _last: -1,
    /** true when the decoder produced a new frame since the last upload */
    poll() {
      if (v.readyState < 2) return false;
      if (v.currentTime !== this._last) { this._last = v.currentTime; return true; }
      return false;
    },
    /** dips to 0 through the loop wrap so the cut is never visible */
    seam() {
      const d = v.duration || this.duration || 0;
      const t = v.currentTime;
      if (!d) return 1;
      const f = 0.32;
      if (t > d - f) return Math.max(0, (d - t) / f);
      if (t < f) return Math.min(1, t / f);
      return 1;
    },
  };
}

/** Poster frame as a still, for the reduced-motion path and slow connections. */
export async function loadPoster(info) {
  const img = await loadImg(MEDIA + info.poster);
  return { el: img, w: img.naturalWidth, h: img.naturalHeight, kind: 'still' };
}
