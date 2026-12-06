// Motion for the post-hero scenes.
//
// The hero keeps its own timeline (src/main.js). Everything below it is driven
// from here with plain CSS 3D transforms, one IntersectionObserver for the
// entrances, a pointer listener for the tilt, and a scroll listener that
// publishes each section's progress as --sp.
//
// Three sections need more than CSS:
//   Skills      a lazily imported Three.js scene (skillsScene.js)
//   Work        a ring of cards whose pose follows the pinned stage
//   Contact     a business card that flips and follows the pointer
//
// Reduced motion never gets the motion class and none of the loops start, so
// every scene is simply visible and still.

import { scrollToY } from './scroll.js?v=2026-12-06.180453';

const REDUCE = matchMedia('(prefers-reduced-motion: reduce)');
const MOBILE = matchMedia('(max-width: 900px)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function initScenes() {
  initCursor();
  initViewers();
  const scenes = [...document.querySelectorAll('.scene')];
  if (!scenes.length) return;

  const reduced = REDUCE.matches;
  if (!reduced) document.documentElement.classList.add('motion');

  // ---------------------------------------------------------- entrances
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    for (const s of scenes) io.observe(s);
  } else {
    for (const s of scenes) s.classList.add('is-in');
  }

  // Only the scenes on screen keep their CSS animations running.
  if ('IntersectionObserver' in window) {
    const live = new IntersectionObserver((entries) => {
      for (const e of entries) e.target.classList.toggle('is-live', e.isIntersecting);
    }, { threshold: 0 });
    for (const s of scenes) live.observe(s);
  } else {
    for (const s of scenes) s.classList.add('is-live');
  }

  initContact(reduced);

  if (reduced) return;

  initTilt();

  const skillsSec = document.getElementById('skills');
  const projSec = document.getElementById('projects');
  const skills = skillsSec ? initSkills(skillsSec) : null;
  const carousel = projSec ? initCarousel(projSec) : null;

  // --------------------------------------------------- scroll progress
  // Sections publish --sp. Pinned stages publish their *pin* progress, so 0 is
  // the moment the sticky stage engages and 1 is the moment it releases.
  let queued = 0;

  function update() {
    queued = 0;
    const vh = window.innerHeight;

    const reads = [];
    for (const s of scenes) {
      const r = s.getBoundingClientRect();
      if (r.bottom < -vh * 0.3 || r.top > vh * 1.3) continue;
      reads.push([s, r, r.height]);
    }

    for (const [s, r, h] of reads) {
      const pinned = s === skillsSec || s === projSec;
      const travel = Math.max(1, h - vh);
      const pin = clamp(-r.top / travel, 0, 1);
      const sp = clamp((vh - r.top) / (vh + h), 0, 1);
      s.style.setProperty('--sp', (pinned ? pin : sp).toFixed(4));

      if (s === skillsSec && skills) {
        skills.chapter(Math.min(3, Math.floor(pin * 4)));
        skills.progress(pin);
        skills.live(r.bottom > 0 && r.top < vh);
      }
      if (s === projSec && carousel) carousel.pose(pin);
    }

    // The Skills scene costs a renderer, so it is only kept alive while the
    // section is near; far away it is disposed and rebuilt on return.
    if (skills && skillsSec) {
      const r = skillsSec.getBoundingClientRect();
      const near = r.bottom > -vh * 2 && r.top < vh * 3;
      if (near) skills.ensure();
      else { skills.live(false); skills.drop(); }
    }
  }

  const schedule = () => {
    if (!queued) queued = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', () => setTimeout(schedule, 220));
  update();
  window.addEventListener('load', () => setTimeout(update, 120));
}

// ---------------------------------------------------------------- cursor
function initCursor() {
  const el = document.getElementById('cursor');
  if (!el) return;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!fine || reduced) { el.style.display = 'none'; return; }
  const interactive = 'a, button, input, textarea, [role="button"], .proj-card, .skill-group, .contact-row';
  const move = (e) => {
    el.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
  };
  window.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('pointerover', (e) => {
    const t = e.target;
    if (t && typeof t.closest === 'function' && t.closest(interactive)) el.classList.add('is-hover');
  }, { passive: true });
  document.addEventListener('pointerout', (e) => {
    const rt = e.relatedTarget;
    if (!rt || typeof rt.closest !== 'function' || !rt.closest(interactive)) el.classList.remove('is-hover');
  }, { passive: true });
}

// ---------------------------------------------------------------- viewers
// Two counters share one routine: the all-time total, incremented once per
// browser, and today's visits, incremented once per browser per calendar day.
function initViewers() {
  const totalEl = document.getElementById('hdrViews');
  const dayEl = document.getElementById('hdrToday');
  if (!totalEl && !dayEl) return;
  const host = (location.hostname || '').toLowerCase();
  const isLocal = !host || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');
  if (isLocal) {
    if (totalEl) totalEl.textContent = 'Views \u00B7 local';
    if (dayEl) dayEl.textContent = 'Today \u00B7 local';
    return;
  }
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // v3 starts from zero: the earlier keys accumulated reloads, not visitors
  count({ el: totalEl, label: 'Views', key: 'salman_portfolio_views_v3', seen: 'salman_portfolio_visitor_v3' });
  count({ el: dayEl, label: 'Today', key: `salman_portfolio_day_${day}`, seen: `salman_portfolio_day_${day}_seen` });
}

function count({ el, label, key, seen: seenKey }) {
  if (!el) return;
  const CACHE = `salman_portfolio_last_${key}`;
  // one service per counter, addressed by what we want it to do: `hit` adds a
  // visitor, `get` only reads the total
  const services = [
    (act) => `https://countapi.mileshilliard.com/api/v1/${act}/${key}`,
    (act) => `https://abacus.jasoncameron.dev/${act}/salmanportfolio/${key}`,
    (act) => `https://api.countapi.xyz/${act}/${key}`,
  ];
  // if this browser is already on the board, read the count, never add to it
  let counted = false;
  try { counted = localStorage.getItem(seenKey) === '1'; } catch {}
  let shown = false;
  const show = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return false;
    el.textContent = `${label} \u00B7 ${n.toLocaleString('en-IN')}`;
    shown = true;
    try { localStorage.setItem(CACHE, String(n)); } catch {}
    return true;
  };
  // paint the last number we saw while the fresh count is in flight, so the
  // header never flashes a dash for a visitor who has been here before
  try {
    const prev = localStorage.getItem(CACHE);
    if (prev != null) show(prev);
  } catch {}
  const tryNext = (i) => {
    if (i >= services.length) {
      if (!shown) el.textContent = `${label} \u00B7 \u2014`;
      return;
    }
    const act = counted ? 'get' : 'hit';
    fetch(services[i](act), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const v = d && (d.value ?? d.count ?? d.visits);
        if (!show(v)) { tryNext(i + 1); return; }
        // only treat this browser as counted once the increment succeeded
        if (!counted) {
          counted = true;
          try { localStorage.setItem(seenKey, '1'); } catch {}
        }
      })
      .catch(() => tryNext(i + 1));
  };
  tryNext(0);
}

// ---------------------------------------------------------------- helpers

function initTilt() {
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!fine) return;

  for (const el of document.querySelectorAll('[data-tilt]')) {
    const max = parseFloat(el.dataset.tilt) || 6;
    let rx = 0, ry = 0, raf = 0;

    const paint = () => {
      raf = 0;
      el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    };

    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      const py = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      ry = px * max * 2;
      rx = -py * max * 2;
      if (!raf) raf = requestAnimationFrame(paint);
    }, { passive: true });

    el.addEventListener('pointerleave', () => {
      rx = 0; ry = 0;
      if (!raf) raf = requestAnimationFrame(paint);
    });
  }
}

// ------------------------------------------------------------------ skills
function initSkills(section) {
  const canvas = section.querySelector('.skills-canvas');
  const groups = [...section.querySelectorAll('.skill-group')];
  const dots = [...section.querySelectorAll('.skills-dots i')];
  if (!canvas) return null;

  let state = 'idle';       // idle | loading | ready | failed
  let api = null;
  let chapter = -1;
  let progress = 0;
  let isActive = false;
  let pointerQueued = false;
  let px = 0, py = 0;

  const setChapter = (idx) => {
    if (idx === chapter) return;
    chapter = idx;
    groups.forEach((g, i) => g.classList.toggle('is-active', i === idx));
    dots.forEach((d, i) => d.classList.toggle('is-on', i === idx));
  };

  // chip / chapter taps jump to that chapter in the pinned stage
  for (const g of groups) {
    const onTap = () => {
      const r = section.getBoundingClientRect();
      const top = window.scrollY + r.top;
      const travel = Math.max(1, r.height - window.innerHeight);
      const idx = Number(g.dataset.chapter) || 0;
      scrollToY(top + travel * ((idx + 0.5) / groups.length));
    };
    g.addEventListener('click', onTap);
  }

  // pointer adds a small camera yaw while the scene is live
  window.addEventListener('pointermove', (e) => {
    if (!api || pointerQueued) return;
    pointerQueued = true;
    px = (e.clientX / window.innerWidth - 0.5) * 2;
    py = (e.clientY / window.innerHeight - 0.5) * 2;
    requestAnimationFrame(() => {
      pointerQueued = false;
      api?.setPointer(px, py);
    });
  }, { passive: true });

  return {
    get api() { return api; },
    chapter: setChapter,
    progress(p) {
      progress = p;
      api?.setProgress(p);
    },
    live(on) {
      if (on === isActive) return;
      isActive = on;
      api?.setActive(on && !document.hidden);
    },
    ensure() {
      if (state !== 'idle' || !canvas) return;
      state = 'loading';
      import('./skillsScene.js?v=2026-12-06.180453')
        .then((m) => m.createSkillsScene({ section, canvas }))
        .then((scene) => {
          api = scene;
          state = 'ready';
          scene.setProgress(progress);
          scene.setPointer(px, py);
          scene.setActive(isActive && !document.hidden);
          section.classList.add('has-3d');
        })
        .catch(() => {
          // no WebGL or no typeface: the readable index over the photo is the
          // fallback, and nothing is thrown at the console
          state = 'failed';
          section.classList.add('skills-no3d');
        });
    },
    drop() {
      if (api) {
        api.dispose();
        api = null;
      }
      state = 'idle';
      section.classList.remove('has-3d');
    },
  };
}

// -------------------------------------------------------------------- work
function initCarousel(section) {
  const ring = section.querySelector('.proj-ring');
  const numeral = section.querySelector('#projNumeral');
  const count = section.querySelector('#projCount');
  const fill = section.querySelector('#projFill');
  const getCards = () => [...section.querySelectorAll('.proj-card')];
  if (!ring || getCards().length < 1) return null;

  let index = -1;
  let currentPin = 0;

  const setActive = (i) => {
    const cards = getCards();
    if (!cards.length) return;
    const last = cards.length - 1;
    if (i === index) return;
    index = i;
    cards.forEach((c, k) => c.classList.toggle('is-active', k === i));
    if (numeral) numeral.textContent = String(i + 1).padStart(2, '0');
    if (count) count.textContent = String(i + 1).padStart(2, '0');
    if (fill) fill.style.width = `${(i / Math.max(1, last)) * 100}%`;
  };

  const pose = (pin) => {
    currentPin = pin;
    const cards = getCards();
    const last = Math.max(1, cards.length - 1);
    if (MOBILE.matches) {
      if (index < 0) setActive(0);
      return;
    }
    const at = pin * (cards.length - 1);
    cards.forEach((card, i) => {
      let rel = i - at;
      const half = cards.length / 2;
      if (rel >= half) rel -= cards.length;
      if (rel < -half) rel += cards.length;
      const a = Math.abs(rel);
      card.style.setProperty('--tx', `${(rel * 78).toFixed(2)}%`);
      card.style.setProperty('--tz', `${(-a * 190 + Math.max(0, 1 - a) * 60).toFixed(1)}px`);
      card.style.setProperty('--ry', `${(-rel * 34).toFixed(2)}deg`);
      card.style.setProperty('--sc', `${(1 - Math.min(1, a) * 0.13).toFixed(3)}`);
      card.style.setProperty('--op', `${Math.max(0, 1 - a * 0.34).toFixed(3)}`);
    });
    setActive(Math.round(at));
  };

  const go = (dir) => {
    const cards = getCards();
    const last = Math.max(1, cards.length - 1);
    const target = clamp(Math.round(index < 0 ? 0 : index + dir), 0, last);
    const r = section.getBoundingClientRect();
    const top = window.scrollY + r.top;
    const travel = Math.max(1, r.height - window.innerHeight);
    scrollToY(top + travel * (target / last));
  };

  section.querySelectorAll('[data-step]').forEach((b) => {
    b.addEventListener('click', () => go(Number(b.dataset.step) || 0));
  });

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const r = section.getBoundingClientRect();
    const vh = window.innerHeight;
    if (r.top > vh * 0.5 || r.bottom < vh * 0.5) return;
    e.preventDefault();
    go(e.key === 'ArrowRight' ? 1 : -1);
  });

  // a phone swipe row starts at the first project every time the layout changes
  MOBILE.addEventListener?.('change', (e) => {
    if (!e.matches) return;
    ring.scrollLeft = 0;
    setActive(0);
  });

  // keep the active card in sync when a phone swipes the row
  ring.addEventListener('scroll', () => {
    if (!MOBILE.matches) return;
    const mid = ring.scrollLeft + ring.clientWidth / 2;
    let best = 0;
    let dist = Infinity;
    getCards().forEach((c, i) => {
      const m = c.offsetLeft + c.offsetWidth / 2;
      const d = Math.abs(m - mid);
      if (d < dist) { dist = d; best = i; }
    });
    setActive(best);
  }, { passive: true });

  if (MOBILE.matches) {
    ring.scrollLeft = 0;
    setActive(0);
  }

  return { pose, get pin() { return currentPin; } };
}

// ----------------------------------------------------------------- contact
// Web3Forms access key: create one with salmannandaram2@gmail.com at
// https://web3forms.com (email only, no account, no per-domain activation).
// It is public by design - it can only send mail to the owner's inbox.
// While empty, the form falls back to FormSubmit below.
const WEB3FORMS_KEY = '75779e49-c2ad-45f0-82e9-eef79d7cdedc';

function initContact(reduced) {
  const card = document.getElementById('bizCard');

  // ---- mailbox form: send directly to the owner's inbox
  const form = document.querySelector('.contact-form');
  const status = document.getElementById('contactFormStatus');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      const original = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      if (status) { status.textContent = ''; status.dataset.state = ''; }

      const fields = Object.fromEntries(new FormData(form).entries());
      const send = async (url, body) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !(data.success === 'true' || data.success === true)) {
          throw new Error(data.message || 'Send failed');
        }
      };

      let sent = false;
      if (WEB3FORMS_KEY) {
        try {
          await send('https://api.web3forms.com/submit', {
            access_key: WEB3FORMS_KEY,
            subject: 'New message from portfolio',
            from_name: 'Portfolio contact form',
            name: fields.name || '',
            email: fields.email || '',
            message: fields.message || '',
            botcheck: fields.botcheck || '',
          });
          sent = true;
        } catch { /* try the next provider */ }
      }
      if (!sent) {
        try {
          await send('https://formsubmit.co/ajax/salmannandaram2@gmail.com', fields);
          sent = true;
        } catch { /* fall through to the direct mail link */ }
      }

      if (sent) {
        if (status) { status.textContent = 'Message sent — I\'ll reply soon.'; status.dataset.state = 'ok'; }
        form.reset();
      } else if (status) {
        status.innerHTML = 'Could not send online. <a href="mailto:salmannandaram2@gmail.com?subject=Portfolio%20inquiry&body=Name:%20" style="color:var(--gold);text-decoration:underline;">Email me directly at salmannandaram2@gmail.com</a>';
        status.dataset.state = 'err';
      }
      if (btn) { btn.disabled = false; btn.textContent = original; }
    });
  }

  if (!card) return;

  const flip = () => {
    const on = card.classList.toggle('is-flipped');
    card.setAttribute('aria-pressed', on ? 'true' : 'false');
  };

  card.addEventListener('click', (e) => {
    if (e.target.closest('[data-bizlink]')) return;
    flip();
  });
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      flip();
    }
  });

  for (const a of card.querySelectorAll('[data-bizlink]')) {
    a.addEventListener('click', (e) => e.preventDefault());
  }

  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (reduced || !fine) return;

  let rx = 0, ry = 0, raf = 0;
  const paint = () => {
    raf = 0;
    card.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    card.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
  };
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    ry = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 16;
    rx = -((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 12;
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: true });
  card.addEventListener('pointerleave', () => {
    rx = 0; ry = 0;
    if (!raf) raf = requestAnimationFrame(paint);
  });
}
