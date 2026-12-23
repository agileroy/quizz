// Actions du quiz sur la base partagée (Firebase en production, mémoire pour les tests et la démo).
// Les règles de la branche quizz (database.rules.json du dépôt roti, copie dans tests/) appliquent les mêmes
// contraintes côté base : seul l'animateur fait avancer la partie et compte les points ; chaque joueur ne
// répond pendant le compte à rebours (il peut changer d'avis tant que la question est ouverte), et ne voit la bonne réponse qu'à la révélation.

import {
  GAME_TTL_MS, GRACE_MS, STATUS, LIMITS, AVATARS, MODES, DEFAULT_LIVES, MIN_LIVES, MAX_LIVES, BATTLE_QUESTIONS,
  generateCode, isValidThemeId, themeId, pickQuestions, pickBattleQuestions, questionDuration, applyPowers, fiftyHint, POWER_KEYS, pairPlayers, resolveBattle,
  pseudoKey, cleanText, validatePseudo, scoreQuestion, categoriesOf, ADMIN_EMAIL,
} from './quizz-core.js?v=__VERSION__';

export const ROOT = 'quizz';
const gamePath = (code) => `${ROOT}/games/${code}`;
const themePath = (id) => `${ROOT}/themes/${id}`;

function cryptoRandom() {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

/** Liste Firebase (objet à clés numériques ou tableau) → tableau dans l'ordre des indices. */
export function asList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter((item) => item !== null && item !== undefined);
  return Object.keys(value).map(Number).filter(Number.isInteger).sort((a, b) => a - b).map((key) => value[key]);
}

function questionFromDb(item) {
  if (!item) return null;
  const out = { q: item.q, a: asList(item.a), c: item.c, t: item.t };
  if (item.x) out.x = item.x;
  if (item.k) out.k = item.k;
  if (item.img) out.img = item.img;
  return out;
}

/** Liste des codes créés par ce navigateur, en mémoire (tests). L'application passe une liste gardée dans le navigateur. */
export function memoryList() {
  let list = [];
  return { read: () => [...list], write: (next) => { list = [...next]; } };
}

/** Liste des codes créés par ce navigateur, gardée dans localStorage sous `key`. */
export function storedList(key) {
  return {
    read() {
      try { const list = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(list) ? list.filter((c) => typeof c === 'string') : []; } catch { return []; }
    },
    write(list) {
      try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* stockage indisponible : pas de ménage automatique */ }
    },
  };
}

export function createQuizzStore(db, { random = cryptoRandom, hosted = memoryList() } = {}) {
  let stopPresence = null;
  let presenceFor = null;

  function watchMany(paths, callback) {
    const values = {};
    const pending = new Set(Object.keys(paths));
    const stops = Object.entries(paths).map(([key, path]) => db.onValue(path, (value) => {
      values[key] = value;
      pending.delete(key);
      if (!pending.size) callback({ ...values });
    }));
    return () => stops.forEach((stop) => stop());
  }

  const store = {
    get uid() { return db.uid; },
    start: () => db.start(),
    serverNow: () => db.serverNow(),
    onConnection: (callback) => db.onConnection(callback),

    // ------------------------------------------------------------ Thèmes

    /** Liste des thèmes : `callback([{ id, title, description, count, updatedAt }])`, triée par titre. */
    watchThemes(callback) {
      return db.onValue(`${ROOT}/themes`, (value) => {
        const list = Object.entries(value ?? {})
          .filter(([, theme]) => theme?.meta)
          .map(([id, theme]) => ({ id, ...theme.meta }))
          .sort((x, y) => x.title.localeCompare(y.title, 'fr'));
        callback(list);
      });
    },

    async getTheme(id) {
      const theme = await db.get(themePath(id));
      if (!theme?.meta) return null;
      return { id, ...theme.meta, questions: asList(theme.questions).map(questionFromDb) };
    },

    /** En-tête du thème portant ce titre, ou null s'il n'existe pas. */
    findTheme(title) {
      return db.get(`${themePath(themeId(title))}/meta`).then((meta) => meta ?? null, () => null);
    },

    // ------------------------------------------------------------ Administration

    /** Vrai si la connexion est celle du compte Google de l'administrateur. */
    get isAdmin() { return Boolean(db.email) && db.email === ADMIN_EMAIL; },
    get email() { return db.email ?? null; },
    signInAdmin() { return db.signInAdmin(ADMIN_EMAIL); },
    signOutAdmin() { return db.signOutAdmin(); },

    /** Un thème peut être remplacé par son auteur (même navigateur) ou par l'administrateur. */
    canReplace(meta) {
      return !meta || this.isAdmin || meta.owner === db.uid;
    },

    /** Crée ou remplace le thème du même titre. Renvoie son identifiant. */
    async saveTheme({ title, description = '', questions }) {
      const cleanTitle = cleanText(title);
      if (!cleanTitle) throw new Error('Donnez un titre au thème.');
      if (cleanTitle.length > LIMITS.title) throw new Error(`Titre trop long (${LIMITS.title} caractères au plus).`);
      const cleanDescription = cleanText(description).slice(0, LIMITS.description);
      if (!questions?.length) throw new Error('Le thème doit contenir au moins une question.');
      if (questions.length > LIMITS.questions) throw new Error(`${LIMITS.questions} questions au plus par thème.`);
      const id = themeId(cleanTitle);
      const existing = await db.get(`${themePath(id)}/meta`).catch(() => null);
      if (!this.canReplace(existing)) {
        throw new Error(`Un thème « ${existing.title} » existe déjà et a été importé par quelqu'un d'autre : choisissez un autre titre.`);
      }
      const value = {
        meta: {
          title: cleanTitle, description: cleanDescription, count: questions.length,
          categories: categoriesOf(questions).length, updatedAt: db.TIMESTAMP, owner: db.uid,
        },
        questions: questions.map((item) => {
          const out = { q: item.q, a: item.a, c: item.c, t: item.t };
          if (item.x) out.x = item.x;
          if (item.k) out.k = item.k;
          if (item.img) out.img = item.img;
          return out;
        }),
      };
      await db.set(themePath(id), value);
      return id;
    },

    /** Suppression réservée à l'administrateur (les règles de la base la refusent aux autres). */
    deleteTheme(id) {
      if (!isValidThemeId(id) || !this.isAdmin) return Promise.resolve(false);
      return db.remove(themePath(id)).then(() => true, () => false);
    },

    // ------------------------------------------------------------ Animateur

    /**
     * Supprime les parties créées par ce navigateur il y a plus de 24 heures (les règles l'autorisent
     * à tous au-delà de ce délai) et oublie celles qui n'existent plus. La liste des codes réservés n'est
     * lisible par personne : chaque réservation se lit par son code.
     */
    async sweepExpired() {
      const codes = [...new Set(hosted.read())];
      if (!codes.length) return [];
      const limit = db.serverNow() - GAME_TTL_MS;
      const entries = await Promise.all(codes.map(async (code) =>
        [code, await db.get(`${ROOT}/expiry/${code}/createdAt`).catch(() => undefined)]));
      const old = entries.filter(([, createdAt]) => typeof createdAt === 'number' && createdAt < limit).map(([code]) => code);
      const gone = entries.filter(([, createdAt]) => createdAt === null).map(([code]) => code);
      await Promise.all(old.map((code) =>
        db.update(ROOT, { [`games/${code}`]: null, [`expiry/${code}`]: null }).catch(() => {})));
      const drop = new Set([...old, ...gone]);
      if (drop.size) hosted.write(hosted.read().filter((code) => !drop.has(code)));
      return old;
    },

    /**
     * Crée une partie de `count` questions tirées du thème ; le navigateur appelant en est l'animateur.
     * Les bonnes réponses et les explications restent dans `secret`, lisible par l'animateur seul.
     */
    async createGame(id, count, { mode = MODES.classic, lives = DEFAULT_LIVES, powers = false } = {}) {
      const theme = await store.getTheme(id);
      if (!theme) throw new Error('Thème introuvable.');
      const battle = mode === MODES.battle;
      const picked = battle
        ? pickBattleQuestions(theme.questions, BATTLE_QUESTIONS, random)
        : pickQuestions(theme.questions, count, random);
      await store.sweepExpired();
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const code = generateCode(random);
        const reserved = await db.claim(`${ROOT}/expiry/${code}`, { createdAt: db.TIMESTAMP, hostUid: db.uid });
        if (!reserved) continue;
        const createdAt = (await db.get(`${ROOT}/expiry/${code}/createdAt`)) ?? db.serverNow();
        hosted.write([...hosted.read().filter((c) => c !== code), code]);
        await db.update(gamePath(code), {
          meta: {
            hostUid: db.uid, createdAt, themeId: id, title: theme.title, total: picked.length, status: STATUS.lobby,
            mode: battle ? MODES.battle : (mode === MODES.kids ? MODES.kids : MODES.classic),
            ...(battle ? { lives: Math.min(MAX_LIVES, Math.max(MIN_LIVES, Math.round(lives) || DEFAULT_LIVES)) } : {}),
            ...(!battle && powers ? { powers: true } : {}),
          },
          questions: picked.map(({ q, a, t, k, img }) => ({ q, a, t, ...(k ? { k } : {}), ...(img ? { img } : {}) })),
          secret: picked.map(({ c, x }) => (x ? { c, x } : { c })),
        });
        return code;
      }
      throw new Error('Impossible de trouver un code de partie libre.');
    },

    /** Ouvre la question `index` : le compte à rebours part de l'heure du serveur. */
    async openQuestion(code, index) {
      const base = gamePath(code);
      const [t, meta] = await Promise.all([db.get(`${base}/questions/${index}/t`), db.get(`${base}/meta`)]);
      if (typeof t !== 'number' || !meta) return false;
      const changes = {
        'meta/status': STATUS.question, 'meta/current': String(index), 'meta/startedAt': db.TIMESTAMP, 'meta/duration': questionDuration(t, meta.mode),
      };
      if (meta.mode === MODES.battle) {
        // Battle royale : vies données aux joueurs présents à la première question, puis apairage des survivants.
        const battle = (await db.get(`${base}/battle`)) ?? {};
        let lives = battle.lives;
        if (!lives) {
          const players = (await db.get(`${base}/players`)) ?? {};
          lives = Object.fromEntries(Object.entries(players).filter(([, p]) => p?.pseudo).map(([uid]) => [uid, meta.lives ?? DEFAULT_LIVES]));
          for (const [uid, n] of Object.entries(lives)) changes[`battle/lives/${uid}`] = n;
        }
        const sudden = Object.keys(battle.sudden ?? {});
        const previous = asList(battle.duels?.[index - 1]).map(asList);
        const alive = Object.keys(lives).filter((uid) => lives[uid] > 0);
        const groups = sudden.length ? [sudden] : pairPlayers(alive, previous, random);
        changes[`battle/duels/${index}`] = groups;
      }
      return db.update(base, changes).then(() => true, () => false);
    },

    /** Révèle la bonne réponse et compte les points de la question en cours (une seule écriture). */
    async revealQuestion(code) {
      const base = gamePath(code);
      const meta = await db.get(`${base}/meta`);
      if (!meta || meta.status !== STATUS.question) return false;
      const index = meta.current;
      const [answers, secret, scores, players] = await Promise.all([
        db.get(`${base}/answers/${index}`), db.get(`${base}/secret/${index}`),
        db.get(`${base}/scores`), db.get(`${base}/players`),
      ]);
      if (!secret) return false;
      const powerChanges = {};
      const result = scoreQuestion({
        answers, correct: secret.c, startedAt: meta.startedAt, durationMs: meta.duration * 1000, scores, players,
        kids: meta.mode === MODES.kids,
      });
      if (meta.powers) {
        const [uses, powers] = await Promise.all([db.get(`${base}/uses/${index}`), db.get(`${base}/powers`)]);
        const applied = applyPowers({
          scores: result.scores, uses, powers, players, index: Number(index), total: meta.total, random,
        });
        result.scores = applied.scores;
        for (const [uid, inventory] of Object.entries(applied.powers)) powerChanges[`powers/${uid}`] = inventory;
      }
      const reveal = { c: secret.c, counts: result.counts };
      if (secret.x) reveal.x = secret.x;
      const changes = { ...powerChanges, [`reveals/${index}`]: reveal, 'meta/status': STATUS.reveal };
      for (const [uid, score] of Object.entries(result.scores)) changes[`scores/${uid}`] = score;
      if (meta.mode === MODES.battle) {
        const battle = (await db.get(`${base}/battle`)) ?? {};
        const sudden = Object.keys(battle.sudden ?? {});
        const outcome = resolveBattle({
          groups: asList(battle.duels?.[index]).map(asList), answers, correct: secret.c, lives: battle.lives ?? {},
          sudden: sudden.length ? sudden : null,
        });
        for (const [uid, n] of Object.entries(outcome.lives)) changes[`battle/lives/${uid}`] = n;
        for (const [uid, r] of Object.entries(outcome.results)) changes[`battle/results/${index}/${uid}`] = r;
        for (const uid of outcome.out) changes[`battle/out/${uid}`] = Number(index);
        changes['battle/sudden'] = outcome.sudden ? Object.fromEntries(outcome.sudden.map((uid) => [uid, true])) : null;
        if (outcome.winners) changes['battle/winners'] = Object.fromEntries(outcome.winners.map((uid) => [uid, true]));
      }
      return db.update(base, changes).then(() => true, () => false);
    },

    showScores(code) {
      return db.set(`${gamePath(code)}/meta/status`, STATUS.scores).then(() => true, () => false);
    },

    /** Fin de partie ; en battle royale sans vainqueur désigné (questions épuisées), les survivants sont ex æquo. */
    async endGame(code) {
      const base = gamePath(code);
      const changes = { 'meta/status': STATUS.end };
      const battle = await db.get(`${base}/battle`).catch(() => null);
      if (battle?.lives && !battle.winners) {
        const alive = Object.keys(battle.lives).filter((uid) => battle.lives[uid] > 0);
        const finalists = alive.length ? alive : Object.keys(battle.sudden ?? {});
        if (finalists.length) changes['battle/winners'] = Object.fromEntries(finalists.map((uid) => [uid, true]));
      }
      return db.update(base, changes).then(() => true, () => false);
    },

    /**
     * Revanche : l'animateur propose une nouvelle partie aux mêmes joueurs (`open` vrai) ou retire sa proposition.
     * Les joueurs répondent avec `answerRematch` ; `linkRematch` leur donne ensuite le code de la nouvelle partie.
     */
    proposeRematch(code, open = true) {
      return db.set(`${gamePath(code)}/meta/replay`, open ? true : null).then(() => true, () => false);
    },

    /** Le joueur reste (true) ou part (false) pour la nouvelle partie proposée par l'animateur. */
    answerRematch(code, stay) {
      return db.set(`${gamePath(code)}/players/${db.uid}/rematch`, Boolean(stay)).then(() => true, () => false);
    },

    /** Indique aux joueurs de la partie `code` le code de la nouvelle partie. */
    linkRematch(code, next) {
      return db.set(`${gamePath(code)}/meta/next`, next).then(() => true, () => false);
    },

    deleteGame(code) {
      return db.update(ROOT, { [`games/${code}`]: null, [`expiry/${code}`]: null }).then(() => true, () => false);
    },

    /** Retire un joueur de la partie (son pseudo redevient libre). */
    async kick(code, uid, pseudo) {
      const changes = { [`players/${uid}`]: null };
      if (pseudo) changes[`pseudos/${pseudoKey(pseudo)}`] = null;
      return db.update(gamePath(code), changes).then(() => true, () => false);
    },

    /** Vue animateur : tout l'état utile, en temps réel. */
    watchHost(code, callback) {
      return watchMany({
        meta: `${gamePath(code)}/meta`,
        questions: `${gamePath(code)}/questions`,
        secret: `${gamePath(code)}/secret`,
        players: `${gamePath(code)}/players`,
        scores: `${gamePath(code)}/scores`,
        reveals: `${gamePath(code)}/reveals`,
        battle: `${gamePath(code)}/battle`,
        powers: `${gamePath(code)}/powers`,
      }, callback);
    },

    /** Réponses à une question (animateur), pour savoir qui a déjà répondu. */
    watchAnswers(code, index, callback) {
      return db.onValue(`${gamePath(code)}/answers/${index}`, (value) => callback(value ?? {}));
    },

    // ------------------------------------------------------------ Joueur

    getMeta(code) {
      return db.get(`${gamePath(code)}/meta`);
    },

    /** Vue joueur : en-tête, questions (sans les bonnes réponses), révélations, joueurs et scores. */
    watchPlayer(code, callback) {
      return watchMany({
        meta: `${gamePath(code)}/meta`,
        questions: `${gamePath(code)}/questions`,
        reveals: `${gamePath(code)}/reveals`,
        players: `${gamePath(code)}/players`,
        scores: `${gamePath(code)}/scores`,
        battle: `${gamePath(code)}/battle`,
        powers: `${gamePath(code)}/powers`,
      }, callback);
    },

    /** Utilise un pouvoir sur la question `index` (un seul par question). False si refusé. */
    usePower(code, index, power) {
      if (!POWER_KEYS.includes(power)) return Promise.resolve(false);
      return db.set(`${gamePath(code)}/uses/${index}/${db.uid}`, { p: power, at: db.TIMESTAMP }).then(() => true, () => false);
    },

    /** Pouvoirs utilisés sur la question `index` (vue animateur) : `callback({ uid → { p, at } })`. */
    watchUses(code, index, callback) {
      return db.onValue(`${gamePath(code)}/uses/${index}`, (value) => callback(value ?? {}));
    },

    /** L'animateur donne à `uid` les deux mauvaises réponses à retirer (50/50). */
    async giveFiftyHint(code, index, uid) {
      const base = gamePath(code);
      const [secret, existing] = await Promise.all([db.get(`${base}/secret/${index}`), db.get(`${base}/hints/${index}/${uid}`)]);
      if (!secret || existing) return false;
      return db.set(`${base}/hints/${index}/${uid}`, fiftyHint(secret.c, random)).then(() => true, () => false);
    },

    /** Mon pouvoir sur la question `index` et, pour un 50/50, les réponses retirées : `callback({ use, hint })`. */
    watchMyPower(code, index, callback) {
      let use = null;
      let hint = null;
      const emit = () => callback({ use, hint });
      const stops = [
        db.onValue(`${gamePath(code)}/uses/${index}/${db.uid}`, (value) => { use = value?.p ?? null; emit(); }),
        db.onValue(`${gamePath(code)}/hints/${index}/${db.uid}`, (value) => { hint = value ? Object.values(value).map(Number) : null; emit(); }),
      ];
      return () => stops.forEach((stop) => stop());
    },

    /** Ma réponse à une question : `callback(choix | null)`. */
    watchMyAnswer(code, index, callback) {
      return db.onValue(`${gamePath(code)}/answers/${index}/${db.uid}`, (value) =>
        callback(Number.isInteger(value?.choice) ? value.choice : null));
    },

    /**
     * Rejoint la partie avec un pseudo (unique dans la partie) et un avatar.
     * Renvoie null, ou un message d'erreur.
     */
    async join(code, rawPseudo, avatar, previousPseudo = null) {
      const error = validatePseudo(rawPseudo);
      if (error) return error;
      const pseudo = cleanText(rawPseudo);
      const icon = AVATARS.includes(avatar) ? avatar : AVATARS[0];
      const base = gamePath(code);
      const players = (await db.get(`${base}/players`).catch(() => null)) ?? {};
      const present = (uid) => Boolean(players[uid]?.connections);
      let claimed = false;
      try {
        claimed = await db.transaction(`${base}/pseudos/${pseudoKey(pseudo)}`, (owner) =>
          (owner === null || owner === db.uid || !present(owner) ? db.uid : undefined));
      } catch {
        claimed = false;
      }
      if (!claimed) return `« ${pseudo} » est déjà pris dans cette partie : choisissez un autre pseudo.`;
      try {
        const existing = players[db.uid];
        await db.update(`${base}/players/${db.uid}`, {
          pseudo, avatar: icon, joinedAt: existing?.joinedAt ?? db.TIMESTAMP,
        });
      } catch {
        return 'Impossible de rejoindre la partie : elle a peut-être été supprimée.';
      }
      if (previousPseudo && pseudoKey(previousPseudo) !== pseudoKey(pseudo)) {
        await db.remove(`${base}/pseudos/${pseudoKey(previousPseudo)}`).catch(() => {});
      }
      store.openPresence(code);
      return null;
    },

    /**
     * Répond à la question `index`, ou change de réponse tant qu'elle est ouverte : l'heure retenue pour les points
     * est celle de la dernière réponse. Le même choix n'est pas réécrit (son heure reste). False si refusé.
     */
    answer(code, index, choice) {
      if (!Number.isInteger(choice) || choice < 0 || choice > 3) return Promise.resolve(false);
      const path = `${gamePath(code)}/answers/${index}/${db.uid}`;
      return Promise.all([
        db.get(`${gamePath(code)}/meta`).catch(() => null),
        db.get(`${path}/choice`).catch(() => null),
      ]).then(([meta, previous]) => {
        const open = meta?.status === STATUS.question && String(meta.current) === String(index)
          && db.serverNow() <= meta.startedAt + meta.duration * 1000 + GRACE_MS;
        if (!open) return false;
        if (previous === choice) return true;
        return db.set(path, { choice, at: db.TIMESTAMP }).then(() => true, () => false);
      });
    },

    /** Quitte la partie : retire le joueur, libère son pseudo. */
    async leave(code, pseudo) {
      await store.closePresence();
      const changes = { [`players/${db.uid}`]: null };
      if (pseudo) changes[`pseudos/${pseudoKey(pseudo)}`] = null;
      await db.update(gamePath(code), changes).catch(() => {});
    },

    openPresence(code) {
      if (presenceFor === code) return;
      stopPresence?.();
      presenceFor = code;
      stopPresence = db.presence(`${gamePath(code)}/players/${db.uid}/connections`);
    },

    async closePresence() {
      const stop = stopPresence;
      stopPresence = null;
      presenceFor = null;
      await stop?.();
    },
  };
  return store;
}
