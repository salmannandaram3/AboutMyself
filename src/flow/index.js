// Entry point for the post-hero layer. Deliberately a separate module from
// src/main.js: the hero owns its own boot gate, and a hero failure (no WebGL,
// autoplay refused, a missing hero clip) must not take the rest of the page
// down with it - and vice versa.

import { bootFlow } from './boot.js';
import { initScenes } from './scenes.js';
import { initEdit } from './edit.js';

bootFlow();
initScenes();
try { initEdit(); } catch (e) { console.warn('edit init failed', e); }
