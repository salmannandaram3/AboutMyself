# Vendored runtime dependencies

Pinned, checked in, and served from this folder — the site never touches a CDN
at runtime, and there is still no build step.

| package | version | files | licence |
| --- | --- | --- | --- |
| three | 0.160.0 | `three/three.module.js` | MIT (`three/LICENSE`) |
| gsap (core + CSSPlugin + ScrollTrigger + Observer) | 3.12.5 | `gsap/*.js` | GreenSock standard "no charge" licence |
| lenis | 1.1.14 | `lenis/lenis.mjs`, `lenis/lenis.css` | MIT (`lenis/LICENSE`) |

Notes

- `gsap/index.js` re-exports the standard ESM entry (`gsap` + `ScrollTrigger`);
  the bundle's own relative imports are vendored alongside it so the module
  graph is self-contained.
- three is **lazily** imported (`import()`), never on first paint: it is only
  fetched once a section that actually needs real 3D is within ~1.5 viewports.
  The import map in `index.html` maps the bare specifier `three` for addons.
- To bump a version: `npm pack <pkg>@<version>` into a scratch directory, copy
  the files over the ones listed above, and update this table.
