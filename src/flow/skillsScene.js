// Skills in motion: a small Three.js scene built from the vendored build.
//
// Real extruded Anton lettering, lit like a studio car shot, floating over the
// studio photograph. The photograph itself (blurred, downscaled) is the
// environment map, so the red wall and the white wall show up in the clearcoat
// instead of a separate HDRI being fetched.
//
// The letterforms come from public/media/fonts/anton.typeface.json, generated
// by tools/build_anton_typeface.py from the same woff2 the page already loads.
// No font loader or addon is required: the outlines are parsed here into
// THREE.ShapePath and extruded with the core ExtrudeGeometry.
//
// The module is imported lazily by scenes.js, only when #skills is near. It
// exposes a tiny API: setProgress, setActive, setPointer, dispose.

import * as THREE from 'three';

const FONT_URL = 'public/media/fonts/anton.typeface.json';
const ENV_URL = 'public/img/skills-bg-960.jpg';
const FOV = 30;

export async function createSkillsScene({ section, canvas }) {
  const groups = [...section.querySelectorAll('.skill-group')];
  if (!groups.length) throw new Error('no skill groups');

  const chapters = groups.map((g) => ({
    name: (g.querySelector('h3')?.firstChild?.textContent || '').trim(),
    words: [...g.querySelectorAll('.skill-tags > li')].map((li) => li.textContent.trim()),
  }));

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = () => matchMedia('(max-width: 900px)').matches;

  // ------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    premultipliedAlpha: true,
  });
  renderer.setClearAlpha(0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
  const dist = 11;
  camera.position.set(0, 0, dist);

  // ------------------------------------------------------------- typeface
  const res = await fetch(FONT_URL);
  if (!res.ok) throw new Error('typeface ' + res.status);
  const typeface = await res.json();
  const UPEM = typeface.unitsPerEm || 1000;
  const CAP = typeface.capHeight || UPEM * 0.73;

  // ---------------------------------------------------------- environment
  let envRT = null;
  let pmrem = null;
  try {
    const img = await loadImage(ENV_URL);
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.filter = 'blur(5px)';
    // cover-fit the photo into the panorama strip
    const s = Math.max(c.width / img.width, c.height / img.height);
    const w = img.width * s;
    const h = img.height * s;
    ctx.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    pmrem = new THREE.PMREMGenerator(renderer);
    envRT = pmrem.fromEquirectangular(tex);
    scene.environment = envRT.texture;
    tex.dispose();
  } catch (e) {
    // no reflection map: the lights still model the type, so nothing breaks
    scene.environment = null;
  }

  // ------------------------------------------------------------- lighting
  const hemi = new THREE.HemisphereLight(0xfff2e4, 0x1b090c, 0.55);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffe3c6, 3.1);
  key.position.set(-5, 6, 7);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xff2a44, 0.9);
  rim.position.set(6, -1, 4);
  scene.add(rim);

  const sweep = new THREE.PointLight(0xfff4e8, 8, 26, 2);
  sweep.position.set(-5, 2.4, 3);
  scene.add(sweep);

  // --------------------------------------------------------------- lettering
  const matPearl = () => new THREE.MeshPhysicalMaterial({
    color: 0xf3ece3,
    metalness: 0.16,
    roughness: 0.17,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.4,
    transparent: true,
    opacity: 1,
  });

  const matRed = () => new THREE.MeshPhysicalMaterial({
    color: 0xb51226,
    metalness: 0.3,
    roughness: 0.19,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.15,
    transparent: true,
    opacity: 1,
  });

  const geometries = [];
  const materials = [];
  const chapterGroups = [];

  function glyphOf(ch) {
    return typeface.glyphs[ch] || typeface.glyphs[ch.toUpperCase()] || typeface.glyphs[' '];
  }

  function advanceOf(ch, scale) {
    const g = glyphOf(ch);
    return ((g && g.advance) || UPEM * 0.3) * scale;
  }

  function measure(text, scale) {
    let w = 0;
    for (const ch of text) w += advanceOf(ch, scale);
    return w;
  }

  /** One line of text -> one ExtrudeGeometry, centred on x, baseline y = 0. */
  function lineGeometry(text, scale) {
    const sp = new THREE.ShapePath();
    let pen = 0;
    for (const ch of text) {
      const g = glyphOf(ch);
      if (g && g.path) {
        let i = 0;
        const t = g.path.split(' ');
        while (i < t.length) {
          const c = t[i++];
          if (c === 'M') {
            sp.moveTo((+t[i++] + pen) * scale, +t[i++] * scale);
          } else if (c === 'L') {
            sp.lineTo((+t[i++] + pen) * scale, +t[i++] * scale);
          } else if (c === 'Q') {
            const cx = +t[i++] + pen, cy = +t[i++];
            const x = +t[i++] + pen, y = +t[i++];
            sp.quadraticCurveTo(cx * scale, cy * scale, x * scale, y * scale);
          } else if (c === 'C') {
            const c1x = +t[i++] + pen, c1y = +t[i++];
            const c2x = +t[i++] + pen, c2y = +t[i++];
            const x = +t[i++] + pen, y = +t[i++];
            sp.bezierCurveTo(c1x * scale, c1y * scale, c2x * scale, c2y * scale, x * scale, y * scale);
          } else {
            // 'Z' closes implicitly; skip any unknown token safely
            if (c !== 'Z') i++;
          }
        }
      }
      pen += g ? g.advance : UPEM * 0.3;
    }

    const shapes = sp.toShapes(false);
    if (!shapes.length) return null;

    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth: 0.15,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.013,
      bevelSegments: 3,
      curveSegments: 7,
      steps: 1,
    });
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);
    geometries.push(geo);
    return geo;
  }

  /** Break a skill into lines that keep the cap height; never shrink it. */
  function wrap(text, scale, maxWidth) {
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? cur + ' ' + w : w;
      if (measure(next, scale) > maxWidth && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /** Build one chapter group; returns nothing, pushes into chapterGroups. */
  function buildChapter(index, maxWidth, cap, anchorX, anchorY, title) {
    const group = new THREE.Group();
    const scale = cap / CAP;
    const lh = cap * 1.28;
    const mats = [];
    const meshes = [];

    const lines = [];
    for (const word of (title ? [title] : chapters[index].words)) {
      for (const ln of wrap(word, scale, maxWidth)) lines.push(ln);
    }

    const total = (lines.length - 1) * lh;
    let widest = 0.1;
    lines.forEach((ln, i) => {
      widest = Math.max(widest, measure(ln.toUpperCase(), scale));
      const geo = lineGeometry(ln.toUpperCase(), scale);
      if (!geo) return;
      const mat = title ? matRed() : matPearl();
      materials.push(mat);
      mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, total / 2 - i * lh, 0);
      mesh.userData.baseY = mesh.position.y;
      mesh.visible = false;
      group.add(mesh);
      meshes.push(mesh);
    });

    group.position.set(anchorX, anchorY, 0);
    group.visible = false;
    group.userData = { meshes, mats, mode: 'idle', start: 0, widest, cap };
    scene.add(group);
    chapterGroups.push(group);
    return group;
  }

  const titleGroup = buildChapter(null, 10, 0.36, 0, 0, 'SKILLS');
  const wordGroups = chapters.map((_, i) => buildChapter(i, 3.96, 0.4, 0, -0.15));

  // individual materials per chapter so the whole chapter can fade as one
  // (only the title keeps its red lacquer)
  for (const g of wordGroups) {
    for (const m of g.userData.mats) m.color.set(0xf3ece3);
  }

  // ------------------------------------------------------------- dust
  const dustCount = reduce ? 0 : (matchMedia('(max-width: 900px)').matches ? 46 : 130);
  let dust = null;
  if (dustCount) {
    const pos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 12;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffe6cf,
      size: 0.022,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    dust = new THREE.Points(geo, mat);
    scene.add(dust);
    geometries.push(geo);
    materials.push(mat);
  }

  // ------------------------------------------------------------- layout
  let lastW = 1;
  let lastH = 1;
  let placed = { maxWidth: 3, cap: 0.46, anchorX: -1.9, anchorY: 0.45, titleY: 2.3 };

  function layout() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const vh = 2 * Math.tan((FOV * Math.PI) / 360) * dist;
    const vw = vh * (w / h);
    const portrait = h / w > 1.05;

    // the camera dollies in, so size the type against the *closest* frame
    const zNear = dist - (portrait ? 1.2 : 2.4);
    const vwNear = 2 * Math.tan((FOV * Math.PI) / 360) * zNear * (w / h);

    const cap = portrait ? Math.min(0.32, vwNear * 0.11) : Math.min(0.34, vw * 0.042);
    const anchorX = portrait ? 0 : -vw * 0.30;
    const anchorY = portrait ? 0.55 : -0.3;

    placed = {
      cap, anchorX, anchorY, portrait, vwNear,
      titleY: portrait ? 1.8 : 1.75,
    };
    titleAllowed = !portrait;
    titleGroup.visible = titleAllowed;

    for (const g of chapterGroups) {
      const isTitle = g === titleGroup;
      g.position.set(anchorX, isTitle ? placed.titleY : anchorY, 0);
    }

    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    const dpr = Math.min(window.devicePixelRatio || 1, mobile() ? 1.5 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    lastW = w;
    lastH = h;
  }

  // The text geometry is built at a fixed cap height; scale the group instead
  // of rebuilding the shapes when the viewport changes.
  function applyScale() {
    // Each word group was built at a 0.4 cap. Scale it to the viewport cap, and
    // on portrait shrink further when a long line would not fit the width -
    // never below roughly half, so the type stays the subject.
    for (const g of wordGroups) {
      let s = placed.cap / 0.4;
      if (placed.portrait) {
        const room = (placed.vwNear * 0.88) / (g.userData.widest || 1);
        s = Math.min(s, room);
        s = Math.max(s, 0.5);
      }
      g.scale.setScalar(s);
      g.position.x = placed.anchorX;
      g.position.y = placed.anchorY;
    }
    titleGroup.scale.setScalar(placed.portrait ? 0.82 : 1);
    titleGroup.position.set(placed.anchorX, placed.titleY, 0);
    titleGroup.visible = titleAllowed;
  }

  // ------------------------------------------------------------- state
  let progress = 0;
  let chapter = 0;
  let active = false;
  let raf = 0;
  let last = 0;
  let pointerX = 0;
  let pointerY = 0;
  let titleAllowed = true;

  function easeOutBack(t) {
    const c = 1.70158;
    const p = t - 1;
    return 1 + (c + 1) * p * p * p + c * p * p;
  }

  function startChapter(index, instant) {
    const now = performance.now();
    if (instant) {
      for (const g of chapterGroups) g.visible = false;
      const g = wordGroups[index];
      g.visible = true;
      g.userData.mode = 'idle';
      for (const mesh of g.userData.meshes) {
        mesh.visible = true;
        mesh.material.opacity = 1;
        mesh.position.z = 0;
      }
      titleGroup.visible = titleAllowed;
      for (const mesh of titleGroup.userData.meshes) {
        mesh.visible = true;
        mesh.material.opacity = 1;
      }
      return;
    }
    for (let i = 0; i < wordGroups.length; i++) {
      const g = wordGroups[i];
      if (i === index) {
        g.visible = true;
        g.userData.mode = 'in';
        g.userData.start = now + 120;
        g.userData.meshes.forEach((mesh, j) => {
          mesh.visible = true;
          mesh.position.z = -9;
          mesh.material.opacity = 0;
          mesh.userData.delay = j * 90;
          mesh.position.y = mesh.userData.baseY - 0.5;
        });
      } else if (g.userData.mode === 'in' || g.userData.mode === 'idle') {
        g.userData.mode = 'out';
        g.userData.start = now;
        g.userData.meshes.forEach((mesh, j) => {
          if (!mesh.visible) return;
          mesh.userData.delay = j * 42;
          mesh.userData.z0 = mesh.position.z;
        });
      }
    }
  }

  function step(now) {
    const t = now / 1000;

    // camera: dolly + gentle handheld sway + pointer yaw
    const p = progress;
    const sway = mobile() ? 0.012 : 0.035;
    camera.position.x = Math.sin(t * 0.31) * sway + Math.sin(t * 0.13) * sway * 0.5 + pointerX * 0.12;
    camera.position.y = Math.sin(t * 0.23 + 1.7) * sway * 0.6 + pointerY * -0.06;
    camera.position.z = dist - p * (mobile() ? 1.2 : 2.0);
    camera.lookAt(pointerX * 0.5, pointerY * -0.25, 0);

    // the glint travels with the scroll
    sweep.position.x = -5.5 + p * 11;
    sweep.position.y = 2.8 - p * 1.2;
    key.position.x = -5.5 + p * 3;

    if (dust) {
      dust.rotation.y = t * 0.02;
      dust.rotation.z = Math.sin(t * 0.1) * 0.03;
    }

    // title: a small independent drift, then the words in/out
    if (titleGroup.visible) {
      titleGroup.position.z = Math.sin(t * 0.5) * 0.04;
      titleGroup.rotation.y = -0.04 + pointerX * 0.02;
    }

    for (const g of chapterGroups) {
      const mode = g.userData.mode;
      if (mode === 'in') {
        let done = true;
        for (const mesh of g.userData.meshes) {
          const el = now - g.userData.start - mesh.userData.delay;
          if (el < 0) { done = false; continue; }
          const k = Math.min(1, el / 720);
          mesh.position.z = -9 * (1 - easeOutBack(k));
          mesh.position.y = mesh.userData.baseY - 0.5 * (1 - k);
          mesh.material.opacity = Math.min(1, k * 2.2);
          if (k < 1) done = false;
        }
        if (done) g.userData.mode = 'idle';
      } else if (mode === 'out') {
        let done = true;
        for (const mesh of g.userData.meshes) {
          if (!mesh.visible) continue;
          const el = now - g.userData.start - mesh.userData.delay;
          if (el < 0) { done = false; continue; }
          const k = Math.min(1, el / 520);
          mesh.position.z = (mesh.userData.z0 || 0) + k * k * 7;
          mesh.material.opacity = 1 - k;
          if (k < 1) done = false;
        }
        if (done) {
          g.visible = false;
          g.userData.mode = 'idle';
          for (const mesh of g.userData.meshes) mesh.visible = false;
        }
      }
    }

    renderer.render(scene, camera);
  }

  function frame(now) {
    raf = 0;
    if (!active) return;
    const dt = now - last;
    last = now;
    // 30fps floor on modest screens: the camera is slow, so this reads smooth
    if (dt > 15) step(now);
    raf = requestAnimationFrame(frame);
  }

  function play() {
    if (raf || reduce) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function pause() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // ------------------------------------------------------------- build
  layout();
  applyScale();
  startChapter(0, true);
  canvas.classList.add('is-ready');

  // one static frame for reduced motion, otherwise animate while visible
  if (reduce) {
    renderer.render(scene, camera);
  }

  const ro = 'ResizeObserver' in window
    ? new ResizeObserver(() => {
      layout();
      applyScale();
      if (!active) renderer.render(scene, camera);
    })
    : null;
  if (ro) ro.observe(canvas.parentElement || canvas);

  const onVis = () => {
    if (document.hidden) pause();
    else if (active) play();
  };
  document.addEventListener('visibilitychange', onVis);

  return {
    setProgress(p) {
      progress = Math.max(0, Math.min(1, p));
      const idx = Math.min(chapters.length - 1, Math.floor(progress * chapters.length));
      if (idx !== chapter) {
        chapter = idx;
        startChapter(idx, false);
      }
      if (reduce) renderer.render(scene, camera);
    },
    setActive(on) {
      active = !!on;
      if (active) play();
      else {
        pause();
        if (reduce) renderer.render(scene, camera);
      }
    },
    setPointer(x, y) {
      pointerX = Math.max(-1, Math.min(1, x));
      pointerY = Math.max(-1, Math.min(1, y));
    },
    setChapter(index) {
      chapter = Math.max(0, Math.min(chapters.length - 1, index));
      startChapter(chapter, false);
    },
    dispose() {
      pause();
      if (ro) ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      if (envRT) envRT.dispose();
      if (pmrem) pmrem.dispose();
      renderer.dispose();
      canvas.classList.remove('is-ready');
    },
  };
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(url));
    img.src = url;
  });
}
