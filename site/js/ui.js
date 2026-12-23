// Interface : accueil, gestion des thèmes, vue animateur (projetée) et vue joueur.
// L'animateur pilote la partie : son onglet ouvre les questions, révèle les réponses et compte les points.

import {
  AVATARS, DEFAULT_COUNT, LETTERS, STATUS, MODES, DEFAULT_LIVES, battleRanking, duelMessage, answerSeconds, formatSeconds, POWERS, POWER_KEYS, POWER_STREAK, TEMPLATE_HEADERS, isValidCode, normalizeCode, parseQuestionRows, parseCsv,
  jsonRows, categoriesOf, templateSheets, themeSheets, titleFromFileName, leaderboard, remainingSeconds, onlinePlayers, plural, validatePseudo,
} from './quizz-core.js?v=__VERSION__';
import { asList } from './quizz-store.js?v=__VERSION__';
import { readXlsx, writeXlsx } from './xlsx.js?v=__VERSION__';
import { sounds, settings, unlock, setMusicWanted } from './sound.js?v=__VERSION__';
import { launchConfetti } from './confetti.js?v=__VERSION__';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const PLAYER_KEY = 'quizz.player';
const LAST_THEME_KEY = 'quizz.last-theme';
const REVEAL_DELAY_MS = 900; // après la fin du temps, laisse arriver les dernières réponses

/* ------------------------------------------------------------ Utilitaires */

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of [].concat(children)) if (child !== null && child !== undefined) node.append(child);
  return node;
}

function icon(id) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

function stored(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function store_(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage indisponible */ }
}

const nf = new Intl.NumberFormat('fr-FR');
const points = (n) => nf.format(n);
const ordinal = (n) => (n === 1 ? '1er' : `${n}e`);

function formatDate(ms) {
  if (typeof ms !== 'number') return '';
  return new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function download(bytes, name) {
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadScript(src) {
  return new Promise((resolve) => {
    if (window.qrcode) { resolve(); return; }
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.append(script);
  });
}

function qrSvg(url) {
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true, alt: `QR code : ${url}` });
  } catch {
    return '';
  }
}

function confirmAction(title, message, okLabel) {
  const dialog = $('confirm-dialog');
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = message;
  $('confirm-ok').textContent = okLabel;
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.returnValue = '';
    dialog.showModal();
  });
}

function showScreen(id) {
  $('loading').hidden = true;
  for (const screen of document.querySelectorAll('.screen')) screen.hidden = screen.id !== id;
  window.scrollTo(0, 0);
}

function showPhase(container, id) {
  for (const phase of $(container).querySelectorAll(':scope > .phase, :scope > form')) phase.hidden = phase.id !== id;
}

export function showFatal(message) {
  $('loading').hidden = true;
  const banner = $('banner');
  banner.textContent = message;
  banner.hidden = false;
}

/* ------------------------------------------------------------ Battle royale (commun) */

/** Cœurs : `lives` pleins sur `max`. */
function hearts(lives, max, { broken = false } = {}) {
  const box = el('span', { class: 'hearts', 'aria-label': `${lives} ${lives > 1 ? 'vies' : 'vie'}` });
  for (let i = 0; i < max; i += 1) {
    const full = i < lives;
    const breaking = broken && i === lives;
    box.append(el('span', { class: `heart${full ? ' is-full' : ''}${breaking ? ' is-breaking' : ''}`, 'aria-hidden': 'true', text: full || breaking ? '♥' : '♡' }));
  }
  return box;
}

function playerTag(player, lives, max, options = {}) {
  return el('span', { class: 'duel-player' }, [
    el('span', { class: 'avatar', text: player?.avatar ?? '❔' }),
    el('span', { class: 'duel-name', text: player?.pseudo ?? '?' }),
    hearts(lives, max, options),
  ]);
}

const isBattle = (meta) => meta?.mode === MODES.battle;

/* ------------------------------------------------------------ Classement (commun) */

function boardRow(row, { max, me, showMove = false }) {
  const move = showMove && row.previousRank !== row.rank
    ? el('span', { class: `board-move ${row.rank < row.previousRank ? 'is-up' : 'is-down'}`, text: row.rank < row.previousRank ? `▲${row.previousRank - row.rank}` : `▼${row.rank - row.previousRank}` })
    : null;
  return el('li', { class: `board-row${row.uid === me ? ' is-me' : ''}`, 'data-uid': row.uid }, [
    el('span', { class: 'board-rank', text: String(row.rank) }),
    el('span', { class: 'avatar', text: row.avatar }),
    el('span', { class: 'board-name' }, [
      el('span', {}, [row.pseudo, move]),
      el('span', { class: 'board-bar' }, el('span', { style: `width:${max ? Math.round((row.total / max) * 100) : 0}%` })),
    ]),
    el('span', { class: 'board-score' }, [
      el('span', { class: 'board-total', text: points(row.total) }),
      el('span', { class: `board-gain${row.last ? '' : ' is-zero'}`, text: row.last ? `+${points(row.last)}` : '+0' }),
    ]),
  ]);
}

/** Flèches de progression : seulement à partir de la deuxième question (avant, tout le monde est ex æquo à 0). */
function hasHistory(rows) {
  return rows.some((row) => row.before > 0);
}

/** Podium des 3 premiers : rows = [{ uid, avatar, pseudo, rank, label }] ; `me` met en avant le joueur. */
/** Image de la question, masquée s'il n'y en a pas ou si elle ne se charge pas. */
function showImage(img, src) {
  if (!src) { img.hidden = true; img.removeAttribute('src'); return; }
  if (img.getAttribute('src') !== src) {
    img.onerror = () => { img.hidden = true; };
    img.src = src;
  }
  img.hidden = false;
}

function renderPodium(list, rows, { me = null } = {}) {
  // Ne redessine pas un podium identique : son animation repartirait de zéro (ex. pendant la revanche).
  const key = JSON.stringify([me, rows.slice(0, 3).map((r) => [r.uid, r.pseudo, r.avatar, r.rank, r.label])]);
  if (list.dataset.key === key) return;
  list.dataset.key = key;
  list.replaceChildren(...rows.slice(0, 3).map((row, n) => el('li', { class: `podium-step${row.uid === me ? ' is-me' : ''}`, 'data-rank': String(n + 1) }, [
    el('span', { class: 'avatar', text: row.avatar }),
    el('span', { class: 'podium-name', text: row.pseudo }),
    el('span', { class: 'podium-score', text: row.label }),
    el('span', { class: 'podium-block', text: String(row.rank) }),
  ])));
  list.hidden = !rows.length;
}

/** Libellé de podium en battle royale. */
function battleLabel(row, ranking) {
  if (row.winner) return ranking.filter((r) => r.winner).length > 1 ? 'Ex æquo' : 'Vainqueur';
  return `éliminé·e à la Q${row.out + 1}`;
}

function renderBoard(list, rows, { me = null, limit = Infinity, final = false } = {}) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  let shown = rows.slice(0, limit);
  const mine = rows.find((r) => r.uid === me);
  if (mine && !shown.includes(mine)) shown = [...shown, mine];
  list.classList.toggle('is-final', final);
  list.replaceChildren(...shown.map((row) => boardRow(row, { max, me, showMove: !final })));
}

/** Classement animé : d'abord l'ordre et les scores d'avant la question, puis glissement vers le nouvel ordre. */
function animateBoard(list, rows) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const max = Math.max(1, ...rows.map((r) => r.total));
  const shown = rows.slice(0, 10);
  const showMove = hasHistory(rows);
  list.classList.remove('is-settled', 'is-final');
  if (reduce) {
    list.replaceChildren(...shown.map((row) => boardRow(row, { max, showMove })));
    list.classList.add('is-settled');
    return () => {};
  }
  const before = [...rows].sort((a, b) => a.previousRank - b.previousRank || a.rank - b.rank).slice(0, 10);
  const nodes = new Map(rows.map((row) => [row.uid, boardRow(row, { max, showMove })]));
  for (const row of before) {
    const node = nodes.get(row.uid);
    node.querySelector('.board-total').textContent = points(row.before);
    node.querySelector('.board-bar span').style.width = `${Math.round((row.before / max) * 100)}%`;
  }
  list.replaceChildren(...before.map((row) => nodes.get(row.uid)));
  const timers = [];
  timers.push(setTimeout(() => {
    list.classList.add('is-settled');
    // Les scores montent.
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / 900);
      for (const row of shown) {
        const node = nodes.get(row.uid);
        node.querySelector('.board-total').textContent = points(Math.round(row.before + (row.total - row.before) * k));
        node.querySelector('.board-bar span').style.width = `${Math.round((row.total / max) * 100)}%`;
      }
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, 500));
  timers.push(setTimeout(() => {
    // Valeurs finales assurées même si l'onglet était en arrière-plan (animations suspendues).
    for (const row of shown) nodes.get(row.uid).querySelector('.board-total').textContent = points(row.total);
  }, 1500));
  timers.push(setTimeout(() => {
    // Puis les lignes glissent vers le nouvel ordre (FLIP).
    const first = new Map([...list.children].map((node) => [node.dataset.uid, node.getBoundingClientRect().top]));
    list.replaceChildren(...shown.map((row) => nodes.get(row.uid)));
    for (const node of list.children) {
      const top = first.get(node.dataset.uid);
      const delta = top === undefined ? 30 : top - node.getBoundingClientRect().top;
      node.animate(
        [{ transform: `translateY(${delta}px)`, opacity: top === undefined ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: 700, easing: 'cubic-bezier(.2, .8, .2, 1)' },
      );
    }
  }, 1600));
  return () => timers.forEach(clearTimeout);
}

/* ------------------------------------------------------------ Application */

export async function startApp(store, { demo = false } = {}) {
  $('demo-chip').hidden = !demo;
  try {
    await store.start();
  } catch {
    showFatal('Connexion impossible au service temps réel : vérifiez votre réseau (le VPN de l\'entreprise le bloque), puis rechargez la page.');
    return;
  }

  store.onConnection((online) => {
    const banner = $('banner');
    if (!online) { banner.textContent = 'Connexion perdue, reconnexion…'; banner.hidden = false; }
    else if (banner.textContent === 'Connexion perdue, reconnexion…') banner.hidden = true;
  });

  let teardown = null;

  function urlFor(params = {}) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) query.set(key, value);
    if (demo) query.set('demo', '');
    const text = query.toString().replace(/=(&|$)/g, '$1');
    return `${location.pathname}${text ? `?${text}` : ''}`;
  }

  function absoluteUrl(params) {
    return new URL(urlFor(params), location.href).href;
  }

  function go(params, { replace = false } = {}) {
    if (replace) history.replaceState(null, '', urlFor(params));
    else history.pushState(null, '', urlFor(params));
    route();
  }

  function route() {
    teardown?.();
    teardown = null;
    setMusicWanted(false);
    $('sound-toggle').hidden = true;
    $('music-toggle').hidden = true;
    $('topbar-join').hidden = true;
    document.title = 'Quiz';
    const params = new URLSearchParams(location.search);
    const host = normalizeCode(params.get('animer'));
    const player = normalizeCode(params.get('partie'));
    if (params.has('animer') && isValidCode(host)) showHost(host);
    else if (params.has('partie') && isValidCode(player)) showPlayer(player);
    else if (params.has('themes')) showThemes();
    else showHome();
  }

  window.addEventListener('popstate', route);
  $('brand-link').addEventListener('click', (event) => { event.preventDefault(); go({}); });
  $('themes-link').addEventListener('click', (event) => { event.preventDefault(); go({ themes: '' }); });
  for (const link of document.querySelectorAll('a[href="./"]')) {
    link.addEventListener('click', (event) => { event.preventDefault(); go({}); });
  }

  /* -------------------------------------------------------- Accueil */

  let themes = [];

  function showHome(message = '') {
    showScreen('screen-home');
    $('home-error').textContent = message;
    $('home-error').hidden = !message;
    const select = $('theme-select');
    const fill = (list) => {
      themes = list;
      const previous = select.value || stored(LAST_THEME_KEY);
      select.replaceChildren(...list.map((t) => el('option', { value: t.id, text: `${t.title} (${plural(t.count, 'question', 'questions')})` })));
      if (list.some((t) => t.id === previous)) select.value = previous;
      $('create-fields').hidden = !list.length;
      $('no-theme').hidden = list.length > 0;
      updateCount();
    };
    teardown = store.watchThemes(fill);
  }

  function updateCount() {
    const theme = themes.find((t) => t.id === $('theme-select').value);
    const input = $('count-input');
    if (!theme) return;
    input.max = String(theme.count);
    if (!input.dataset.touched) input.value = String(Math.min(DEFAULT_COUNT, theme.count));
    if (Number(input.value) > theme.count) input.value = String(theme.count);
    $('count-hint').textContent = `sur ${theme.count} disponibles, tirées au hasard`;
  }

  $('theme-select').addEventListener('change', () => { delete $('count-input').dataset.touched; updateCount(); });
  const MODE_KEY = 'quizz.mode';
  function selectedMode() {
    return document.querySelector('input[name="mode"]:checked')?.value ?? MODES.classic;
  }
  const POWERS_KEY = 'quizz.powers';
  function syncMode() {
    const battle = selectedMode() === MODES.battle;
    $('lives-field').hidden = !battle;
    $('count-field').hidden = battle;
    $('powers-input').disabled = battle;
    $('powers-field').title = battle ? 'Pas de pouvoirs en battle royale' : '';
    try { localStorage.setItem(MODE_KEY, selectedMode()); } catch { /* stockage indisponible */ }
  }
  for (const radio of document.querySelectorAll('input[name="mode"]')) radio.addEventListener('change', syncMode);
  try {
    const saved = localStorage.getItem(MODE_KEY);
    const radio = document.querySelector(`input[name="mode"][value="${saved}"]`);
    if (radio) radio.checked = true;
  } catch { /* stockage indisponible */ }
  syncMode();
  $('count-input').addEventListener('input', () => { $('count-input').dataset.touched = '1'; });
  $('powers-input').checked = stored(POWERS_KEY) === true;
  $('powers-input').addEventListener('change', () => store_(POWERS_KEY, $('powers-input').checked));

  $('create-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    unlock();
    const id = $('theme-select').value;
    const theme = themes.find((t) => t.id === id);
    const count = Math.round(Number($('count-input').value));
    if (!theme) return;
    if (selectedMode() !== MODES.battle && (!Number.isFinite(count) || count < 1 || count > theme.count)) {
      $('home-error').textContent = `Nombre de questions : entre 1 et ${theme.count}.`;
      $('home-error').hidden = false;
      return;
    }
    $('create-submit').disabled = true;
    try {
      store_(LAST_THEME_KEY, id);
      const code = await store.createGame(id, count, {
        mode: selectedMode(), lives: Number($('lives-input').value) || DEFAULT_LIVES, powers: $('powers-input').checked,
      });
      go({ animer: code });
    } catch (error) {
      $('home-error').textContent = error?.message || 'Création impossible : réessayez.';
      $('home-error').hidden = false;
    } finally {
      $('create-submit').disabled = false;
    }
  });

  $('join-code-input').addEventListener('input', (event) => { event.target.value = normalizeCode(event.target.value); });
  $('join-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const code = normalizeCode($('join-code-input').value);
    if (!isValidCode(code)) {
      $('home-error').textContent = 'Le code de la partie compte 4 lettres.';
      $('home-error').hidden = false;
      return;
    }
    go({ partie: code });
  });

  /* -------------------------------------------------------- Thèmes */

  let pending = null; // { questions, errors, fileName }

  function showThemes() {
    showScreen('screen-themes');
    document.title = 'Quiz · Thèmes';
    resetImport();
    renderAdmin();
    teardown = store.watchThemes((list) => {
      themes = list;
      $('theme-empty').hidden = list.length > 0;
      $('theme-list').replaceChildren(...list.map((theme) => el('li', { class: 'theme-item' }, [
        el('div', { class: 'theme-main' }, [
          el('span', { class: 'theme-name', text: theme.title }),
          el('span', { class: 'theme-meta', text: [plural(theme.count, 'question', 'questions') + (theme.categories ? ` en ${plural(theme.categories, 'catégorie', 'catégories')}` : ''), theme.description, theme.updatedAt ? `mis à jour le ${formatDate(theme.updatedAt)}` : ''].filter(Boolean).join(' · ') }),
        ]),
        el('div', { class: 'theme-actions' }, [
          el('button', { type: 'button', class: 'button button-ghost button-small', text: 'Exporter', title: 'Télécharger le thème en Excel, pour le modifier puis le réimporter', onclick: () => exportTheme(theme) }),
          store.isAdmin ? el('button', { type: 'button', class: 'button button-danger button-small', text: 'Supprimer', onclick: () => removeTheme(theme) }) : null,
        ].filter(Boolean)),
      ])));
      renderBundled();
    });
  }

  /** Thèmes fournis avec l'outil (dossier site/themes, liste dans index.json), importables en un clic. */
  let bundled = null;
  async function renderBundled() {
    if (!bundled) {
      try { bundled = await (await fetch('themes/index.json?v=__VERSION__')).json(); } catch { bundled = []; }
    }
    $('bundled').hidden = !bundled.length;
    $('bundled-list').replaceChildren(...bundled.map((item) => {
      const existing = themes.find((t) => t.title.localeCompare(item.title, 'fr', { sensitivity: 'base' }) === 0);
      const replaceable = store.canReplace(existing);
      const status = el('span', { class: 'theme-meta', text: existing ? (replaceable ? 'Déjà importé : le réimporter remplace ses questions' : 'Déjà importé, disponible dans la liste ci-dessous') : (item.description ?? '') });
      const button = el('button', { type: 'button', class: 'button button-ghost button-small', text: existing ? 'Réimporter' : 'Importer', hidden: !replaceable });
      button.addEventListener('click', async () => {
        if (existing && !(await confirmAction('Réimporter ce thème ?', `Les questions de « ${existing.title} » seront remplacées par celles du fichier fourni.`, 'Réimporter'))) return;
        button.disabled = true;
        try {
          const response = await fetch(`themes/${item.file}?v=__VERSION__`);
          if (!response.ok) throw new Error('Fichier introuvable.');
          const { rows } = await readXlsx(await response.arrayBuffer());
          const { questions, errors } = parseQuestionRows(rows);
          if (!questions.length) throw new Error(errors[0] ?? 'Aucune question.');
          await store.saveTheme({ title: item.title, description: item.description ?? '', questions });
        } catch (error) {
          status.textContent = error?.message?.startsWith('PERMISSION') ? 'Import refusé par la base.' : (error?.message || 'Import impossible.');
          status.classList.add('is-error');
        } finally {
          button.disabled = false;
        }
      });
      return el('li', { class: 'theme-item' }, [
        el('div', { class: 'theme-main' }, [el('span', { class: 'theme-name', text: item.title }), status]),
        el('div', { class: 'theme-actions' }, button),
      ]);
    }));
  }

  async function exportTheme(theme) {
    const full = await store.getTheme(theme.id).catch(() => null);
    if (!full) return;
    download(writeXlsx(themeSheets(full.questions)), `${theme.id}.xlsx`);
  }

  async function removeTheme(theme) {
    const ok = await confirmAction('Supprimer ce thème ?', `« ${theme.title} » et ses ${theme.count} questions seront supprimés pour tous les animateurs. Les parties en cours ne sont pas touchées.`, 'Supprimer');
    if (ok) await store.deleteTheme(theme.id);
  }

  $('download-template').addEventListener('click', () => download(writeXlsx(templateSheets()), 'modele-quiz.xlsx'));
  $('home-template').addEventListener('click', () => download(writeXlsx(templateSheets()), 'modele-quiz.xlsx'));

  /** Barre d'administration (bas de la page Thèmes) : connexion Google réservée à l'administrateur. */
  function renderAdmin(message = '') {
    const email = store.email;
    $('admin-status').hidden = !email;
    $('admin-status').textContent = email
      ? (store.isAdmin ? `Administrateur connecté (${email})` : `Connecté avec ${email}, qui n'est pas le compte administrateur`)
      : '';
    $('admin-login').hidden = Boolean(email);
    $('admin-logout').hidden = !email;
    $('delete-note').hidden = store.isAdmin;
    $('admin-error').textContent = message;
    $('admin-error').hidden = !message;
  }
  $('admin-login').addEventListener('click', async () => {
    try {
      await store.signInAdmin();
      route();
    } catch (error) {
      const code = String(error?.code ?? '');
      renderAdmin(code.includes('popup-closed') || code.includes('cancelled') ? '' : 'Connexion impossible. Réessayez.');
    }
  });
  $('admin-logout').addEventListener('click', async () => {
    try { await store.signOutAdmin(); } finally { route(); }
  });

  function resetImport() {
    pending = null;
    $('import-form').hidden = true;
    $('dropzone').hidden = false;
    $('file-input').value = '';
    $('import-error').hidden = true;
  }

  async function readFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx')) return (await readXlsx(await file.arrayBuffer())).rows;
    if (name.endsWith('.xls') || name.endsWith('.ods')) throw new Error('Format non pris en charge : enregistrez le fichier en .xlsx (Excel) ou .csv.');
    const text = await file.text();
    if (name.endsWith('.json')) return jsonRows(JSON.parse(text));
    return parseCsv(text);
  }

  async function handleFile(file) {
    if (!file) return;
    $('import-error').hidden = true;
    try {
      const rows = await readFile(file);
      const { questions, errors } = parseQuestionRows(rows);
      pending = { questions, errors };
      $('import-form').hidden = false;
      $('dropzone').hidden = true;
      const summary = $('import-summary');
      summary.className = `import-summary${questions.length && !errors.length ? ' is-ok' : ''}`;
      summary.textContent = questions.length
        ? `${plural(questions.length, 'question prête', 'questions prêtes')} dans « ${file.name} »${errors.length ? ` ; ${plural(errors.length, 'ligne ignorée', 'lignes ignorées')} :` : '.'}`
        : `Aucune question utilisable dans « ${file.name} » :`;
      const cats = categoriesOf(questions);
      if (cats.length) summary.append(el('span', { class: 'import-categories', text: `Catégories : ${cats.map((c) => `${c.name} (${c.count})`).join(', ')}` }));
      $('import-errors').replaceChildren(...errors.map((text) => el('li', { text })));
      $('import-title').value = titleFromFileName(file.name);
      $('import-description').value = '';
      $('import-submit').disabled = !questions.length;
      $('import-submit').textContent = `Enregistrer ${plural(questions.length, 'question', 'questions')}`;
      $('import-title').focus();
    } catch (error) {
      resetImport();
      $('import-form').hidden = false;
      $('dropzone').hidden = false;
      $('import-summary').textContent = '';
      $('import-errors').replaceChildren();
      $('import-submit').disabled = true;
      $('import-error').textContent = error?.message?.startsWith('Unexpected') ? 'Fichier JSON illisible.' : (error?.message || 'Fichier illisible.');
      $('import-error').hidden = false;
    }
  }

  $('file-input').addEventListener('change', (event) => handleFile(event.target.files[0]));
  const drop = $('dropzone');
  drop.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (event) => { event.preventDefault(); drop.classList.remove('is-over'); handleFile(event.dataTransfer.files[0]); });
  $('import-cancel').addEventListener('click', resetImport);

  $('import-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!pending?.questions.length) return;
    const title = $('import-title').value;
    if (!title.trim()) { $('import-error').textContent = 'Donnez un titre au thème.'; $('import-error').hidden = false; return; }
    const existing = await store.findTheme(title);
    if (existing && !store.canReplace(existing)) {
      $('import-error').textContent = `Un thème « ${existing.title} » existe déjà et a été importé par quelqu'un d'autre : choisissez un autre titre.`;
      $('import-error').hidden = false;
      return;
    }
    if (existing) {
      const ok = await confirmAction('Remplacer ce thème ?', `Un thème « ${title.trim()} » existe déjà : ses questions seront remplacées par celles du fichier.`, 'Remplacer');
      if (!ok) return;
    }
    $('import-submit').disabled = true;
    try {
      await store.saveTheme({ title, description: $('import-description').value, questions: pending.questions });
      resetImport();
    } catch (error) {
      $('import-error').textContent = error?.message?.startsWith('PERMISSION') ? 'Enregistrement refusé par la base.' : (error?.message || 'Enregistrement impossible.');
      $('import-error').hidden = false;
    } finally {
      $('import-submit').disabled = false;
    }
  });

  /* -------------------------------------------------------- Animateur */

  const qrReady = loadScript('vendor/qrcode-generator-1.4.4.js?v=__VERSION__');

  function syncSoundButtons() {
    const sound = $('sound-toggle');
    sound.setAttribute('aria-pressed', String(settings.sound));
    sound.title = settings.sound ? 'Couper les sons' : 'Activer les sons';
    sound.setAttribute('aria-label', sound.title);
    const music = $('music-toggle');
    music.setAttribute('aria-pressed', String(settings.music));
    music.title = settings.music ? 'Couper la musique' : 'Lancer la musique';
    music.setAttribute('aria-label', music.title);
  }
  $('sound-toggle').addEventListener('click', () => { unlock(); settings.setSound(!settings.sound); syncSoundButtons(); });
  $('music-toggle').addEventListener('click', () => { settings.setMusic(!settings.music); syncSoundButtons(); });
  document.addEventListener('pointerdown', unlock, { capture: true });
  document.addEventListener('keydown', unlock, { capture: true });

  function answerTile(text, i, tag = 'li') {
    return el(tag, { class: 'answer', 'data-i': String(i) }, [
      el('span', { class: 'answer-letter', text: LETTERS[i] }),
      el('span', { class: 'answer-text', text }),
      el('span', { class: 'answer-count', text: '0' }),
      el('span', { class: 'answer-mark' }, icon('icon-check')),
      el('span', { class: 'answer-bar' }),
    ]);
  }

  function showHost(code) {
    showScreen('screen-host');
    $('sound-toggle').hidden = false;
    $('music-toggle').hidden = false;
    syncSoundButtons();
    const joinUrl = absoluteUrl({ partie: code });
    $('join-code').textContent = code;
    $('qr-code-text').textContent = code;
    $('join-url').textContent = joinUrl.replace(/^https?:\/\//, '');
    $('topbar-join').replaceChildren('Code ', el('strong', { text: code }));
    $('qr').innerHTML = '';
    qrReady.then(() => { const svg = qrSvg(joinUrl); $('qr').innerHTML = svg; $('qr-big').innerHTML = svg; });

    let data = null;
    let answers = {};
    let stopAnswers = null;
    let stopUses = null;
    let answersFor = null;
    let builtFor = null;
    let revealing = false;
    let frame = null;
    let lastTick = null;
    let knownPlayers = null;
    let stopBoard = null;
    let renderedPhase = null;
    let ended = false;

    const meta = () => data?.meta;
    const questions = () => asList(data?.questions);
    const index = () => Number(meta()?.current ?? -1);

    function players() {
      return Object.fromEntries(Object.entries(data?.players ?? {}).filter(([, p]) => p?.pseudo));
    }

    function renderLobby() {
      const list = Object.entries(players()).sort(([, a], [, b]) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0));
      const online = new Set(onlinePlayers(data.players));
      $('lobby-theme').textContent = meta().title;
      $('lobby-meta').textContent = isBattle(meta())
        ? `Battle royale · ${plural(meta().lives, 'vie', 'vies')} · un duel à chaque question, le dernier en vie gagne`
        : (meta().mode === MODES.kids
          ? `Mode enfants · ${plural(meta().total, 'question', 'questions')} · seule la bonne réponse compte, prenez votre temps`
          : `${plural(meta().total, 'question', 'questions')} · plus on répond vite et juste, plus on marque de points`)
        + (meta().powers ? ' · ⚡ pouvoirs activés' : '');
      // Rendu par joueur : une pastille existante est mise à jour, pas recréée (son animation d'arrivée ne rejoue pas).
      const cloud = $('lobby-players');
      const existing = new Map([...cloud.children].map((node) => [node.dataset.uid, node]));
      cloud.replaceChildren(...list.map(([uid, p]) => {
        const node = existing.get(uid) ?? el('button', {
          type: 'button', class: 'player-pill', 'data-uid': uid,
          onclick: async () => {
            const current = players()[uid];
            if (!current) return;
            if (await confirmAction(`Retirer ${current.pseudo} ?`, 'Ce joueur quitte la partie ; il pourra la rejoindre à nouveau.', 'Retirer')) store.kick(code, uid, current.pseudo);
          },
        });
        node.classList.toggle('is-away', !online.has(uid));
        node.title = `Retirer ${p.pseudo} de la partie`;
        node.replaceChildren(el('span', { class: 'avatar', text: p.avatar }), p.pseudo);
        return node;
      }));
      $('lobby-empty').hidden = list.length > 0;
      $('lobby-count').textContent = list.length ? plural(list.length, 'joueur', 'joueurs') : '';
      $('start-game').disabled = !list.length;
    }

    function buildQuestion() {
      const i = index();
      const question = questions()[i];
      if (!question) return;
      builtFor = i;
      renderIndex();
      $('hq-text').textContent = question.q;
      showImage($('hq-image'), question.img);
      $('hq-category').textContent = question.k ?? '';
      $('hq-category').hidden = !question.k;
      $('hq-answers').replaceChildren(...asList(question.a).map((text, n) => answerTile(text, n)));
      $('hq-answers').classList.remove('is-revealed');
      $('hq-explanation').hidden = true;
      lastTick = null;
    }

    function watchCurrentAnswers() {
      const i = meta()?.current;
      if (answersFor === i) return;
      stopAnswers?.();
      answers = {};
      answersFor = i;
      stopAnswers = i === undefined ? null : store.watchAnswers(code, i, (value) => { answers = value; renderQuestionLive(); });
      stopUses?.();
      stopUses = null;
      $('hq-powers').hidden = true;
      if (i !== undefined && meta()?.powers) {
        const hinted = new Set();
        stopUses = store.watchUses(code, i, (uses) => {
          const entries = Object.entries(uses).filter(([, u]) => POWERS[u?.p]);
          for (const [uid, u] of entries) {
            if (u.p === 'fifty' && !hinted.has(uid)) { hinted.add(uid); store.giveFiftyHint(code, i, uid); }
          }
          $('hq-powers').hidden = !entries.length;
          $('hq-powers').textContent = entries.map(([uid, u]) => `${POWERS[u.p].icon} ${players()[uid]?.pseudo ?? '?'}`).join('   ');
        });
      }
    }

    function renderQuestionLive() {
      if (meta()?.status !== STATUS.question) return;
      const total = Object.keys(players()).length;
      const count = Object.keys(answers).length;
      $('hq-answered').textContent = `${count} / ${plural(total, 'réponse', 'réponses')}`;
      let online = onlinePlayers(data.players).filter((uid) => players()[uid]);
      if (isBattle(meta())) {
        const fighting = new Set(currentGroups().flat());
        online = online.filter((uid) => fighting.has(uid));
        renderDuels();
      }
      if (online.length && online.every((uid) => answers[uid]) && !revealing) {
        setTimeout(() => reveal(), 600);
      }
    }

    async function reveal() {
      if (revealing || meta()?.status !== STATUS.question) return;
      revealing = true;
      const ok = await store.revealQuestion(code);
      revealing = false;
      if (!ok) $('hq-answered').textContent = 'Révélation impossible : réessayez.';
    }

    // Minuterie par setInterval et non requestAnimationFrame : elle continue (ralentie) si l'onglet passe
    // en arrière-plan, pour que la révélation automatique ait toujours lieu.
    function tickTimer() {
      const m = meta();
      if (!m || m.status !== STATUS.question) { clearInterval(frame); frame = null; return; }
      const remaining = remainingSeconds(m, store.serverNow());
      const whole = Math.ceil(remaining);
      const timer = $('hq-timer');
      timer.style.setProperty('--p', String(remaining / m.duration));
      timer.classList.toggle('is-hurry', remaining > 0 && remaining <= 5);
      timer.classList.remove('is-done');
      $('hq-seconds').textContent = String(whole);
      const hostBar = $('hq-timebar');
      hostBar.style.transform = `scaleX(${remaining / m.duration})`;
      hostBar.classList.toggle('is-hurry', remaining > 0 && remaining <= 5);
      if (whole !== lastTick) {
        if (lastTick !== null && whole <= 5 && whole > 0) sounds.tick(whole === 1);
        if (lastTick !== null && whole === 0) sounds.timeUp();
        lastTick = whole;
      }
      const overdue = (store.serverNow() - (m.startedAt + m.duration * 1000));
      if (overdue >= REVEAL_DELAY_MS) reveal();
    }

    function renderReveal() {
      const i = index();
      const result = data.reveals?.[i];
      if (!result) return;
      const counts = asList(result.counts);
      const total = counts.reduce((a, b) => a + b, 0);
      const list = $('hq-answers');
      list.classList.add('is-revealed');
      [...list.children].forEach((node, n) => {
        node.classList.toggle('is-correct', n === result.c);
        node.querySelector('.answer-count').textContent = String(counts[n] ?? 0);
        node.querySelector('.answer-bar').style.width = `${total ? Math.round(((counts[n] ?? 0) / total) * 100) : 0}%`;
      });
      $('hq-explanation').textContent = result.x ?? '';
      $('hq-explanation').hidden = !result.x;
      const right = counts[result.c] ?? 0;
      $('hq-answered').textContent = `${right} / ${plural(Object.keys(players()).length, 'bonne réponse', 'bonnes réponses')}`;
      $('hq-timer').classList.add('is-done');
      $('hq-timebar').style.transform = 'scaleX(0)';
    }

    function rows() {
      return leaderboard(players(), data.scores);
    }

    function renderIndex() {
      const i = index();
      const sudden = Object.keys(data.battle?.sudden ?? {}).length > 0
        || Object.values(data.battle?.results?.[i] ?? {}).some((r) => r?.reason?.startsWith('sudden'));
      $('hq-index').textContent = isBattle(meta())
        ? (sudden ? 'Question subsidiaire' : `Question ${i + 1} · ${plural(alive().length + (meta().status === STATUS.question ? 0 : Object.keys(data.battle?.out ?? {}).filter((uid) => data.battle.out[uid] === i).length), 'survivant', 'survivants')}`)
        : `Question ${i + 1} / ${meta().total}`;
    }

    function alive() {
      const lives = data.battle?.lives ?? {};
      return Object.keys(lives).filter((uid) => lives[uid] > 0);
    }

    function currentGroups() {
      return asList(data.battle?.duels?.[index()]).map(asList);
    }

    /** Duels de la question : face à face, qui a déjà répondu, puis à la révélation qui perd un cœur. */
    function renderDuels() {
      const list = $('hq-duels');
      if (!isBattle(meta())) { list.hidden = true; return; }
      const groups = currentGroups();
      const results = data.battle?.results?.[index()] ?? {};
      const revealed = meta().status !== STATUS.question;
      const max = meta().lives ?? DEFAULT_LIVES;
      const sudden = Object.keys(data.battle?.sudden ?? {}).length > 0 || Object.values(results).some((r) => r?.reason?.startsWith('sudden'));
      list.hidden = !groups.length;
      list.classList.toggle('is-sudden', sudden);
      list.replaceChildren(...groups.map((group) => el('li', { class: `duel${group.length > 2 ? ' is-trio' : ''}` }, group.flatMap((uid, n) => {
        const r = results[uid];
        const lives = revealed && r ? r.lives : (data.battle?.lives?.[uid] ?? 0);
        const tag = playerTag(players()[uid], sudden ? 0 : lives, sudden ? 0 : max, { broken: revealed && r?.lost && !sudden });
        tag.classList.toggle('has-answered', !revealed && Boolean(answers[uid]));
        tag.classList.toggle('is-loser', revealed && Boolean(r?.lost));
        tag.classList.toggle('is-winner', revealed && r && !r.lost);
        if (revealed && r) tag.append(el('span', { class: 'duel-reason', text: { won: 'gagne', tie: 'égalité', slower: 'trop lent', wrong: 'faux', none: 'sans réponse', alone: 'seul', 'sudden-won': 'gagne', 'sudden-lost': 'perd', 'sudden-tie': 'ex æquo' }[r.reason] ?? '' }));
        const seconds = revealed ? answerSeconds(answers[uid], meta().startedAt) : null;
        if (seconds !== null) tag.append(el('span', { class: 'duel-time', title: 'Temps de réponse', text: formatSeconds(seconds) }));
        else if (!revealed) tag.append(el('span', { class: 'duel-reason', text: answers[uid] ? 'a répondu' : '…' }));
        return n ? [el('span', { class: 'duel-vs', text: 'VS' }), tag] : [tag];
      }))));
    }

    /** Survivants et éliminés (remplace le classement en battle royale). */
    function renderSurvivors() {
      const max = meta().lives ?? DEFAULT_LIVES;
      const ranking = battleRanking(players(), data.battle);
      const results = data.battle?.results?.[index()] ?? {};
      $('hs-board').classList.add('is-settled');
      $('hs-board').replaceChildren(...ranking.map((row) => {
        const out = row.out !== null;
        return el('li', { class: `board-row survivor${out ? ' is-out' : ''}${row.winner ? ' is-winner' : ''}` }, [
          el('span', { class: 'board-rank', text: out ? '✕' : '♥' }),
          el('span', { class: 'avatar', text: row.avatar }),
          el('span', { class: 'board-name' }, [el('span', { text: row.pseudo })]),
          el('span', { class: 'board-score' }, out
            ? el('span', { class: 'survivor-out', text: row.out === index() ? 'éliminé·e à l\'instant' : `éliminé·e à la question ${row.out + 1}` })
            : hearts(row.lives, max, { broken: Boolean(results[row.uid]?.lost) })),
        ]);
      }));
    }

    function render() {
      const m = meta();
      if (!m) return;
      document.title = `Quiz · ${m.title} (animateur)`;
      const phase = m.status;
      const firstTime = renderedPhase !== `${phase}:${m.current}`;
      renderedPhase = `${phase}:${m.current}`;
      $('topbar-join').hidden = phase === STATUS.lobby;
      setMusicWanted(phase === STATUS.lobby || phase === STATUS.question || phase === STATUS.scores);

      // Arrivée d'un joueur : petit son.
      const uids = Object.keys(players());
      if (knownPlayers && uids.some((uid) => !knownPlayers.has(uid))) sounds.join();
      knownPlayers = new Set(uids);

      if (phase === STATUS.lobby) {
        showPhase('screen-host', 'host-lobby');
        renderLobby();
        return;
      }
      watchCurrentAnswers();
      if (phase === STATUS.question || phase === STATUS.reveal) {
        showPhase('screen-host', 'host-question');
        if (builtFor !== index()) buildQuestion();
        const open = phase === STATUS.question;
        $('hq-reveal').hidden = !open;
        $('hq-scores').hidden = open;
        renderDuels();
        renderIndex();
        if (open) {
          renderQuestionLive();
          if (!frame) { frame = setInterval(tickTimer, 100); tickTimer(); }
        } else {
          if (firstTime) sounds.reveal();
          renderReveal();
          $('hq-scores').textContent = isBattle(m)
            ? (data.battle?.winners ? 'Voir le vainqueur' : 'Voir les survivants')
            : (index() + 1 >= m.total ? 'Voir le classement final' : 'Voir le classement');
        }
        return;
      }
      if (phase === STATUS.scores) {
        showPhase('screen-host', 'host-scores');
        const last = index() + 1 >= m.total;
        if (isBattle(m)) {
          const done = Boolean(data.battle?.winners) || last;
          const sudden = Object.keys(data.battle?.sudden ?? {}).length > 0;
          $('hs-title').textContent = done ? 'Fin de la bataille' : (sudden ? 'Égalité : question subsidiaire !' : `Encore ${plural(alive().length, 'survivant', 'survivants')}`);
          $('hs-next').textContent = done ? 'Voir le podium' : (sudden ? 'Question subsidiaire' : 'Question suivante');
          renderSurvivors();
          return;
        }
        $('hs-title').textContent = last ? 'Classement final' : `Classement après ${plural(index() + 1, 'question', 'questions')}`;
        $('hs-next').textContent = last ? 'Voir le podium' : 'Question suivante';
        if (firstTime) { stopBoard?.(); stopBoard = animateBoard($('hs-board'), rows()); }
        return;
      }
      if (phase === STATUS.end) {
        showPhase('screen-host', 'host-end');
        syncRematch();
        if (isBattle(m)) {
          const ranking = battleRanking(players(), data.battle);
          renderPodium($('he-podium'), ranking.map((row) => ({ ...row, label: battleLabel(row, ranking) })));
          const rest = ranking.slice(3);
          $('he-board').classList.add('is-final');
          $('he-board').replaceChildren(...rest.map((row) => el('li', { class: 'board-row survivor is-out' }, [
            el('span', { class: 'board-rank', text: String(row.rank) }),
            el('span', { class: 'avatar', text: row.avatar }),
            el('span', { class: 'board-name' }, [el('span', { text: row.pseudo })]),
            el('span', { class: 'board-score' }, el('span', { class: 'survivor-out', text: `éliminé·e à la question ${row.out + 1}` })),
          ])));
          $('he-board').hidden = !rest.length;
        } else {
          const board = rows();
          renderPodium($('he-podium'), board.filter((r) => r.rank <= 3).map((row) => ({ ...row, label: `${points(row.total)} pts` })));
          renderBoard($('he-board'), board.slice(3), { final: true });
          $('he-board').hidden = board.length <= 3;
        }
        if (firstTime && !ended) {
          ended = true;
          setTimeout(() => { sounds.fanfare(); launchConfetti(); }, 1700);
        }
      }
    }

    $('start-game').onclick = async () => {
      unlock();
      $('start-game').disabled = true;
      sounds.start();
      if (!(await store.openQuestion(code, 0))) $('start-game').disabled = false;
    };
    $('hq-reveal').onclick = () => reveal();
    $('hq-scores').onclick = () => store.showScores(code);
    $('hs-next').onclick = async () => {
      const m = meta();
      $('hs-next').disabled = true;
      if (index() + 1 >= m.total || (isBattle(m) && data.battle?.winners)) await store.endGame(code);
      else await store.openQuestion(code, index() + 1);
      $('hs-next').disabled = false;
    };
    /* Revanche : l'animateur prépare une nouvelle partie pendant que les joueurs disent s'ils restent. */
    let stopRematchThemes = null;
    let rematchThemes = [];
    const rematchMode = () => document.querySelector('input[name="rm-mode"]:checked')?.value ?? MODES.classic;
    function syncRematchMode() {
      const battle = rematchMode() === MODES.battle;
      $('rm-lives-field').hidden = !battle;
      $('rm-count-field').hidden = battle;
      $('rm-powers').disabled = battle;
    }
    function updateRematchCount() {
      const theme = rematchThemes.find((t) => t.id === $('rm-theme').value);
      const input = $('rm-count');
      if (!theme) return;
      input.max = String(theme.count);
      if (!input.dataset.touched) input.value = String(Math.min(meta()?.total ?? DEFAULT_COUNT, theme.count));
      if (Number(input.value) > theme.count) input.value = String(theme.count);
      $('rm-count-hint').textContent = `sur ${theme.count} disponibles, tirées au hasard`;
    }
    function openRematch() {
      if (!$('rematch-panel').hidden) return;
      const m = meta();
      $('rematch-panel').hidden = false;
      $('he-replay').hidden = true;
      $('rm-error').hidden = true;
      const radio = document.querySelector(`input[name="rm-mode"][value="${Object.values(MODES).includes(m.mode) ? m.mode : MODES.classic}"]`);
      if (radio) radio.checked = true;
      $('rm-lives').value = String(m.lives ?? DEFAULT_LIVES);
      $('rm-powers').checked = Boolean(m.powers);
      delete $('rm-count').dataset.touched;
      syncRematchMode();
      stopRematchThemes?.();
      stopRematchThemes = store.watchThemes((list) => {
        rematchThemes = list;
        const select = $('rm-theme');
        const previous = select.value || m.themeId;
        select.replaceChildren(...list.map((t) => el('option', { value: t.id, text: `${t.title} (${plural(t.count, 'question', 'questions')})` })));
        if (list.some((t) => t.id === previous)) select.value = previous;
        updateRematchCount();
      });
      $('rm-theme').focus();
    }
    function closeRematch() {
      $('rematch-panel').hidden = true;
      $('he-replay').hidden = false;
      stopRematchThemes?.();
      stopRematchThemes = null;
    }
    function syncRematch() {
      if (!meta()?.replay) { closeRematch(); return; }
      openRematch();
      const list = Object.entries(data.players ?? {}).map(([uid, p]) => ({ uid, ...p }));
      const staying = list.filter((p) => p.rematch === true).length;
      const leaving = list.filter((p) => p.rematch === false).length;
      const waiting = list.length - staying - leaving;
      $('rm-count-status').textContent = `${plural(staying, 'joueur reste', 'joueurs restent')} · ${leaving} ${leaving > 1 ? 'partent' : 'part'} · ${waiting} sans réponse`;
      $('rm-players').replaceChildren(...list.map((p) => el('li', {
        class: p.rematch === true ? 'is-staying' : (p.rematch === false ? 'is-leaving' : ''),
        title: p.rematch === true ? 'Reste' : (p.rematch === false ? 'Part' : 'Pas encore répondu'),
      }, [
        el('span', { class: 'avatar', text: p.avatar }),
        el('span', { text: p.pseudo }),
        el('span', { 'aria-hidden': 'true', text: p.rematch === true ? '✓' : (p.rematch === false ? '✗' : '…') }),
      ])));
    }
    for (const radio of document.querySelectorAll('input[name="rm-mode"]')) radio.onchange = syncRematchMode;
    $('rm-theme').onchange = () => { delete $('rm-count').dataset.touched; updateRematchCount(); };
    $('rm-count').oninput = () => { $('rm-count').dataset.touched = '1'; };
    $('he-replay').onclick = async () => {
      $('he-replay').disabled = true;
      await store.proposeRematch(code, true);
      $('he-replay').disabled = false;
    };
    $('rm-cancel').onclick = () => store.proposeRematch(code, false);
    $('rematch-panel').onsubmit = async (event) => {
      event.preventDefault();
      unlock();
      const id = $('rm-theme').value;
      const theme = rematchThemes.find((t) => t.id === id);
      const count = Math.round(Number($('rm-count').value));
      const fail = (message) => { $('rm-error').textContent = message; $('rm-error').hidden = false; };
      if (!theme) { fail('Choisissez un thème.'); return; }
      if (rematchMode() !== MODES.battle && (!Number.isFinite(count) || count < 1 || count > theme.count)) {
        fail(`Nombre de questions : entre 1 et ${theme.count}.`);
        return;
      }
      $('rm-start').disabled = true;
      try {
        const next = await store.createGame(id, count, {
          mode: rematchMode(), lives: Number($('rm-lives').value) || DEFAULT_LIVES, powers: $('rm-powers').checked,
        });
        await store.linkRematch(code, next);
        store_(LAST_THEME_KEY, id);
        go({ animer: next });
      } catch (error) {
        fail(error?.message || 'Création impossible : réessayez.');
      } finally {
        $('rm-start').disabled = false;
      }
    };
    $('host-delete').onclick = async () => {
      if (!(await confirmAction('Supprimer la partie ?', 'Les joueurs connectés seront déconnectés de la partie.', 'Supprimer'))) return;
      if (await store.deleteGame(code)) go({});
    };
    $('copy-url').onclick = async () => {
      const button = $('copy-url');
      let ok = true;
      try { await navigator.clipboard.writeText(joinUrl); } catch { ok = false; }
      button.classList.toggle('is-done', ok);
      button.title = ok ? 'Lien copié' : 'Copie impossible';
      button.setAttribute('aria-label', button.title);
      setTimeout(() => {
        button.classList.remove('is-done');
        button.title = 'Copier le lien';
        button.setAttribute('aria-label', button.title);
      }, 1500);
    };
    $('qr').onclick = () => $('qr-dialog').showModal();

    let checked = false;
    const stop = store.watchHost(code, (value) => {
      if (!value.meta) {
        if (!checked) { showScreen('screen-missing'); return; }
        go({}, { replace: true });
        return;
      }
      checked = true;
      if (value.meta.hostUid !== store.uid) { go({ partie: code }, { replace: true }); return; }
      data = value;
      render();
    });

    teardown = () => {
      stop();
      stopRematchThemes?.();
      stopAnswers?.();
      stopUses?.();
      stopBoard?.();
      clearInterval(frame);
      frame = null;
      setMusicWanted(false);
    };
  }

  /* -------------------------------------------------------- Joueur */

  function pickAvatar(value) {
    for (const button of $('avatar-grid').children) button.setAttribute('aria-checked', String(button.dataset.avatar === value));
  }

  $('avatar-grid').replaceChildren(...AVATARS.map((avatar) => el('button', {
    type: 'button', class: 'avatar-choice', role: 'radio', 'aria-checked': 'false', 'aria-label': `Avatar ${avatar}`, 'data-avatar': avatar, text: avatar,
    onclick: () => pickAvatar(avatar),
  })));
  $('avatar-grid').setAttribute('role', 'radiogroup');

  function chosenAvatar() {
    return [...$('avatar-grid').children].find((b) => b.getAttribute('aria-checked') === 'true')?.dataset.avatar ?? null;
  }

  function showPlayer(code) {
    showScreen('screen-player');
    let data = null;
    let joinedOnce = false;
    let editing = false;
    let stopMine = null;
    let stopMyPower = null;
    let myPower = { use: null, hint: null };
    let mineFor = null;
    let myChoice = null;
    let builtFor = null;
    let frame = null;
    let kicked = false;
    let lastResultFor = null;

    const meta = () => data?.meta;
    const me = () => data?.players?.[store.uid];
    const index = () => Number(meta()?.current ?? -1);

    function openJoin(message = '') {
      showPhase('screen-player', 'player-join');
      const saved = stored(PLAYER_KEY) ?? {};
      const current = me();
      $('pseudo-input').value = current?.pseudo ?? saved.pseudo ?? '';
      pickAvatar(current?.avatar ?? saved.avatar ?? AVATARS[Math.floor(Math.random() * AVATARS.length)]);
      $('pj-error').textContent = message;
      $('pj-error').hidden = !message;
      $('pj-cancel').hidden = !current;
      $('pj-submit').textContent = current ? 'Enregistrer' : 'C\'est parti';
      $('pj-game').textContent = meta() ? `${meta().title} · partie ${code}` : `Partie ${code}`;
      if (!$('pseudo-input').value) $('pseudo-input').focus();
    }

    $('player-join').onsubmit = async (event) => {
      event.preventDefault();
      const pseudo = $('pseudo-input').value;
      const error = validatePseudo(pseudo);
      if (error) { $('pj-error').textContent = error; $('pj-error').hidden = false; return; }
      $('pj-submit').disabled = true;
      const avatar = chosenAvatar() ?? AVATARS[0];
      const failure = await store.join(code, pseudo, avatar, me()?.pseudo ?? null);
      $('pj-submit').disabled = false;
      if (failure) { $('pj-error').textContent = failure; $('pj-error').hidden = false; return; }
      store_(PLAYER_KEY, { pseudo: pseudo.trim(), avatar });
      editing = false;
      kicked = false;
      render();
    };
    $('pj-cancel').onclick = () => { editing = false; render(); };
    $('pw-edit').onclick = () => { editing = true; openJoin(); };
    $('pw-leave').onclick = async () => {
      if (!(await confirmAction('Quitter la partie ?', 'Vous perdrez vos points si vous la rejoignez ensuite avec un autre pseudo.', 'Quitter'))) return;
      await store.leave(code, me()?.pseudo);
      go({});
    };

    function watchMine() {
      const i = meta()?.current;
      if (mineFor === i) return;
      stopMine?.();
      stopMyPower?.();
      myChoice = null;
      myPower = { use: null, hint: null };
      mineFor = i;
      stopMine = i === undefined ? null : store.watchMyAnswer(code, i, (choice) => { myChoice = choice; renderAnswerState(); });
      stopMyPower = i === undefined || !meta()?.powers ? null
        : store.watchMyPower(code, i, (value) => { myPower = value; renderAnswerState(); });
    }

    /** Pouvoirs : boutons pour ceux en réserve, puis l'effet de celui utilisé sur cette question. */
    function renderPowers(open) {
      const bar = $('pq-powers');
      if (!meta()?.powers) { bar.hidden = true; return; }
      bar.hidden = false;
      const used = POWERS[myPower.use];
      if (used) {
        bar.replaceChildren(el('p', { class: 'power-note', text: `${used.icon} ${used.name} : ${used.hint}` }));
        return;
      }
      const inventory = data.powers?.[store.uid] ?? {};
      const owned = POWER_KEYS.filter((key) => Number(inventory[key]) > 0);
      if (!owned.length) {
        bar.replaceChildren(el('p', { class: 'power-empty', text: `⚡ ${POWER_STREAK} bonnes réponses d'affilée = un pouvoir` }));
        return;
      }
      bar.replaceChildren(...owned.map((key) => el('button', {
        type: 'button', class: 'button button-ghost',
        text: `${POWERS[key].icon} ${POWERS[key].name}${inventory[key] > 1 ? ` ×${inventory[key]}` : ''}`,
        title: POWERS[key].hint,
        disabled: !open || (key === 'fifty' && myChoice !== null) ? '' : null,
        onclick: async (event) => {
          event.currentTarget.disabled = true;
          if (!(await store.usePower(code, meta().current, key))) event.currentTarget.disabled = false;
        },
      })));
    }

    function buildQuestion() {
      const i = index();
      const question = asList(data.questions)[i];
      if (!question) return;
      builtFor = i;
      $('pq-index').textContent = isBattle(meta()) ? `Question ${i + 1}` : `Question ${i + 1} / ${meta().total}`;
      $('pq-text').textContent = question.q;
      showImage($('pq-image'), question.img);
      $('pq-category').textContent = question.k ?? '';
      $('pq-category').hidden = !question.k;
      renderMyDuel();
      $('pq-answers').replaceChildren(...asList(question.a).map((text, n) => {
        const tile = answerTile(text, n, 'button');
        tile.type = 'button';
        tile.setAttribute('aria-label', `Réponse ${LETTERS[n]} : ${text}`);
        tile.addEventListener('click', () => choose(n));
        return el('li', {}, tile);
      }));
      renderAnswerState();
    }

    // Le joueur peut changer d'avis tant que la question est ouverte ; recliquer sa réponse ne change rien.
    async function choose(n) {
      if (n === myChoice || meta()?.status !== STATUS.question) return;
      const previous = myChoice;
      myChoice = n;
      renderAnswerState();
      if (navigator.vibrate) try { navigator.vibrate(40); } catch { /* sans vibration */ }
      const ok = await store.answer(code, meta().current, n);
      if (!ok) {
        myChoice = previous;
        renderAnswerState();
        $('pq-status').textContent = remainingSeconds(meta(), store.serverNow()) > 0 ? 'Réponse refusée : réessayez.' : 'Trop tard, le temps est écoulé !';
      }
    }

    function renderAnswerState() {
      const list = $('pq-answers');
      const answered = myChoice !== null;
      const open = meta()?.status === STATUS.question && remainingSeconds(meta(), store.serverNow()) > 0;
      list.classList.toggle('is-locked', answered);
      [...list.querySelectorAll('.answer')].forEach((node, n) => {
        const removed = Boolean(myPower.hint?.includes(n));
        node.disabled = !open || removed;
        node.classList.toggle('is-removed', removed);
        node.classList.toggle('is-chosen', answered && n === myChoice);
      });
      renderPowers(open);
      $('pq-status').textContent = answered
        ? (open ? 'Réponse envoyée ! Tu peux encore changer d\'avis tant que tout le monde n\'a pas répondu.' : 'Réponse envoyée ! Attends les autres…')
        : (open ? '' : 'Temps écoulé !');
    }

    function tickBar() {
      const m = meta();
      if (!m || m.status !== STATUS.question) { clearInterval(frame); frame = null; return; }
      const remaining = remainingSeconds(m, store.serverNow());
      const bar = $('pq-timebar');
      bar.style.transform = `scaleX(${remaining / m.duration})`;
      bar.classList.toggle('is-hurry', remaining <= 5);
      if (remaining <= 0) { clearInterval(frame); frame = null; renderAnswerState(); }
    }

    /** Battle royale : mes vies, mon adversaire du tour, ou mon statut de spectateur. */
    function battleState() {
      const battle = data.battle ?? {};
      const lives = battle.lives ?? {};
      const inGame = Object.hasOwn(lives, store.uid);
      const groups = asList(battle.duels?.[index()]).map(asList);
      const group = groups.find((g) => g.includes(store.uid)) ?? null;
      return { battle, lives, inGame, group, max: meta().lives ?? DEFAULT_LIVES, sudden: Object.keys(battle.sudden ?? {}) };
    }

    function renderMyDuel() {
      const box = $('pq-duel');
      if (!isBattle(meta())) { box.hidden = true; return; }
      const { lives, inGame, group, max, sudden } = battleState();
      box.hidden = false;
      box.className = 'my-duel';
      if (!inGame) {
        box.classList.add('is-spectator');
        box.replaceChildren(el('strong', { text: 'Spectateur' }), ' : tu es arrivé·e après le début, tu réponds pour le plaisir.');
        return;
      }
      if (!group) {
        box.classList.add('is-spectator');
        box.replaceChildren(el('strong', { text: 'Éliminé·e' }), ' : tu peux continuer à répondre pour le plaisir.');
        return;
      }
      const opponents = group.filter((uid) => uid !== store.uid);
      const isSudden = sudden.length > 0 || group.length === sudden.length;
      box.replaceChildren(
        el('span', { class: 'my-duel-label', text: isSudden ? 'Question subsidiaire' : (opponents.length > 1 ? 'Ton trio' : (opponents.length ? 'Ton duel' : 'Seul en lice')) }),
        playerTag(data.players?.[store.uid], isSudden ? 0 : lives[store.uid], isSudden ? 0 : max),
        ...opponents.flatMap((uid) => [el('span', { class: 'duel-vs', text: 'VS' }), playerTag(data.players?.[uid], isSudden ? 0 : lives[uid], isSudden ? 0 : max)]),
      );
    }

    function myRow() {
      const board = leaderboard(Object.fromEntries(Object.entries(data.players ?? {}).filter(([, p]) => p?.pseudo)), data.scores);
      return { board, mine: board.find((r) => r.uid === store.uid) };
    }

    function renderResult(withBoard) {
      showPhase('screen-player', 'player-result');
      const i = index();
      const result = data.reveals?.[i];
      const score = data.scores?.[store.uid];
      const question = asList(data.questions)[i];
      if (!result || !question) return;
      const verdict = $('pr-verdict');
      const state = score?.correct ? 'good' : (score?.answered ? 'bad' : 'none');
      verdict.className = `verdict is-${state}`;
      $('pr-icon').setAttribute('href', state === 'good' ? '#icon-check' : '#icon-cross');
      $('pr-title').textContent = state === 'good' ? (score.streak >= 3 ? `Bonne réponse ! Série de ${score.streak} 🔥` : 'Bonne réponse !') : (state === 'bad' ? 'Raté !' : 'Pas de réponse');
      $('pr-points').textContent = `+${points(score?.last ?? 0)} points`;
      const inventory = data.powers?.[store.uid];
      const won = inventory?.wonAt === String(i) ? POWERS[inventory.won] : null;
      $('pr-power').hidden = !won;
      if (won) $('pr-power').textContent = `🎁 Nouveau pouvoir : ${won.icon} ${won.name} !`;
      if (myPower.use === 'double' && score?.correct) $('pr-points').textContent += ' (×2 ⚡)';
      const duelLine = $('pr-duel');
      duelLine.hidden = true;
      if (isBattle(meta())) {
        const { battle, lives, inGame, group, max } = battleState();
        const mineResult = battle.results?.[i]?.[store.uid];
        if (inGame && group && mineResult) {
          const opponents = group.filter((uid) => uid !== store.uid).map((uid) => data.players?.[uid] ?? { pseudo: '?' });
          const sudden = mineResult.reason?.startsWith('sudden');
          duelLine.hidden = false;
          duelLine.className = `duel-line${mineResult.lost ? ' is-lost' : ' is-won'}`;
          duelLine.replaceChildren(el('span', { text: duelMessage(mineResult, opponents) }), sudden ? '' : hearts(mineResult.lives, max, { broken: mineResult.lost }));
          $('pr-points').textContent = sudden ? '' : (mineResult.lives ? `${plural(mineResult.lives, 'cœur restant', 'cœurs restants')}` : 'Éliminé·e !');
        } else {
          $('pr-points').textContent = inGame ? (lives[store.uid] > 0 ? '' : 'Éliminé·e · pour le plaisir') : 'Spectateur';
        }
      }
      $('pr-correct').replaceChildren('Bonne réponse : ', el('strong', { text: asList(question.a)[result.c] ?? '' }));
      $('pr-explanation').textContent = result.x ?? '';
      $('pr-explanation').hidden = !result.x;
      const { board, mine } = myRow();
      $('pr-rank').textContent = mine ? `${ordinal(mine.rank)} sur ${board.length} · ${points(mine.total)} points` : '';
      let list = $('player-result').querySelector('.board');
      if (isBattle(meta())) {
        const alive = Object.values(data.battle?.lives ?? {}).filter((n) => n > 0).length;
        $('pr-rank').textContent = data.battle?.winners ? 'La bataille est terminée !' : `${plural(alive, 'survivant', 'survivants')} en lice`;
        list?.remove();
      } else if (withBoard) {
        if (!list) { list = el('ol', { class: 'board board-compact' }); $('player-result').append(list); }
        renderBoard(list, board, { me: store.uid, limit: 5, final: true });
      } else list?.remove();
      if (lastResultFor !== i && navigator.vibrate) { try { navigator.vibrate(state === 'good' ? [60, 40, 60] : 200); } catch { /* sans vibration */ } }
      lastResultFor = i;
    }

    function render() {
      const m = meta();
      if (!m) return;
      document.title = `Quiz · ${m.title}`;
      const mine = me();
      if (mine) joinedOnce = true;
      if (!mine || editing) {
        if (!editing) {
          if (joinedOnce && !kicked) { kicked = true; openJoin('L\'animateur vous a retiré de la partie. Vous pouvez la rejoindre à nouveau.'); }
          else if (!joinedOnce && $('player-join').hidden) openJoin();
        }
        return;
      }
      store.openPresence(code);
      $('pq-me').replaceChildren(el('span', { class: 'avatar', text: mine.avatar }), mine.pseudo);
      watchMine();
      switch (m.status) {
        case STATUS.lobby:
          showPhase('screen-player', 'player-wait');
          $('pw-avatar').textContent = mine.avatar;
          $('pw-pseudo').textContent = mine.pseudo;
          $('pw-hint').textContent = isBattle(m)
            ? `Battle royale · ${plural(m.lives ?? DEFAULT_LIVES, 'vie', 'vies')} : à chaque question, un duel. Le plus lent ou celui qui se trompe perd un cœur.`
            : (m.mode === MODES.kids
              ? 'Mode enfants : seule la bonne réponse compte, pas besoin de se dépêcher !'
              : 'L\'animateur va bientôt lancer le quiz.');
          $('pw-players').replaceChildren(...Object.entries(data.players ?? {}).filter(([, p]) => p?.pseudo)
            .map(([, p]) => el('li', { class: 'player-pill' }, [el('span', { class: 'avatar', text: p.avatar }), p.pseudo])));
          break;
        case STATUS.question:
          showPhase('screen-player', 'player-question');
          if (builtFor !== index()) buildQuestion();
          else renderMyDuel();
          renderAnswerState();
          if (!frame && remainingSeconds(m, store.serverNow()) > 0) { frame = setInterval(tickBar, 100); tickBar(); }
          break;
        case STATUS.reveal:
          renderResult(false);
          break;
        case STATUS.scores:
          renderResult(true);
          break;
        case STATUS.end: {
          showPhase('screen-player', 'player-end');
          renderRematchInvite();
          if (isBattle(m)) {
            const ranking = battleRanking(data.players, data.battle);
            const row = ranking.find((r) => r.uid === store.uid);
            const coWinners = ranking.filter((r) => r.winner).length;
            $('pe-rank').textContent = !row ? 'Partie terminée' : (row.winner ? (coWinners > 1 ? 'Ex æquo ! 🏆' : 'Victoire ! 🏆') : `${ordinal(row.rank)} sur ${ranking.length}`);
            $('pe-total').textContent = row && !row.winner ? `Éliminé·e à la question ${row.out + 1}` : (row ? 'Dernier survivant' : '');
            renderPodium($('pe-podium'), ranking.map((r) => ({ ...r, label: battleLabel(r, ranking) })), { me: store.uid });
            const rest = ranking.slice(3, 10);
            if (row && row.rank > 3 && !rest.includes(row)) rest.push(row);
            $('pe-board').hidden = !rest.length;
            $('pe-board').classList.add('is-final');
            $('pe-board').replaceChildren(...rest.map((r) => el('li', { class: `board-row survivor${r.uid === store.uid ? ' is-me' : ''}${r.winner ? ' is-winner' : ' is-out'}` }, [
              el('span', { class: 'board-rank', text: String(r.rank) }),
              el('span', { class: 'avatar', text: r.avatar }),
              el('span', { class: 'board-name' }, [el('span', { text: r.pseudo })]),
              el('span', { class: 'board-score' }, el('span', { class: 'survivor-out', text: r.winner ? '🏆' : `Q${r.out + 1}` })),
            ])));
            if (row?.winner && lastResultFor !== 'end') launchConfetti();
            lastResultFor = 'end';
            break;
          }
          const { board, mine: row } = myRow();
          $('pe-rank').textContent = row ? (row.rank === 1 ? 'Victoire ! 🏆' : `${ordinal(row.rank)} sur ${board.length}`) : 'Partie terminée';
          $('pe-total').textContent = row ? `${points(row.total)} points` : '';
          renderPodium($('pe-podium'), board.filter((r) => r.rank <= 3).map((r) => ({ ...r, label: `${points(r.total)} pts` })), { me: store.uid });
          const podiumSize = Math.min(3, board.filter((r) => r.rank <= 3).length);
          renderBoard($('pe-board'), board.slice(podiumSize), { me: store.uid, limit: 10 - podiumSize, final: true });
          $('pe-board').hidden = board.length <= podiumSize;
          if (row?.rank === 1 && lastResultFor !== 'end') launchConfetti();
          lastResultFor = 'end';
          break;
        }
        default:
          break;
      }
    }

    /* Revanche : l'animateur propose une nouvelle partie ; on reste (et on la rejoint) ou on part. */
    let following = false;
    function renderRematchInvite() {
      const m = meta();
      const mine = me();
      const box = $('pe-rematch');
      if (!mine || !(m?.replay || m?.next) || mine.rematch === false) { box.hidden = true; return; }
      box.hidden = false;
      if (mine.rematch === true) {
        $('pe-rematch-actions').hidden = true;
        $('pe-rematch-text').textContent = m.next
          ? 'C\'est parti : direction la nouvelle partie !'
          : 'C\'est noté ! L\'animateur choisit le thème, la nouvelle partie arrive.';
        if (m.next) followRematch(m.next, mine);
        return;
      }
      $('pe-rematch-actions').hidden = false;
      $('pe-rematch-text').textContent = 'L\'animateur lance une nouvelle partie. Vous restez ?';
    }
    async function followRematch(next, mine) {
      if (following) return;
      following = true;
      const failure = await store.join(next, mine.pseudo, mine.avatar);
      if (!failure) store_(PLAYER_KEY, { pseudo: mine.pseudo, avatar: mine.avatar });
      go({ partie: next });
    }
    $('pe-stay').onclick = async () => {
      $('pe-stay').disabled = true;
      await store.answerRematch(code, true);
      $('pe-stay').disabled = false;
    };
    $('pe-leave').onclick = async () => {
      await store.answerRematch(code, false);
      go({});
    };

    let checked = false;
    const stop = store.watchPlayer(code, (value) => {
      if (!value.meta) {
        showScreen('screen-missing');
        if (checked) $('screen-missing').querySelector('h1').textContent = 'Partie terminée';
        return;
      }
      if (!checked) { checked = true; showScreen('screen-player'); }
      data = value;
      render();
    });

    teardown = () => {
      stop();
      stopMine?.();
      stopMyPower?.();
      clearInterval(frame);
      store.closePresence();
    };
  }

  route();
}

export { TEMPLATE_HEADERS };
