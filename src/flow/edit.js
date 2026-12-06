import { fetchContent, saveContent, signInOwner, isOwner, getSupabase } from './supabase.js';
// Lightweight in-page editing for the post-hero content.
// No backend / build step: overrides are stored in localStorage and applied
// on load. Toggle with the floating "Edit" button (bottom-right).

const KEY = 'salman.edit.v1';

// Minimal HTML-escape for values interpolated into innerHTML (extra cards, titles).
function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function safeUrl(v) { const s = String(v == null ? '' : v).trim(); if (!s || s === '#') return ''; if (/^(javascript|data|vbscript):/i.test(s)) return ''; return s; }

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; }
  catch { return {}; }
}
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} }

function collectSkills() {
  return [...document.querySelectorAll('.skill-group')].map((g) => ({
    title: (g.querySelector('.skill-group__title')?.textContent || g.querySelector('h3')?.textContent || '').replace(/\(\d+\)/, '').trim(),
    tags: [...g.querySelectorAll('.skill-tags li')].map((li) =>
      (li.dataset.tag || li.textContent || '').trim()).filter(Boolean),
  }));
}

function applySkills(data) {
  if (!Array.isArray(data.skills)) return;
  const groups = [...document.querySelectorAll('.skill-group')];
  data.skills.forEach((s, i) => {
    const g = groups[i];
    if (!g) return;
    const ul = g.querySelector('.skill-tags');
    if (!ul) return;
    ul.innerHTML = '';
    (s.tags || []).forEach((tag) => {
      const li = document.createElement('li');
      li.dataset.tag = tag;
      li.textContent = tag;
      ul.appendChild(li);
    });
    const h3 = g.querySelector('h3');
    if (h3) {
      const base = (s.title || '').trim() || (h3.textContent || '').replace(/\(\d+\)/, '').trim();
      h3.innerHTML = `<span class="skill-group__title editable">${esc(base)}</span> <em>(${(s.tags || []).length})</em>`;
    }
  });
}

function collectProjectGh() {
  return [...document.querySelectorAll('.proj-card')].map((card) => card.dataset.gh || '');
}

function applyProjectGh(data) {
  const urls = Array.isArray(data.projects) ? data.projects : null;
  const list = urls ? urls.map((p) => (typeof p === 'string' ? p : (p && p.gh) || '')) : null;
  document.querySelectorAll('.proj-card').forEach((card, i) => {
    const url = safeUrl(list ? (list[i] || '') : (card.dataset.gh || ''));
    if (list) card.dataset.gh = url;
    const link = card.querySelector('[data-gh-link]');
    const none = card.querySelector('[data-gh-none]');
    if (url && url.trim() && url !== '#') {
      if (link) { link.href = url.trim(); link.hidden = false; }
      if (none) none.hidden = true;
    } else {
      if (link) { link.href = '#'; link.hidden = true; }
      if (none) none.hidden = false;
    }
  });
}

function collectContactLinks() {
  return {
    github: document.querySelector('[data-contact-link="github"]')?.dataset.url || '',
    linkedin: document.querySelector('[data-contact-link="linkedin"]')?.dataset.url || '',
  };
}

function applyContactLinks(data) {
  const links = (data && data.links) || {};
  const gh = safeUrl(links.github || '');
  const li = safeUrl(links.linkedin || '');
  const ghRow = document.querySelector('[data-contact-link="github"]');
  const liRow = document.querySelector('[data-contact-link="linkedin"]');
  if (ghRow) {
    ghRow.dataset.url = gh;
    if (gh && gh !== '#') { ghRow.href = gh; ghRow.querySelector('[data-github-label]').textContent = gh.replace(/^https?:\/\/(www\.)?/, ''); }
    else { ghRow.href = '#'; const l = ghRow.querySelector('[data-github-label]'); if (l) l.textContent = 'Not set — add in edit mode'; }
  }
  if (liRow) {
    liRow.dataset.url = li;
    if (li && li !== '#') { liRow.href = li; liRow.querySelector('[data-linkedin-label]').textContent = li.replace(/^https?:\/\/(www\.)?/, ''); }
    else { liRow.href = '#'; const l = liRow.querySelector('[data-linkedin-label]'); if (l) l.textContent = 'Not set — add in edit mode'; }
  }
  const bizGh = document.querySelector('[data-bizlink][data-link="github"]');
  const bizLi = document.querySelector('[data-bizlink][data-link="linkedin"]');
  if (bizGh) bizGh.href = gh && gh !== '#' ? gh : '#';
  if (bizLi) bizLi.href = li && li !== '#' ? li : '#';
}

// ---------- resume link ----------
function collectResume() {
  const link = document.querySelector('[data-resume-link]');
  return (link?.dataset.url || link?.getAttribute('href') || '').trim();
}
function applyResumeLink(data) {
  const link = document.querySelector('[data-resume-link]');
  if (!link) return;
  const url = safeUrl(((data && data.resume) || link.dataset.url || link.getAttribute('href') || 'resume.pdf')) || 'resume.pdf';
  link.dataset.url = url;
  link.href = url;
}
function renderResumeInput(editing) {
  const link = document.querySelector('[data-resume-link]');
  if (!link) return;
  const parent = link.parentElement;
  let wrap = parent.querySelector('.contact-link-edit.resume-edit');
  if (editing) {
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'contact-link-edit resume-edit';
      const input = document.createElement('input');
      input.type = 'url';
      input.placeholder = 'Resume URL (e.g. resume.pdf)';
      input.value = link.dataset.url || link.getAttribute('href') || '';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button'; saveBtn.textContent = 'Set';
      const apply = () => { link.dataset.url = input.value; applyResumeLink({ resume: input.value }); };
      saveBtn.addEventListener('click', apply);
      input.addEventListener('input', () => { link.dataset.url = input.value; });
      wrap.appendChild(input);
      wrap.appendChild(saveBtn);
      parent.appendChild(wrap);
    }
  } else { if (wrap) wrap.remove(); }
}

// ---------- about chips ----------
function collectAboutChips() {
  return [...document.querySelectorAll('#aboutChips li')].map((li) => li.textContent.replace('×','').trim()).filter(Boolean);
}
function applyAboutChips(data) {
  if (!Array.isArray(data.aboutChips)) return;
  const ul = document.getElementById('aboutChips');
  if (!ul) return;
  ul.innerHTML = '';
  data.aboutChips.forEach((c) => {
    const li = document.createElement('li');
    li.className = 'editable';
    li.textContent = c;
    ul.appendChild(li);
  });
}

// ---------- extra projects ----------
function extraProjectCard(p, idx) {
  const card = document.createElement('article');
  card.className = 'proj-card';
  card.dataset.i = String(99 + idx);
  card.dataset.gh = p.gh || '';
  card.dataset.extra = '1';
  const bullets = (p.bullets || []).map((b) => `<li class="editable">${esc(b)}</li>`).join('');
  card.innerHTML = `
    <div class="proj-card__body">
      <p class="proj-card__tag editable">${esc(p.tag || 'Web Application')}</p>
      <h3 class="editable">${esc(p.title || 'New project')}</h3>
      <p class="proj-card__sub editable">${esc(p.sub || 'Subtitle')}</p>
      <ul>${bullets || '<li class="editable">Description.</li>'}</ul>
      <div class="proj-card__stack editable">${esc(p.stack || 'Stack')}</div>
      <div class="proj-card__gh">
        <a class="proj-card__ghlink" data-gh-link data-project="${99+idx}" href="#" target="_blank" rel="noopener" hidden>Open on GitHub ↗</a>
        <span class="proj-card__ghnone" data-gh-none data-project="${99+idx}">Not in GitHub</span>
      </div>
    </div>`;
  return card;
}
function applyExtraProjects(data) {
  const ring = document.querySelector('.proj-ring');
  if (!ring) return;
  // remove previously rendered extras
  ring.querySelectorAll('.proj-card[data-extra="1"]').forEach((n) => n.remove());
  (data.extraProjects || []).forEach((p, i) => {
    ring.appendChild(extraProjectCard(p, i));
  });
}
function collectExtraProjects() {
  return [...document.querySelectorAll('.proj-card[data-extra="1"]')].map((card) => ({
    tag: card.querySelector('.proj-card__tag')?.textContent?.trim() || '',
    title: card.querySelector('h3')?.textContent?.trim() || '',
    sub: card.querySelector('.proj-card__sub')?.textContent?.trim() || '',
    bullets: [...card.querySelectorAll('ul li')].map((li) => li.textContent.trim()).filter(Boolean),
    stack: card.querySelector('.proj-card__stack')?.textContent?.trim() || '',
    gh: card.dataset.gh || '',
  }));
}

// ---------- extra interns ----------
function extraInternCard(p) {
  const card = document.createElement('article');
  card.className = 'intern-card';
  card.dataset.extra = '1';
  card.dataset.editableBlock = 'intern';
  const bullets = (p.bullets || []).map((b) => `<li class="editable">${esc(b)}</li>`).join('');
  card.innerHTML = `
    <span class="intern-node" aria-hidden="true"></span>
    <p class="intern-main__tag editable">${esc(p.tag || 'Internship')}</p>
    <h3 class="editable">${esc(p.title || 'New internship')}</h3>
    <p class="intern-main__role editable">${esc(p.role || 'Role')}</p>
    <ul data-list="intern-bullets">${bullets || '<li class="editable">Description.</li>'}</ul>
    <div class="intern-main__stack editable">${esc(p.stack || 'Stack')}</div>`;
  return card;
}
function applyExtraInterns(data) {
  const rail = document.getElementById('internRail');
  if (!rail) return;
  rail.querySelectorAll('.intern-card[data-extra="1"]').forEach((n) => n.remove());
  (data.extraInterns || []).forEach((p) => rail.appendChild(extraInternCard(p)));
}
function collectExtraInterns() {
  return [...document.querySelectorAll('.intern-card[data-extra="1"]')].map((card) => ({
    tag: card.querySelector('.intern-main__tag')?.textContent?.trim() || '',
    title: card.querySelector('h3')?.textContent?.trim() || '',
    role: card.querySelector('.intern-main__role')?.textContent?.trim() || '',
    bullets: [...card.querySelectorAll('ul li')].map((li) => li.textContent.trim()).filter(Boolean),
    stack: card.querySelector('.intern-main__stack')?.textContent?.trim() || '',
  }));
}

// ---------- extra certs / strengths / interests ----------
function applyExtraList(data, key, selector, cls) {
  const ul = document.querySelector(selector);
  if (!ul) return;
  // remove extras
  ul.querySelectorAll('li[data-extra="1"]').forEach((n) => n.remove());
  (data[key] || []).forEach((v) => {
    const li = document.createElement('li');
    li.className = (cls || '') + ' editable';
    li.dataset.extra = '1';
    li.textContent = v;
    ul.appendChild(li);
  });
}
function collectExtraList(selector) {
  return [...document.querySelectorAll(selector + ' li[data-extra="1"]')].map((li) => li.textContent.trim()).filter(Boolean);
}

// ---------- deleted base items ----------
function applyDeletions(data) {
  // base projects deletion
  (data.deletedProjects || []).forEach((idx) => {
    const card = document.querySelector(`.proj-card[data-i="${idx}"]`);
    if (card) card.remove();
  });
  // base cert/strength/interest deletion by index
  const del = (sel, indices) => {
    const ul = document.querySelector(sel);
    if (!ul) return;
    const baseLis = [...ul.querySelectorAll('li:not([data-extra="1"])')];
    (indices || []).forEach((i) => { if (baseLis[i]) baseLis[i].remove(); });
  };
  del('[data-list="certs"]', data.deletedCerts);
  del('[data-list="strengths"]', data.deletedStrengths);
  del('[data-list="interests"]', data.deletedInterests);
  del('[data-list="intern-bullets"]', data.deletedInternBullets);
  // about chips base deletion handled via aboutChips full list
}

// ---------- render delete/add controls ----------
function renderAboutChipControls(editing) {
  const ul = document.getElementById('aboutChips');
  if (!ul) return;
  // delete buttons on chips
  ul.querySelectorAll('li').forEach((li) => {
    let btn = li.querySelector('.chip-del');
    if (editing) {
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'skill-del chip-del'; btn.textContent = '×';
        btn.addEventListener('click', (e) => { e.stopPropagation(); li.remove(); });
        li.appendChild(btn);
      }
    } else { if (btn) btn.remove(); }
  });
  // add button
  let add = ul.parentElement.querySelector('.chip-add');
  if (editing) {
    if (!add) {
      add = document.createElement('button');
      add.type = 'button'; add.className = 'skill-add chip-add'; add.textContent = '+ Add skill';
      add.addEventListener('click', () => {
        const name = prompt('Skill name:');
        if (!name || !name.trim()) return;
        const li = document.createElement('li');
        li.className = 'editable'; li.textContent = name.trim();
        ul.appendChild(li);
        renderAboutChipControls(true);
      });
      ul.parentElement.appendChild(add);
    }
  } else { if (add) add.remove(); }
}

function renderProjectControls(editing) {
  document.querySelectorAll('.proj-card').forEach((card) => {
    // delete button
    let del = card.querySelector('.proj-del');
    if (editing) {
      if (!del) {
        del = document.createElement('button');
        del.type = 'button'; del.className = 'skill-del proj-del'; del.textContent = '× Remove project';
        del.style.cssText = 'position:absolute;top:8px;right:8px;z-index:5;';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = card.getAttribute('data-i');
          const isExtra = card.dataset.extra === '1';
          if (isExtra) {
            const d = load();
            const extras = [...document.querySelectorAll('.proj-card[data-extra="1"]')];
            const i = extras.indexOf(card);
            if (i >= 0 && Array.isArray(d.extraProjects)) d.extraProjects.splice(i, 1);
            save(d);
            card.remove();
          } else {
            // mark deleted
            const d = load(); d.deletedProjects = d.deletedProjects || [];
            if (!d.deletedProjects.includes(Number(idx))) d.deletedProjects.push(Number(idx));
            save(d);
            card.remove();
          }
          updateProjectCount();
        });
        card.appendChild(del);
      }
    } else { if (del) del.remove(); }
    // gh input (existing)
  });
  // add project button
  const ring = document.querySelector('.proj-ring');
  if (!ring) return;
  let add = document.querySelector('.proj-add');
  if (editing) {
    if (!add) {
      add = document.createElement('button');
      add.type = 'button'; add.className = 'skill-add proj-add'; add.textContent = '+ Add project';
      add.style.cssText = 'margin:12px auto;display:block;';
      add.addEventListener('click', () => {
        const title = prompt('Project title:');
        if (!title || !title.trim()) return;
        const sub = prompt('Subtitle:') || '';
        const tag = prompt('Tag (e.g. Web Application):') || 'Web Application';
        const stack = prompt('Stack (e.g. Web · JS):') || '';
        const bullet = prompt('One bullet description:') || '';
        const gh = prompt('GitHub URL (optional):') || '';
        const d = load();
        d.extraProjects = d.extraProjects || [];
        d.extraProjects.push({ title: title.trim(), sub: sub.trim(), tag: tag.trim(), stack: stack.trim(), bullets: bullet.trim() ? [bullet.trim()] : [], gh: gh.trim() });
        save(d);
        applyExtraProjects(d);
        // re-apply gh
        applyProjectGh(d);
        updateProjectCount();
        renderProjectControls(true);
      });
      ring.parentElement.appendChild(add);
    }
  } else { if (add) add.remove(); }
}

function renderListControls(editing, listSel, extraKey, promptLabel) {
  const ul = document.querySelector(listSel);
  if (!ul) return;
  // delete buttons on items
  ul.querySelectorAll('li').forEach((li) => {
    let btn = li.querySelector('.li-del');
    if (editing) {
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'skill-del li-del'; btn.textContent = '×';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const isExtra = li.dataset.extra === '1';
          if (isExtra) {
            li.remove();
          } else {
            // mark base deleted by index
            const d = load();
            const key = extraKey; // not used
            const indicesKey = listSel.includes('certs') ? 'deletedCerts'
              : listSel.includes('strengths') ? 'deletedStrengths'
              : listSel.includes('interests') ? 'deletedInterests'
              : listSel.includes('intern-bullets') ? 'deletedInternBullets' : null;
            if (indicesKey) {
              const baseLis = [...ul.querySelectorAll('li:not([data-extra="1"])')];
              const i = baseLis.indexOf(li);
              if (i >= 0) {
                d[indicesKey] = d[indicesKey] || [];
                if (!d[indicesKey].includes(i)) d[indicesKey].push(i);
                save(d);
              }
            }
            li.remove();
          }
        });
        li.appendChild(btn);
      }
    } else { if (btn) btn.remove(); }
  });
  // add button after ul
  let add = ul.parentElement.querySelector(`.add-${extraKey}`);
  if (editing) {
    if (!add) {
      add = document.createElement('button');
      add.type = 'button'; add.className = `skill-add add-${extraKey}`; add.textContent = `+ Add ${promptLabel}`;
      add.addEventListener('click', () => {
        const val = prompt(`${promptLabel}:`);
        if (!val || !val.trim()) return;
        const d = load();
        if (extraKey === 'certs') { d.extraCerts = d.extraCerts || []; d.extraCerts.push(val.trim()); }
        else if (extraKey === 'strengths') { d.extraStrengths = d.extraStrengths || []; d.extraStrengths.push(val.trim()); }
        else if (extraKey === 'interests') { d.extraInterests = d.extraInterests || []; d.extraInterests.push(val.trim()); }
        else if (extraKey === 'interns') { d.extraInterns = d.extraInterns || []; d.extraInterns.push({ tag:'Internship', title: val.trim(), role:'', bullets:[], stack:'' }); }
        save(d);
        if (extraKey === 'certs') applyExtraList(d, 'extraCerts', '[data-list="certs"]', '');
        if (extraKey === 'strengths') applyExtraList(d, 'extraStrengths', '[data-list="strengths"]', '');
        if (extraKey === 'interests') applyExtraList(d, 'extraInterests', '[data-list="interests"]', '');
        if (extraKey === 'interns') applyExtraInterns(d);
        renderListControls(true, listSel, extraKey, promptLabel);
        if (extraKey === 'interns') renderInternControls(true);
      });
      ul.parentElement.appendChild(add);
    }
  } else { if (add) add.remove(); }
}

function renderInternControls(editing) {
  // add intern button handled via renderListControls with 'interns'
  document.querySelectorAll('.intern-card[data-extra="1"]').forEach((card) => {
    let del = card.querySelector('.intern-del');
    if (editing) {
      if (!del) {
        del = document.createElement('button');
        del.type = 'button'; del.className = 'skill-del intern-del'; del.textContent = '× Remove';
        del.style.cssText = 'position:absolute;top:8px;right:8px;z-index:5;';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          const d = load();
          // find index among extras
          const extras = [...document.querySelectorAll('.intern-card[data-extra="1"]')];
          const i = extras.indexOf(card);
          if (i >= 0 && Array.isArray(d.extraInterns)) d.extraInterns.splice(i, 1);
          save(d);
          card.remove();
        });
        card.style.position = 'relative';
        card.appendChild(del);
      }
    } else { if (del) del.remove(); }
  });
  // add internship button
  const rail = document.getElementById('internRail');
  if (rail) {
    let addI = rail.parentElement.querySelector('.intern-add');
    if (editing) {
      if (!addI) {
        addI = document.createElement('button');
        addI.type = 'button'; addI.className = 'skill-add intern-add'; addI.textContent = '+ Add internship';
        addI.style.cssText = 'margin:12px auto;display:block;';
        addI.addEventListener('click', () => {
          const title = prompt('Internship / company name:');
          if (!title || !title.trim()) return;
          const role = prompt('Role:') || '';
          const tag = prompt('Tag (e.g. Internship):') || 'Internship';
          const stack = prompt('Stack:') || '';
          const bullet = prompt('One bullet:') || '';
          const d = load();
          d.extraInterns = d.extraInterns || [];
          d.extraInterns.push({ tag: tag.trim(), title: title.trim(), role: role.trim(), bullets: bullet.trim() ? [bullet.trim()] : [], stack: stack.trim() });
          save(d);
          applyExtraInterns(d);
          renderInternControls(true);
        });
        rail.parentElement.appendChild(addI);
      }
    } else { if (addI) addI.remove(); }
  }

  // bullet add inside each intern card
  document.querySelectorAll('.intern-card').forEach((card) => {
    const ul = card.querySelector('[data-list="intern-bullets"]');
    if (!ul) return;
    let add = card.querySelector('.intern-bullet-add');
    if (editing) {
      if (!add) {
        add = document.createElement('button');
        add.type = 'button'; add.className = 'skill-add intern-bullet-add'; add.textContent = '+ Add bullet';
        add.addEventListener('click', () => {
          const val = prompt('Bullet:');
          if (!val || !val.trim()) return;
          const li = document.createElement('li');
          li.className = 'editable'; li.textContent = val.trim();
          ul.appendChild(li);
        });
        ul.parentElement.appendChild(add);
      }
    } else { if (add) add.remove(); }
  });
}

function renderContactLinkInputs(editing) {
  document.querySelectorAll('[data-contact-link]').forEach((row) => {
    let wrap = row.querySelector('.contact-link-edit');
    if (editing) {
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.className = 'contact-link-edit';
        const input = document.createElement('input');
        input.type = 'url';
        input.placeholder = 'Profile URL';
        input.value = row.dataset.url || '';
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button'; saveBtn.textContent = 'Set';
        saveBtn.addEventListener('click', () => {
          row.dataset.url = input.value;
          applyContactLinks({ links: collectContactLinks() });
        });
        input.addEventListener('input', () => { row.dataset.url = input.value; });
        wrap.appendChild(input);
        wrap.appendChild(saveBtn);
        row.appendChild(wrap);
      }
    } else { if (wrap) wrap.remove(); }
  });
}

function renderProjectGhInputs(editing) {
  document.querySelectorAll('.proj-card').forEach((card) => {
    let wrap = card.querySelector('.proj-gh-edit');
    if (editing) {
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.className = 'proj-gh-edit';
        const input = document.createElement('input');
        input.type = 'url';
        input.placeholder = 'GitHub URL (optional)';
        input.value = card.dataset.gh || '';
        input.addEventListener('input', () => { card.dataset.gh = input.value; });
        wrap.appendChild(input);
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button'; saveBtn.className = 'proj-gh-save'; saveBtn.textContent = 'Set';
        saveBtn.addEventListener('click', () => { card.dataset.gh = input.value; applyProjectGh({ projects: collectProjectGh() }); });
        wrap.appendChild(saveBtn);
        card.querySelector('.proj-card__gh')?.appendChild(wrap);
      }
    } else { if (wrap) wrap.remove(); }
  });
}

function renderSkillDeleteButtons(editing) {
  document.querySelectorAll('.skill-tags li').forEach((li) => {
    let btn = li.querySelector('.skill-del');
    if (editing) {
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'skill-del'; btn.textContent = '×';
        btn.setAttribute('aria-label', 'Remove skill');
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          li.remove();
          const g = li.closest('.skill-group');
          const h3 = g?.querySelector('h3');
          const ul = g?.querySelector('.skill-tags');
          if (h3 && ul) {
            const base = (h3.querySelector('.skill-group__title')?.textContent || h3.textContent.replace(/\(\d+\)/, '')).trim();
            h3.innerHTML = `<span class="skill-group__title editable">${base}</span> <em>(${ul.children.length})</em>`;
          }
        });
        li.appendChild(btn);
      }
    } else { if (btn) btn.remove(); }
  });
}

function renderAddSkillButtons(editing) {
  document.querySelectorAll('.skill-group').forEach((g) => {
    let btn = g.querySelector('.skill-add');
    if (editing) {
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'skill-add'; btn.textContent = '+ Add skill';
        btn.addEventListener('click', async () => {
          const name = prompt('Skill name:');
          if (!name || !name.trim()) return;
          const ul = g.querySelector('.skill-tags');
          const li = document.createElement('li');
          li.dataset.tag = name.trim();
          li.textContent = name.trim();
          ul.appendChild(li);
          renderSkillDeleteButtons(true);
                      const h3 = g.querySelector('h3');
            if (h3 && ul) {
              const base = (h3.querySelector('.skill-group__title')?.textContent || h3.textContent.replace(/\(\d+\)/, '')).trim();
              h3.innerHTML = `<span class="skill-group__title editable">${base}</span> <em>(${ul.children.length})</em>`;
            }
        });
        g.appendChild(btn);
      }
    } else { if (btn) btn.remove(); }
  });
}

function updateProjectCount() {
  const stat = document.querySelector('[data-stat="projects"]');
  if (stat) stat.textContent = String(document.querySelectorAll('.proj-card').length).padStart(2, '0');
}

function applyAll(data) {
  if (!data) data = {};
  const editableEls = [...document.querySelectorAll('.editable')];
  editableEls.forEach((el, i) => { if (!el.dataset.editId) el.dataset.editId = 'e' + i; });
  if (data.text) {
    for (const el of editableEls) {
      const v = data.text[el.dataset.editId];
      if (v != null) el.innerHTML = v;
    }
  }
  applySkills(data);
  applyProjectGh(data);
  applyResumeLink(data);
  applyContactLinks(data);
  applyAboutChips(data);
  applyExtraProjects(data);
  applyExtraInterns(data);
  applyExtraList(data, 'extraCerts', '[data-list="certs"]', '');
  applyExtraList(data, 'extraStrengths', '[data-list="strengths"]', '');
  applyExtraList(data, 'extraInterests', '[data-list="interests"]', '');
  applyDeletions(data);
  applyProjectGh(data);
  updateProjectCount();
}


export function initEdit() {
  const btn = document.createElement('button');
  btn.id = 'editToggle';
  btn.type = 'button';
  btn.textContent = 'Edit';
  document.body.appendChild(btn);

  const editableEls = [...document.querySelectorAll('.editable')];
  editableEls.forEach((el, i) => {
    if (!el.dataset.editId) el.dataset.editId = 'e' + i;
  });

  const data = load();
  applyAll(data);

  // Backend (Supabase) overrides localStorage when configured.
  // Guard against an empty/seed row ({}) which would otherwise wipe local extras.
  fetchContent().then((remote) => {
    if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
      const local = load();
      // Do not let stale remote data overwrite newer local edits.
      if (!local.updatedAt || !remote.updatedAt || remote.updatedAt >= local.updatedAt) {
        applyAll(remote);
        try { localStorage.setItem(KEY, JSON.stringify(remote)); } catch {}
      }
    }
  }).catch(() => {});


  let editing = false;
  btn.addEventListener('click', () => {
    if (editing) {
      const d = load();
      d.text = d.text || {};
      const els = [...document.querySelectorAll('.editable')];
      els.forEach((el) => { if (!el.dataset.editId) el.dataset.editId = 'e' + Math.random().toString(36).slice(2); });
      for (const el of els) d.text[el.dataset.editId] = el.innerHTML;
      d.skills = collectSkills();
      d.projects = collectProjectGh();
      d.links = collectContactLinks();
      d.resume = collectResume();
      d.aboutChips = collectAboutChips();
      d.extraProjects = collectExtraProjects();
      d.extraInterns = collectExtraInterns();
      d.extraCerts = collectExtraList('[data-list="certs"]');
      d.extraStrengths = collectExtraList('[data-list="strengths"]');
      d.extraInterests = collectExtraList('[data-list="interests"]');
      d.updatedAt = Date.now();
      save(d);
      (async () => {
        const sb = await getSupabase();
        if (!sb) return; // localStorage-only mode
        if (!(await isOwner())) {
          const email = prompt('Owner session expired. Owner email:');
          if (!email) { alert('Not signed in; saved locally only.'); return; }
          const password = prompt('Owner password:');
          if (!password) { alert('Not signed in; saved locally only.'); return; }
          const { error } = await signInOwner(email, password);
          if (error) { alert('Login failed: ' + (error.message || error) + '; saved locally only.'); return; }
        }
        const ok = await saveContent(d);
        if (!ok) alert('Backend save failed; saved locally only.');
      })();
      applySkills(d);
      applyProjectGh(d);
      applyContactLinks(d);
      applyResumeLink(d);
      applyAboutChips(d);
      applyExtraProjects(d);
      applyExtraInterns(d);
      applyExtraList(d, 'extraCerts', '[data-list="certs"]', '');
      applyExtraList(d, 'extraStrengths', '[data-list="strengths"]', '');
      applyExtraList(d, 'extraInterests', '[data-list="interests"]', '');
      editing = false;
      document.body.classList.remove('is-editing');
      btn.textContent = 'Edit';
      for (const el of els) el.contentEditable = 'false';
      renderSkillDeleteButtons(false);
      renderAddSkillButtons(false);
      renderAboutChipControls(false);
      renderProjectControls(false);
      renderProjectGhInputs(false);
      renderContactLinkInputs(false);
      renderResumeInput(false);
      renderListControls(false, '[data-list="certs"]', 'certs', 'certificate');
      renderListControls(false, '[data-list="strengths"]', 'strengths', 'strength');
      renderListControls(false, '[data-list="interests"]', 'interests', 'interest');
      renderInternControls(false);
      updateProjectCount();
    } else {
      const sb = await getSupabase();
      if (sb && !(await isOwner())) {
        const email = prompt('Owner email:');
        if (!email) return;
        const password = prompt('Owner password:');
        if (!password) return;
        const { error } = await signInOwner(email, password);
        if (error) { alert('Login failed: ' + (error.message || error)); return; }
      }
      editing = true;
      document.body.classList.add('is-editing');
      btn.textContent = 'Save';
      const els = [...document.querySelectorAll('.editable')];
      els.forEach((el, i) => { if (!el.dataset.editId) el.dataset.editId = 'e' + i; });
      for (const el of els) el.contentEditable = 'true';
      renderSkillDeleteButtons(true);
      renderAddSkillButtons(true);
      renderAboutChipControls(true);
      renderProjectControls(true);
      renderProjectGhInputs(true);
      renderContactLinkInputs(true);
      renderResumeInput(true);
      renderListControls(true, '[data-list="certs"]', 'certs', 'certificate');
      renderListControls(true, '[data-list="strengths"]', 'strengths', 'strength');
      renderListControls(true, '[data-list="interests"]', 'interests', 'interest');
      renderInternControls(true);
    }
  });
}
