// Entry point for the post-hero layer. Deliberately a separate module from
// src/main.js: the hero owns its own boot gate, and a hero failure (no WebGL,
// autoplay refused, a missing hero clip) must not take the rest of the page
// down with it - and vice versa.

import { bootFlow } from './boot.js?v=2026-12-06.194234';
import { initScenes } from './scenes.js?v=2026-12-06.194234';
import { initEdit } from './edit.js?v=2026-12-06.194234';

bootFlow();
initScenes();
try { initEdit(); } catch (e) { console.warn('edit init failed', e); }
