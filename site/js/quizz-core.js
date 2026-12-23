// Logique métier pure du quiz (sans DOM ni base) : thèmes, lecture des fichiers de questions,
// tirage d'une partie, points façon Kahoot, classement. Testée avec Node.js.

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // sans I, L ni O (confusions à la lecture)
export const GAME_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_TIME = 20;
export const MIN_TIME = 5;
export const MAX_TIME = 120;
export const DEFAULT_COUNT = 10;
export const MAX_POINTS = 1000;
// Administrateur : seul compte autorisé à supprimer les thèmes (vérifié aussi par les règles de la base).
export const ADMIN_EMAIL = 'vinchou59@gmail.com';
export const ADMIN_CONTACT_URL = 'https://www.linkedin.com/in/leroy-vincent/';
export const GRACE_MS = 2000; // délai accordé au réseau après la fin du compte à rebours
export const LIMITS = {
  title: 80, description: 200, question: 300, answer: 150, explanation: 500, pseudo: 24, questions: 500, category: 40, image: 500,
};

/** Image d'une question : adresse https, ou fichier fourni avec l'outil dans themes/img/. */
const IMAGE_PATTERN = /^(https:\/\/[^\s"'<>]+|themes\/img\/[a-z0-9][a-z0-9._-]*\.(svg|png|jpe?g|webp|gif))$/i;

/** Vrai si `value` est une image acceptée pour une question. */
export function isImageUrl(value) {
  return typeof value === 'string' && value.length <= LIMITS.image && IMAGE_PATTERN.test(value);
}
export const LETTERS = ['A', 'B', 'C', 'D'];
export const STATUS = { lobby: 'lobby', question: 'question', reveal: 'reveal', scores: 'scores', end: 'end' };

export const AVATARS = [
  '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🐙', '🦄', '🐝', '🦉',
  '🐢', '🐬', '🦖', '🐳', '🦔', '🦦', '🐰', '🐻', '🐮', '🐷', '🦩', '🦜',
  '🐞', '🦋', '🐲', '🐱', '🐶', '🦒', '🦭', '🐌',
];

/* ------------------------------------------------------------ Textes */

export function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

/** Forme comparable d'un texte : minuscules, sans accents ni espaces superflus. */
export function fold(value) {
  return cleanText(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/* ------------------------------------------------------------ Codes et identifiants */

export function generateCode(random = Math.random) {
  let code = '';
  for (let i = 0; i < 4; i += 1) code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return code;
}

export function normalizeCode(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function isValidCode(value) {
  return typeof value === 'string' && value.length === 4 && [...value].every((c) => CODE_ALPHABET.includes(c));
}

/** Identifiant d'un thème, tiré de son titre : « Culture G 2026 » → « culture-g-2026 ». */
export function themeId(title) {
  return fold(title).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'theme';
}

export function isValidThemeId(value) {
  return typeof value === 'string' && /^[a-z0-9-]{1,60}$/.test(value);
}

/** Clé de réservation d'un pseudo dans une partie (insensible à la casse et aux accents). */
export function pseudoKey(pseudo) {
  return fold(pseudo).replace(/[.#$/[\]]/g, '_') || '_';
}

export function validatePseudo(value) {
  const pseudo = cleanText(value);
  if (!pseudo) return 'Choisissez un pseudo.';
  if (pseudo.length > LIMITS.pseudo) return `Pseudo trop long (${LIMITS.pseudo} caractères au plus).`;
  return null;
}

/* ------------------------------------------------------------ Lecture des fichiers de questions */

const HEADERS = {
  q: ['question', 'questions', 'intitule', 'enonce'],
  a0: ['reponse a', 'a', 'choix a', 'reponse 1', 'proposition a'],
  a1: ['reponse b', 'b', 'choix b', 'reponse 2', 'proposition b'],
  a2: ['reponse c', 'c', 'choix c', 'reponse 3', 'proposition c'],
  a3: ['reponse d', 'd', 'choix d', 'reponse 4', 'proposition d'],
  c: ['bonne reponse', 'reponse correcte', 'bonne', 'correcte', 'solution', 'reponse'],
  t: ['temps (s)', 'temps', 'duree', 'duree (s)', 'secondes', 'temps (secondes)'],
  x: ['explication', 'explications', 'commentaire', 'anecdote', 'info'],
  k: ['categorie', 'categories', 'rubrique', 'domaine', 'sous-theme', 'sujet'],
  img: ['image', 'images', 'illustration', 'photo', 'image (url)', 'url image', 'lien image', 'lien de l\'image'],
};

export const TEMPLATE_HEADERS = ['Question', 'Réponse A', 'Réponse B', 'Réponse C', 'Réponse D', 'Bonne réponse', 'Temps (s)', 'Explication', 'Catégorie', 'Image'];

function headerField(cell) {
  const name = fold(cell).replace(/\s*\*$/, '');
  return Object.keys(HEADERS).find((field) => HEADERS[field].includes(name)) ?? null;
}

/** Colonne de chaque champ si `row` est une ligne d'en-têtes, sinon null. */
function readHeader(row) {
  const columns = {};
  row.forEach((cell, index) => {
    const field = headerField(cell);
    if (field && columns[field] === undefined) columns[field] = index;
  });
  return columns.q !== undefined && columns.a0 !== undefined ? columns : null;
}

/** Indice de la bonne réponse (0 à 3) à partir de « B », « b », « 2 » ou du texte de la réponse. */
export function parseCorrect(value, answers) {
  const text = cleanText(value);
  if (!text) return null;
  const letter = text.toUpperCase().replace(/^R[EÉ]PONSE\s+/, '').replace(/[).:\s]+$/, '');
  if (LETTERS.includes(letter)) return LETTERS.indexOf(letter);
  if (/^[1-4]$/.test(letter)) return Number(letter) - 1;
  const index = answers.findIndex((answer) => answer && fold(answer) === fold(text));
  return index >= 0 ? index : null;
}

/**
 * Questions d'un tableau de lignes (Excel ou CSV). La ligne d'en-têtes est repérée par ses titres
 * (« Question », « Réponse A »…) ; sans en-têtes, les colonnes sont lues dans l'ordre du modèle.
 * Renvoie { questions: [{ q, a: [4], c, t, x }], errors: ['Ligne 4 : …'] }.
 */
export function parseQuestionRows(rows) {
  let columns = null;
  let start = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i += 1) {
    const found = readHeader(rows[i] ?? []);
    if (found) { columns = found; start = i + 1; break; }
  }
  if (!columns) columns = { q: 0, a0: 1, a1: 2, a2: 3, a3: 4, c: 5, t: 6, x: 7, k: 8, img: 9 };

  const questions = [];
  const errors = [];
  for (let i = start; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const line = i + 1;
    const get = (field) => (columns[field] === undefined ? '' : cleanText(row[columns[field]]));
    const q = get('q');
    const a = [get('a0'), get('a1'), get('a2'), get('a3')];
    if (!q && a.every((answer) => !answer) && !get('c')) continue; // ligne vide
    const problems = [];
    if (!q) problems.push('la question est vide');
    else if (q.length > LIMITS.question) problems.push(`question trop longue (${LIMITS.question} caractères au plus)`);
    a.forEach((answer, index) => {
      if (!answer) problems.push(`il manque la réponse ${LETTERS[index]}`);
      else if (answer.length > LIMITS.answer) problems.push(`réponse ${LETTERS[index]} trop longue (${LIMITS.answer} caractères au plus)`);
    });
    if (a.every(Boolean) && new Set(a.map(fold)).size < 4) problems.push('deux réponses sont identiques');
    const c = parseCorrect(columns.c === undefined ? '' : row[columns.c], a);
    if (c === null) problems.push('bonne réponse à indiquer : A, B, C ou D');
    let t = DEFAULT_TIME;
    const rawTime = columns.t === undefined ? '' : row[columns.t];
    if (cleanText(rawTime)) {
      const seconds = Number(String(rawTime).replace(',', '.').replace(/\s*s(ec(ondes?)?)?$/i, ''));
      if (!Number.isFinite(seconds) || seconds < MIN_TIME || seconds > MAX_TIME) {
        problems.push(`temps à indiquer en secondes, entre ${MIN_TIME} et ${MAX_TIME}`);
      } else {
        t = Math.round(seconds);
      }
    }
    const x = get('x');
    if (x.length > LIMITS.explanation) problems.push(`explication trop longue (${LIMITS.explanation} caractères au plus)`);
    const k = get('k');
    if (k.length > LIMITS.category) problems.push(`catégorie trop longue (${LIMITS.category} caractères au plus)`);
    const img = get('img');
    if (img && !isImageUrl(img)) problems.push('image : indiquez une adresse qui commence par https://');
    if (problems.length) {
      errors.push(`Ligne ${line} : ${problems.join(', ')}.`);
      continue;
    }
    const question = { q, a, c, t };
    if (x) question.x = x;
    if (k) question.k = k;
    if (img) question.img = img;
    questions.push(question);
  }
  if (!questions.length && !errors.length) errors.push('Aucune question trouvée : utilisez le modèle à télécharger.');
  if (questions.length > LIMITS.questions) {
    errors.push(`Trop de questions : ${LIMITS.questions} au plus par thème.`);
  }
  return { questions, errors };
}

/** Lignes d'un fichier CSV (séparateur « ; », « , » ou tabulation, guillemets à la Excel). */
export function parseCsv(text) {
  const source = String(text).replace(/^﻿/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const counts = [';', ',', '\t'].map((sep) => [sep, firstLine.split(sep).length]);
  const sep = counts.sort((x, y) => y[1] - x[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === sep) { row.push(cell); cell = ''; } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Questions d'un export JSON : [{ question, reponses: [4], bonne: 'A' | 0, temps, explication }] ou { questions: [...] }. */
export function jsonRows(data) {
  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list)) throw new Error('JSON attendu : une liste de questions.');
  return [TEMPLATE_HEADERS, ...list.map((item) => {
    const answers = item.reponses ?? item.answers ?? item.a ?? [];
    const correct = item.bonne ?? item.correct ?? item.c;
    return [
      item.question ?? item.q ?? '', answers[0] ?? '', answers[1] ?? '', answers[2] ?? '', answers[3] ?? '',
      typeof correct === 'number' ? LETTERS[correct] ?? '' : correct ?? '',
      item.temps ?? item.time ?? item.t ?? '', item.explication ?? item.explanation ?? item.x ?? '',
      item.categorie ?? item.category ?? item.k ?? '', item.image ?? item.img ?? '',
    ];
  })];
}

/* ------------------------------------------------------------ Modèle et export Excel */

const GUIDE = [
  ['Mode d\'emploi du modèle de quiz'],
  [''],
  ['Une ligne par question, dans l\'onglet « Questions ». La première ligne (les titres de colonnes) ne se modifie pas.'],
  ['Question : le texte affiché à tous (300 caractères au plus).'],
  ['Réponse A à D : quatre réponses possibles, toutes différentes (150 caractères au plus chacune).'],
  ['Bonne réponse : la lettre de la seule bonne réponse, A, B, C ou D.'],
  ['Temps (s) : facultatif, le temps pour répondre, entre 5 et 120 secondes (20 par défaut).'],
  ['Explication : facultative, affichée à tous quand la bonne réponse est révélée (500 caractères au plus).'],
  ['Catégorie : facultative (Sport, Musique, Cinéma…). Les questions d\'une partie sont tirées à tour de rôle dans chaque catégorie, pour varier les sujets.'],
  ['Image : facultative, l\'adresse d\'une image en ligne (qui commence par https://), affichée sous la question. Utilisez une image que vous avez le droit de partager.'],
  [''],
  ['Les réponses sont mélangées à chaque partie : la bonne réponse n\'est pas toujours à la même place à l\'écran.'],
  ['Le titre du thème se choisit à l\'import (proposé à partir du nom du fichier).'],
  [''],
  ['Exemple :'],
  TEMPLATE_HEADERS,
  ['Quelle planète est surnommée « la planète rouge » ?', 'Vénus', 'Mars', 'Jupiter', 'Mercure', 'B', 15, 'Son sol est riche en oxyde de fer.', 'Sciences', ''],
];

const COLUMN_WIDTHS = [60, 28, 28, 28, 28, 15, 11, 60, 18, 40];

function questionSheet(rows) {
  return {
    name: 'Questions',
    rows: [TEMPLATE_HEADERS, ...rows],
    widths: COLUMN_WIDTHS,
    validations: [{
      range: 'F2:F1000', values: LETTERS, title: 'Bonne réponse', error: 'Indiquez A, B, C ou D.',
    }],
  };
}

/** Onglets du modèle vide (pour writeXlsx). */
export function templateSheets() {
  return [questionSheet([]), { name: 'Mode d\'emploi', rows: GUIDE, widths: [110], header: false }];
}

/** Onglets d'un thème exporté (pour writeXlsx), à modifier puis réimporter. */
export function themeSheets(questions) {
  return [
    questionSheet(questions.map((item) => [...[item.q], ...item.a, LETTERS[item.c], item.t ?? DEFAULT_TIME, item.x ?? '', item.k ?? '', item.img ?? ''])),
    { name: 'Mode d\'emploi', rows: GUIDE, widths: [110], header: false },
  ];
}

/** Nom de thème proposé à partir d'un nom de fichier : « culture-g_2026.xlsx » → « Culture g 2026 ». */
export function titleFromFileName(name) {
  const base = cleanText(String(name ?? '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, LIMITS.title);
}

/* ------------------------------------------------------------ Partie */

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Catégories d'une liste de questions : [{ name, count }], de la plus fournie à la moins fournie. */
export function categoriesOf(questions) {
  const counts = new Map();
  for (const item of questions) if (item.k) counts.set(item.k, (counts.get(item.k) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));
}

/**
 * Ordre de tirage équilibré entre catégories : tour après tour, une question de chaque catégorie qui en a
 * encore (dans un ordre au hasard à chaque tour). Les questions sans catégorie forment une catégorie à part.
 */
function balancedOrder(questions, random) {
  const groups = new Map();
  for (const item of shuffle(questions, random)) {
    const key = fold(item.k ?? '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const lists = [...groups.values()];
  const out = [];
  while (out.length < questions.length) {
    for (const list of shuffle(lists.filter((l) => l.length), random)) out.push(list.shift());
  }
  return out;
}

/**
 * Tire `count` questions au hasard, en alternant les catégories (pas 8 questions de sport sur 10),
 * et mélange leurs réponses. Renvoie [{ q, a, t, x, k, img, c }] où `c` est l'indice de la bonne réponse après mélange.
 */
export function pickQuestions(questions, count, random = Math.random) {
  const chosen = balancedOrder(questions, random).slice(0, Math.max(1, Math.min(count, questions.length)));
  return chosen.map((item) => {
    const order = shuffle([0, 1, 2, 3], random);
    const out = { q: item.q, a: order.map((i) => item.a[i]), c: order.indexOf(item.c), t: item.t ?? DEFAULT_TIME };
    if (item.x) out.x = item.x;
    if (item.k) out.k = item.k;
    if (item.img) out.img = item.img;
    return out;
  });
}

/** Points d'une réponse : 0 si fausse ; sinon de 1000 (instantanée) à 500 (au dernier moment), comme Kahoot. */
export function pointsFor(isCorrect, elapsedMs, durationMs) {
  if (!isCorrect) return 0;
  const ratio = Math.min(1, Math.max(0, elapsedMs / durationMs));
  return Math.round(MAX_POINTS * (1 - ratio / 2));
}

/**
 * Résultat d'une question, calculé par l'animateur à la révélation.
 * `answers` : { uid → { choice, at } } ; `scores` : { uid → { total, … } } avant la question.
 * Renvoie { counts: [4], scores: { uid → { total, last, correct, streak } } } pour tous les joueurs.
 * `kids` : chaque bonne réponse vaut KIDS_POINTS, quelle que soit la rapidité.
 */
export function scoreQuestion({ answers, correct, startedAt, durationMs, scores, players, kids = false }) {
  const counts = [0, 0, 0, 0];
  const next = {};
  const uids = new Set([...Object.keys(players ?? {}), ...Object.keys(scores ?? {})]);
  for (const uid of uids) {
    const previous = scores?.[uid] ?? {};
    const answer = answers?.[uid];
    const answered = answer && Number.isInteger(answer.choice) && answer.choice >= 0 && answer.choice <= 3;
    if (answered) counts[answer.choice] += 1;
    const isCorrect = Boolean(answered && answer.choice === correct);
    const last = !answered || !isCorrect ? 0 : (kids ? KIDS_POINTS : pointsFor(true, (answer.at ?? startedAt) - startedAt, durationMs));
    next[uid] = {
      total: (previous.total ?? 0) + last,
      last,
      correct: isCorrect,
      answered: Boolean(answered),
      streak: isCorrect ? (previous.streak ?? 0) + 1 : 0,
    };
  }
  return { counts, scores: next };
}

/**
 * Classement : [{ uid, pseudo, avatar, total, last, rank, previousRank }], du meilleur au moins bon.
 * Ex æquo : même rang. `previousRank` : rang avant la dernière question (total - last).
 */
export function leaderboard(players, scores) {
  const rows = Object.entries(players ?? {})
    .filter(([, p]) => p && typeof p.pseudo === 'string')
    .map(([uid, p]) => {
      const s = scores?.[uid] ?? {};
      return {
        uid, pseudo: p.pseudo, avatar: p.avatar ?? AVATARS[0], total: s.total ?? 0, last: s.last ?? 0,
        correct: Boolean(s.correct), answered: Boolean(s.answered), streak: s.streak ?? 0, joinedAt: p.joinedAt ?? 0,
      };
    });
  const rank = (list, key) => {
    const sorted = [...list].sort((x, y) => y[key] - x[key] || x.joinedAt - y.joinedAt || x.pseudo.localeCompare(y.pseudo));
    const ranks = new Map();
    sorted.forEach((row, i) => {
      const previous = sorted[i - 1];
      ranks.set(row.uid, previous && previous[key] === row[key] ? ranks.get(previous.uid) : i + 1);
    });
    return { sorted, ranks };
  };
  for (const row of rows) row.before = row.total - row.last;
  const before = rank(rows, 'before').ranks;
  const { sorted, ranks } = rank(rows, 'total');
  return sorted.map((row) => ({ ...row, rank: ranks.get(row.uid), previousRank: before.get(row.uid) }));
}

/** Secondes restantes (décimales) d'une question ouverte, selon l'heure du serveur. */
export function remainingSeconds(meta, now) {
  if (!meta || meta.status !== STATUS.question || typeof meta.startedAt !== 'number') return 0;
  return Math.max(0, (meta.startedAt + meta.duration * 1000 - now) / 1000);
}

/** Joueurs présents (au moins une connexion ouverte). */
export function onlinePlayers(players) {
  return Object.entries(players ?? {}).filter(([, p]) => p?.connections && Object.keys(p.connections).length > 0).map(([uid]) => uid);
}

export function plural(count, one, many) {
  return `${count} ${count > 1 ? many : one}`;
}

/* ------------------------------------------------------------ Battle royale */

export const MODES = { classic: 'classic', battle: 'battle', kids: 'kids' };
/** Mode enfants : points fixes par bonne réponse, sans bonus de rapidité, et deux fois plus de temps. */
export const KIDS_POINTS = 100;
export const KIDS_TIME_FACTOR = 2;
export const MAX_DURATION = 120;

/** Durée d'une question selon le mode : doublée (120 s au plus) en mode enfants. */
export function questionDuration(seconds, mode) {
  return mode === MODES.kids ? Math.min(MAX_DURATION, seconds * KIDS_TIME_FACTOR) : seconds;
}
export const DEFAULT_LIVES = 3;
export const MIN_LIVES = 1;
export const MAX_LIVES = 5;
export const BATTLE_QUESTIONS = 100; // questions écrites à la création (le thème repasse s'il est plus court)

/**
 * Questions d'une partie battle royale : tout le thème dans un ordre au hasard, puis à nouveau (nouvel ordre,
 * réponses remélangées) jusqu'à `total` questions, pour que la partie aille jusqu'au dernier survivant.
 */
export function pickBattleQuestions(questions, total = BATTLE_QUESTIONS, random = Math.random) {
  const out = [];
  while (out.length < total) out.push(...pickQuestions(questions, questions.length, random));
  return out.slice(0, total);
}

/**
 * Apairage d'une question : groupes de 2 joueurs vivants, un trio si leur nombre est impair, un seul joueur
 * s'il est seul. Évite de remettre face à face des joueurs déjà adversaires à la question précédente
 * (`previous` : liste de groupes), en essayant plusieurs tirages et en gardant le moins répétitif.
 */
export function pairPlayers(uids, previous = [], random = Math.random, tries = 40) {
  const list = [...uids];
  if (list.length <= 1) return list.length ? [list] : [];
  const met = new Set();
  for (const group of previous) for (const a of group) for (const b of group) if (a !== b) met.add(`${a}|${b}`);
  const groupsOf = (order) => {
    const groups = [];
    for (let i = 0; i + 1 < order.length; i += 2) groups.push([order[i], order[i + 1]]);
    if (order.length % 2) groups[groups.length - 1].push(order[order.length - 1]);
    return groups;
  };
  const cost = (groups) => groups.reduce((sum, g) => sum + g.filter((a, i) => g.slice(i + 1).some((b) => met.has(`${a}|${b}`))).length, 0);
  let best = null;
  let bestCost = Infinity;
  for (let t = 0; t < tries && bestCost > 0; t += 1) {
    const groups = groupsOf(shuffle(list, random));
    const c = cost(groups);
    if (c < bestCost) { best = groups; bestCost = c; }
  }
  return best;
}

/**
 * Résout une question de battle royale.
 * - groupes ordinaires : chaque mauvaise réponse (ou absence de réponse) coûte une vie ; s'il y a au moins deux
 *   bonnes réponses, la plus lente coûte une vie (personne ne perd en cas d'égalité parfaite de temps) ;
 * - si tous les joueurs encore en vie tombent à 0 sur cette question, aucun n'est éliminé : ils jouent une
 *   question subsidiaire (`sudden`) ;
 * - question subsidiaire (`sudden` fourni) : le plus rapide parmi les bonnes réponses gagne seul ; si personne n'a
 *   juste, les finalistes sont ex æquo.
 * Renvoie { lives, results: { uid → { lost, reason, lives } }, out: [uid éliminés], winners: [uid] | null, sudden: [uid] | null }.
 * Raisons : 'wrong' (mauvaise réponse), 'none' (pas de réponse), 'slower' (plus lent), 'won' (duel gagné),
 * 'tie' (égalité parfaite), 'alone' (sans adversaire), 'sudden-won', 'sudden-lost', 'sudden-tie'.
 */
export function resolveBattle({ groups, answers, correct, lives, sudden = null }) {
  const answerOf = (uid) => {
    const a = answers?.[uid];
    return a && Number.isInteger(a.choice) ? a : null;
  };
  const isRight = (uid) => answerOf(uid)?.choice === correct;
  const results = {};
  const nextLives = { ...lives };

  if (sudden?.length) {
    const right = sudden.filter(isRight).sort((a, b) => answerOf(a).at - answerOf(b).at);
    let winners;
    if (!right.length) winners = [...sudden];
    else winners = right.filter((uid) => answerOf(uid).at === answerOf(right[0]).at);
    for (const uid of sudden) {
      const won = winners.includes(uid);
      results[uid] = { lost: !won, reason: !right.length ? 'sudden-tie' : (won ? (winners.length > 1 ? 'sudden-tie' : 'sudden-won') : 'sudden-lost'), lives: 0 };
    }
    return { lives: nextLives, results, out: sudden.filter((uid) => !winners.includes(uid)), winners, sudden: null };
  }

  for (const group of groups) {
    if (group.length === 1) {
      const [uid] = group;
      const ok = isRight(uid);
      results[uid] = { lost: !ok, reason: ok ? 'alone' : (answerOf(uid) ? 'wrong' : 'none') };
      continue;
    }
    const right = group.filter(isRight);
    let slowest = [];
    if (right.length >= 2) {
      const times = right.map((uid) => answerOf(uid).at);
      const max = Math.max(...times);
      const min = Math.min(...times);
      if (max !== min) slowest = right.filter((uid) => answerOf(uid).at === max);
    }
    for (const uid of group) {
      if (!isRight(uid)) results[uid] = { lost: true, reason: answerOf(uid) ? 'wrong' : 'none' };
      else if (slowest.includes(uid)) results[uid] = { lost: true, reason: 'slower' };
      else results[uid] = { lost: false, reason: right.length >= 2 && !slowest.length ? 'tie' : 'won' };
    }
  }
  const alive = Object.keys(lives).filter((uid) => lives[uid] > 0);
  for (const uid of alive) if (results[uid]?.lost) nextLives[uid] = Math.max(0, lives[uid] - 1);
  const stillAlive = alive.filter((uid) => nextLives[uid] > 0);
  const fallen = alive.filter((uid) => nextLives[uid] === 0);
  for (const uid of Object.keys(results)) results[uid].lives = nextLives[uid] ?? 0;
  if (!stillAlive.length && fallen.length > 1) {
    return { lives: nextLives, results, out: [], winners: null, sudden: fallen };
  }
  return {
    lives: nextLives, results, out: fallen,
    winners: stillAlive.length === 1 ? stillAlive : (!stillAlive.length ? fallen : null),
    sudden: null,
  };
}

/**
 * Classement final d'une battle royale : vainqueurs (rang 1), puis par question d'élimination,
 * de la plus tardive à la plus précoce (même question : même rang). Les spectateurs n'y figurent pas.
 */
export function battleRanking(players, battle) {
  const winners = new Set(Object.keys(battle?.winners ?? {}));
  const out = battle?.out ?? {};
  const rows = Object.keys(battle?.lives ?? {}).filter((uid) => players?.[uid]?.pseudo).map((uid) => ({
    uid, pseudo: players[uid].pseudo, avatar: players[uid].avatar ?? AVATARS[0],
    lives: battle.lives[uid], winner: winners.has(uid), out: typeof out[uid] === 'number' ? out[uid] : null,
  }));
  const key = (r) => (r.winner ? Infinity : (r.out === null ? 1e6 + r.lives : r.out));
  rows.sort((a, b) => key(b) - key(a) || a.pseudo.localeCompare(b.pseudo));
  rows.forEach((row, i) => { row.rank = i && key(rows[i - 1]) === key(row) ? rows[i - 1].rank : i + 1; });
  return rows;
}

/** Temps de réponse en secondes (réponse `{ at }` et début de la question `startedAt`, en ms), ou null. */
export function answerSeconds(answer, startedAt) {
  if (!Number.isFinite(answer?.at) || !Number.isFinite(startedAt)) return null;
  return Math.max(0, answer.at - startedAt) / 1000;
}

/** Durée lisible au centième : 3.2 → « 3,20 s ». */
export function formatSeconds(seconds) {
  return `${seconds.toFixed(2).replace('.', ',')} s`;
}

/** Texte du résultat d'un duel pour le joueur, à partir de la raison et des adversaires. */
export function duelMessage(result, opponents) {
  const names = opponents.map((o) => o.pseudo);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : (names[0] ?? '');
  switch (result?.reason) {
    case 'won': return names.length ? `Tu gagnes ton duel contre ${list} !` : 'Bonne réponse !';
    case 'tie': return 'Égalité parfaite : personne ne perd de cœur.';
    case 'slower': return `Tu perds un cœur : ${names.length > 1 ? 'tu as été le plus lent' : `${list} a répondu plus vite`}.`;
    case 'wrong': return 'Mauvaise réponse : tu perds un cœur.';
    case 'none': return 'Pas de réponse : tu perds un cœur.';
    case 'alone': return 'Pas d\'adversaire à cette question.';
    case 'sudden-won': return 'Tu remportes la question subsidiaire !';
    case 'sudden-lost': return 'Question subsidiaire perdue.';
    case 'sudden-tie': return 'Toujours à égalité : ex æquo !';
    default: return '';
  }
}

/* ------------------------------------------------------------------ Pouvoirs */

/** Pouvoirs (option, hors battle royale) : Double = points ×2 si juste ; 50/50 = deux mauvaises réponses retirées. */
export const POWERS = {
  double: { icon: '⚡', name: 'Double', hint: 'Tes points comptent double si tu as juste.' },
  fifty: { icon: '✂️', name: '50/50', hint: 'Deux mauvaises réponses disparaissent.' },
};
export const POWER_KEYS = Object.keys(POWERS);
export const MAX_POWERS = 2;
export const POWER_STREAK = 3;

/** Nombre de pouvoirs en réserve : { double: 1, fifty: 0, … } → 1. */
export function powerCount(inventory) {
  return POWER_KEYS.reduce((sum, key) => sum + (Number(inventory?.[key]) || 0), 0);
}

/** Deux mauvaises réponses (indices) tirées au hasard, pour un 50/50. */
export function fiftyHint(correct, random = Math.random) {
  const wrong = [0, 1, 2, 3].filter((i) => i !== correct);
  wrong.splice(Math.floor(random() * wrong.length), 1);
  return wrong;
}

/**
 * Pouvoirs à la révélation de la question `index` (sur `total`), après le calcul des points (`scores`, modifié ici) :
 * Double appliqué, pouvoirs utilisés retirés, puis gains : un pouvoir toutes les POWER_STREAK bonnes réponses
 * d'affilée, et un coup de pouce au tiers du bas du classement à mi-partie. MAX_POWERS en réserve au plus.
 * Renvoie { scores, powers: { uid → inventaire complet, avec `won`/`wonAt` s'il vient d'en gagner un } }.
 */
export function applyPowers({ scores, uses, powers, players, index, total, random = Math.random }) {
  const next = {};
  const uids = Object.keys(scores);
  for (const uid of uids) {
    const inventory = Object.fromEntries(POWER_KEYS.map((key) => [key, Number(powers?.[uid]?.[key]) || 0]));
    const used = uses?.[uid]?.p;
    if (POWER_KEYS.includes(used) && inventory[used] > 0) {
      inventory[used] -= 1;
      if (used === 'double' && scores[uid].correct) {
        scores[uid] = { ...scores[uid], total: scores[uid].total + scores[uid].last, last: scores[uid].last * 2 };
      }
    }
    next[uid] = inventory;
  }
  const give = (uid) => {
    if (powerCount(next[uid]) >= MAX_POWERS) return;
    const key = POWER_KEYS[Math.floor(random() * POWER_KEYS.length)];
    next[uid][key] += 1;
    next[uid].won = key;
    next[uid].wonAt = String(index);
  };
  for (const uid of uids) {
    const { correct, streak } = scores[uid];
    if (correct && streak > 0 && streak % POWER_STREAK === 0) give(uid);
  }
  const present = uids.filter((uid) => players?.[uid]?.pseudo);
  if (total >= 4 && present.length >= 2 && index + 1 === Math.ceil(total / 2)) {
    const ranked = [...present].sort((a, b) => scores[a].total - scores[b].total);
    for (const uid of ranked.slice(0, Math.ceil(present.length / 3))) if (next[uid].wonAt !== String(index)) give(uid);
  }
  return { scores, powers: next };
}
