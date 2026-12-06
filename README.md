# Nandaram Salman — Portfolio

Static portfolio site (no framework, no build step). Cinematic hero + post-hero
sections (About, Skills, Work, Internships, Contact) backed by a single shared
WebGL canvas.

## Run locally

```bash
python tools/serve.py 5173
```

then open http://localhost:5173. Any static file server works in production.

## Structure

- `index.html` — markup: header (resume link, viewer count), hero, sections,
  contact form, cursor.
- `src/main.js`, `src/scene/*`, `src/gl/*` — hero + cinematic scenes (do not
  modify without care).
- `src/flow/*` — post-hero flow: sections, plates, scroll (Lenis), cursor,
  contact form, viewer count, edit mode, Supabase client.
- `src/styles/*.css` — styling.
- `resume.pdf` — served at `/resume.pdf`.
- `supabase/schema.sql` — `portfolio_content` table + RLS policies.
- `.github/workflows/deploy.yml` — GitHub Pages deployment on push to `main`.

## Features

- **Resume** — viewable/downloadable from the header pill (`data-resume-link`),
  URL editable in edit mode.
- **Contact form** — FormSubmit AJAX to `salmannandaram2@gmail.com`, with
  mailto fallback. GitHub and LinkedIn rows carry SVG logos.
- **Viewer count** — `#hdrViews`, gated to non-localhost hosts, with fallback
  counter services + tracking pixel.
- **Edit mode** — floating "Edit" button. Owner can edit/add/remove skills,
  projects, internships, certs, strengths, interests, chips, stats, resume URL,
  GitHub/LinkedIn links. Overrides stored in `localStorage`
  (`salman.edit.v1`) and, when configured, in Supabase.
- **Cursor** — simple direct-follow dot (no spring/rAF loops).
- **Backend** — Supabase (`portfolio_content`, row `id='main'`); public read,
  authenticated owner write. Owner signs in via Supabase Auth when entering
  edit mode. Set `SUPABASE_URL` / `SUPABASE_ANON_KEY` in `src/flow/supabase.js`.

## Supabase setup

1. Run `supabase/schema.sql` in the Supabase SQL editor.
2. Create an owner user (email + password) in Supabase Auth.
3. In Supabase Auth settings, disable public sign-ups so no one else can create an account.
4. Fill `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `src/flow/supabase.js`.

## Deploy

Push to `main`; the GitHub Pages workflow deploys the site. Enable GitHub Pages
(source: GitHub Actions) in the repo settings.