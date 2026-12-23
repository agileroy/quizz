// Parcours complets sur un serveur en mémoire soumis aux règles de la branche quizz
// (tests/database.rules.json, copie du fichier publié par le dépôt roti), évaluées par tests/rules-sim.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMemoryServer } from '../site/js/memory-db.js';
import { createQuizzStore, ROOT, asList } from '../site/js/quizz-store.js';
import { GAME_TTL_MS } from '../site/js/quizz-core.js';
import { createRulesChecker } from './rules-sim.mjs';

const rulesJson = JSON.parse(await readFile(new URL('./database.rules.json', import.meta.url), 'utf8'));
const checker = createRulesChecker(rulesJson);

const QUESTIONS = Array.from({ length: 6 }, (_, i) => ({
  q: `Question ${i + 1} ?`, a: [`a${i}`, `b${i}`, `c${i}`, `d${i}`], c: i % 4, t: 10 + i, ...(i === 0 ? { x: 'Parce que.' } : {}),
}));

function setup() {
  let clock = 1_800_000_000_000;
  let seed = 42;
  const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const server = createMemoryServer({ now: () => clock, rules: checker });
  const make = (uid, token) => {
    const db = server.client(uid, token);
    return { db, store: createQuizzStore(db, { random }) };
  };
  return { server, make, tick: (ms) => { clock += ms; }, now: () => clock };
}

const game = (code) => `${ROOT}/games/${code}`;
const denied = (promise) => assert.rejects(promise, /PERMISSION_DENIED/);

async function ready(make) {
  const host = make('host');
  const id = await host.store.saveTheme({ title: 'Culture G 2026', description: 'Test', questions: QUESTIONS });
  const code = await host.store.createGame(id, 4);
  return { host, id, code };
}

test('thème : enregistré, relu, remplacé par son auteur, supprimé par l\'administrateur seul', async () => {
  const { server, make, now } = setup();
  const { store } = make('alice');
  const id = await store.saveTheme({ title: '  Culture   G 2026 ', questions: QUESTIONS });
  assert.equal(id, 'culture-g-2026');
  assert.deepEqual(server.read(`${ROOT}/themes/${id}/meta`), { title: 'Culture G 2026', description: '', count: 6, categories: 0, updatedAt: now(), owner: 'alice' });
  const theme = await store.getTheme(id);
  assert.deepEqual(theme.questions, QUESTIONS);
  await store.saveTheme({ title: 'culture g 2026', questions: QUESTIONS.slice(0, 2) });
  assert.equal((await store.getTheme(id)).count, 2);
  assert.equal((await store.findTheme('Culture G 2026')).owner, 'alice');
  assert.equal(store.isAdmin, false);
  assert.equal(await store.deleteTheme(id), false);
  const bob = make('bob').store;
  await assert.rejects(bob.saveTheme({ title: 'Culture G 2026', questions: QUESTIONS }), /quelqu'un d'autre/);
  assert.equal(bob.canReplace(await bob.findTheme('Culture G 2026')), false);
  const admin = make('vincent', { email: 'vinchou59@gmail.com', email_verified: true }).store;
  assert.equal(admin.isAdmin, true);
  assert.equal(admin.canReplace(await admin.findTheme('Culture G 2026')), true);
  assert.ok(await admin.deleteTheme(id));
  assert.equal(await store.getTheme(id), null);
});

test('administrateur : la connexion de démo donne les droits, la déconnexion les retire', async () => {
  const { make } = setup();
  const { store } = make('alice');
  await store.saveTheme({ title: 'Test', questions: QUESTIONS });
  const other = make('bob').store;
  await other.signInAdmin();
  assert.equal(other.isAdmin, true);
  assert.equal(other.email, 'vinchou59@gmail.com');
  assert.ok(await other.deleteTheme('test'));
  await other.signOutAdmin();
  assert.equal(other.isAdmin, false);
});

test('thème : la base refuse une question mal formée', async () => {
  const { make } = setup();
  const { db } = make('alice');
  const bad = { meta: { title: 'X', count: 1, updatedAt: db.TIMESTAMP, owner: 'alice' }, questions: [{ q: 'Q', a: ['1', '2', '3'], c: 0, t: 20 }] };
  await denied(db.set(`${ROOT}/themes/x`, bad));
  bad.questions[0].a.push('4');
  bad.questions[0].c = 4;
  await denied(db.set(`${ROOT}/themes/x`, bad));
  bad.questions[0].c = 3;
  await db.set(`${ROOT}/themes/x`, bad);
});

test('création : questions sans les bonnes réponses, secret lisible par l\'animateur seul', async () => {
  const { server, make } = setup();
  const { host, code } = await ready(make);
  assert.match(code, /^[A-HJKMNP-Z]{4}$/);
  const meta = server.read(`${game(code)}/meta`);
  assert.equal(meta.status, 'lobby');
  assert.equal(meta.total, 4);
  assert.equal(meta.hostUid, 'host');
  const questions = asList(server.read(`${game(code)}/questions`));
  assert.equal(questions.length, 4);
  for (const question of questions) assert.deepEqual(Object.keys(question).sort(), ['a', 'q', 't']);
  const alice = make('alice');
  await denied(alice.db.get(`${game(code)}/secret`));
  assert.ok(await host.db.get(`${game(code)}/secret/0`));
});

test('un joueur ne peut ni piloter la partie, ni compter les points, ni lire les réponses des autres', async () => {
  const { make } = setup();
  const { code } = await ready(make);
  const alice = make('alice');
  assert.equal(await alice.store.join(code, 'Alice', '🦊'), null);
  assert.equal(await alice.store.openQuestion(code, 0), false);
  await denied(alice.db.set(`${game(code)}/scores/alice`, { total: 5000, last: 1000, correct: true, answered: true, streak: 9 }));
  await denied(alice.db.set(`${game(code)}/meta/status`, 'end'));
  await denied(alice.db.get(`${game(code)}/answers/0`));
  assert.equal(await alice.store.deleteGame(code), false);
});

test('pseudo unique dans la partie, libéré au départ', async () => {
  const { make, server } = setup();
  const { code } = await ready(make);
  const alice = make('alice');
  const bob = make('bob');
  assert.equal(await alice.store.join(code, 'Léa', '🦊'), null);
  assert.match(await bob.store.join(code, 'lea', '🐼'), /déjà pris/);
  assert.match(await bob.store.join(code, '', '🐼'), /Choisissez/);
  await alice.store.leave(code, 'Léa');
  assert.equal(server.read(`${game(code)}/players/alice`), null);
  assert.equal(await bob.store.join(code, 'lea', '🐼'), null);
  assert.equal(server.read(`${game(code)}/players/bob/avatar`), '🐼');
});

test('partie complète : réponses pendant le compte à rebours, points façon Kahoot, classement', async () => {
  const { server, make, tick } = setup();
  const { host, code } = await ready(make);
  const alice = make('alice');
  const bob = make('bob');
  const carol = make('carol');
  await alice.store.join(code, 'Alice', '🦊');
  await bob.store.join(code, 'Bob', '🐼');
  await carol.store.join(code, 'Carol', '🐨');
  const correct = server.read(`${game(code)}/secret/0/c`);
  const wrong = (correct + 1) % 4;

  assert.equal(await alice.store.answer(code, '0', correct), false, 'pas de réponse avant l\'ouverture');
  assert.ok(await host.store.openQuestion(code, 0));
  const duration = server.read(`${game(code)}/meta/duration`);
  assert.ok(await alice.store.answer(code, '0', correct)); // instantané : 1000 points
  // Changement d'avis : la dernière réponse compte, avec son heure ; recliquer la même garde l'heure d'origine.
  tick(duration * 100);
  assert.ok(await alice.store.answer(code, '0', wrong));
  assert.equal(server.read(`${game(code)}/answers/0/alice/choice`), wrong);
  assert.ok(await alice.store.answer(code, '0', wrong), 'même choix : rien à réécrire');
  const firstAt = server.read(`${game(code)}/answers/0/alice/at`);
  tick(duration * 100);
  assert.ok(await alice.store.answer(code, '0', wrong));
  assert.equal(server.read(`${game(code)}/answers/0/alice/at`), firstAt);
  tick(-duration * 200);
  assert.ok(await alice.store.answer(code, '0', correct)); // instantané : 1000 points
  tick(duration * 500);
  assert.ok(await bob.store.answer(code, '0', correct)); // à mi-temps : 750 points
  assert.ok(await carol.store.answer(code, '0', wrong));
  await denied(alice.db.get(`${game(code)}/answers/0/bob`));

  assert.ok(await host.store.revealQuestion(code));
  assert.equal(server.read(`${game(code)}/meta/status`), 'reveal');
  const reveal = server.read(`${game(code)}/reveals/0`);
  assert.equal(reveal.c, correct);
  assert.equal(asList(reveal.counts).reduce((a, b) => a + b, 0), 3);
  assert.deepEqual(server.read(`${game(code)}/scores/alice`), { total: 1000, last: 1000, correct: true, answered: true, streak: 1 });
  assert.equal(server.read(`${game(code)}/scores/bob/total`), 750);
  assert.equal(server.read(`${game(code)}/scores/carol/total`), 0);

  assert.ok(await host.store.showScores(code));
  assert.ok(await host.store.openQuestion(code, 1));
  assert.equal(await alice.store.answer(code, '0', correct), false, 'question précédente close');
  tick(server.read(`${game(code)}/meta/duration`) * 1000 + 2500);
  assert.equal(await bob.store.answer(code, '1', 0), false, 'temps écoulé');
  assert.ok(await host.store.revealQuestion(code));
  assert.deepEqual(server.read(`${game(code)}/scores/alice`), { total: 1000, last: 0, correct: false, answered: false, streak: 0 });
  assert.ok(await host.store.endGame(code));
  assert.equal(server.read(`${game(code)}/meta/status`), 'end');
});

test('un spectateur sans pseudo ne peut pas répondre ; l\'animateur peut retirer un joueur', async () => {
  const { server, make } = setup();
  const { host, code } = await ready(make);
  const eve = make('eve');
  await host.store.openQuestion(code, 0);
  assert.equal(await eve.store.answer(code, '0', 1), false);
  const alice = make('alice');
  await alice.store.join(code, 'Alice', '🦊');
  assert.ok(await host.store.kick(code, 'alice', 'Alice'));
  assert.equal(server.read(`${game(code)}/players/alice`), null);
  assert.equal(await alice.store.answer(code, '0', 1), false);
});

test('purge : l\'animateur supprime à la partie suivante ses parties de plus de 24 heures', async () => {
  const { server, make, tick } = setup();
  const { host, code } = await ready(make);
  const other = make('other');
  const otherTheme = await other.store.saveTheme({ title: 'Autre', questions: QUESTIONS });
  const foreign = await other.store.createGame(otherTheme, 2);
  tick(GAME_TTL_MS + 1000);
  const id = await host.store.saveTheme({ title: 'Encore', questions: QUESTIONS });
  await host.store.createGame(id, 2);
  assert.equal(server.read(game(code)), null);
  assert.equal(server.read(`${ROOT}/expiry/${code}`), null);
  assert.ok(server.read(game(foreign)), 'la partie d\'un autre animateur n\'est pas touchée par ce ménage');
});

test('la liste des codes réservés n\'est lisible par personne ; une réservation se lit par son code', async () => {
  const { make } = setup();
  const { code } = await ready(make);
  const other = make('other');
  await assert.rejects(() => other.db.get(`${ROOT}/expiry`));
  assert.equal(typeof await other.db.get(`${ROOT}/expiry/${code}/createdAt`), 'number');
});

test('suppression d\'une partie par son animateur', async () => {
  const { server, make } = setup();
  const { host, code } = await ready(make);
  assert.ok(await host.store.deleteGame(code));
  assert.equal(server.read(game(code)), null);
});

test('battle royale : vies, duels et trio, éliminations jusqu\'au dernier survivant, spectateurs sans effet', async () => {
  const { server, make, tick } = setup();
  const host = make('host');
  const id = await host.store.saveTheme({ title: 'Battle', questions: QUESTIONS });
  const code = await host.store.createGame(id, 10, { mode: 'battle', lives: 1 });
  const meta0 = server.read(`${game(code)}/meta`);
  assert.equal(meta0.mode, 'battle');
  assert.equal(meta0.lives, 1);
  assert.equal(meta0.total, 100);
  const names = ['a', 'b', 'c', 'd', 'e'];
  const players = Object.fromEntries(names.map((uid) => [uid, make(uid)]));
  for (const uid of names) assert.equal(await players[uid].store.join(code, uid.toUpperCase(), '🦊'), null);
  assert.ok(await host.store.openQuestion(code, 0));
  assert.deepEqual(server.read(`${game(code)}/battle/lives`), { a: 1, b: 1, c: 1, d: 1, e: 1 });
  const late = make('late');
  assert.equal(await late.store.join(code, 'Late', '🐼'), null); // retardataire : spectateur
  const groups = asList(server.read(`${game(code)}/battle/duels/0`)).map(asList);
  assert.deepEqual(groups.map((g) => g.length).sort(), [2, 3]);
  const correct = server.read(`${game(code)}/secret/0/c`);
  // Dans chaque groupe, le premier répond juste immédiatement, les autres juste plus tard.
  for (const g of groups) {
    await players[g[0]].store.answer(code, '0', correct);
  }
  tick(1000);
  for (const g of groups) for (const uid of g.slice(1)) await players[uid].store.answer(code, '0', correct);
  assert.ok(await late.store.answer(code, '0', correct), 'un spectateur peut répondre');
  await denied(players.a.db.set(`${game(code)}/battle/lives/a`, 5));
  assert.ok(await host.store.revealQuestion(code));
  const lives = server.read(`${game(code)}/battle/lives`);
  const alive = Object.keys(lives).filter((uid) => lives[uid] > 0);
  assert.equal(alive.length, 2, 'le premier de chaque groupe survit');
  assert.equal(lives.late, undefined);
  for (const g of groups) assert.equal(server.read(`${game(code)}/battle/results/0/${g[1]}/reason`), 'slower');
  // Question suivante : les deux survivants s'affrontent, un seul a juste.
  assert.ok(await host.store.openQuestion(code, 1));
  assert.deepEqual(asList(server.read(`${game(code)}/battle/duels/1`)).map(asList).map((g) => g.sort()), [alive.sort()]);
  const c1 = server.read(`${game(code)}/secret/1/c`);
  await players[alive[0]].store.answer(code, '1', c1);
  await players[alive[1]].store.answer(code, '1', (c1 + 1) % 4);
  assert.ok(await host.store.revealQuestion(code));
  assert.deepEqual(server.read(`${game(code)}/battle/winners`), { [alive[0]]: true });
  assert.equal(server.read(`${game(code)}/battle/out/${alive[1]}`), 1);
  assert.ok(await host.store.endGame(code));
});

test('battle royale : les derniers tombent ensemble, question subsidiaire puis ex æquo', async () => {
  const { server, make } = setup();
  const host = make('host');
  const id = await host.store.saveTheme({ title: 'Battle', questions: QUESTIONS });
  const code = await host.store.createGame(id, 10, { mode: 'battle', lives: 1 });
  const a = make('a');
  const b = make('b');
  await a.store.join(code, 'A', '🦊');
  await b.store.join(code, 'B', '🐼');
  await host.store.openQuestion(code, 0);
  const c0 = server.read(`${game(code)}/secret/0/c`);
  await a.store.answer(code, '0', (c0 + 1) % 4);
  assert.ok(await host.store.revealQuestion(code));
  assert.deepEqual(server.read(`${game(code)}/battle/sudden`), { a: true, b: true });
  assert.equal(server.read(`${game(code)}/battle/winners`), null);
  await host.store.openQuestion(code, 1);
  assert.deepEqual(asList(server.read(`${game(code)}/battle/duels/1`)).map(asList), [['a', 'b']]);
  assert.ok(await host.store.revealQuestion(code));
  assert.deepEqual(server.read(`${game(code)}/battle/winners`), { a: true, b: true });
  assert.equal(server.read(`${game(code)}/battle/sudden`), null);
});

test('images : enregistrées avec le thème, copiées dans la partie ; la base refuse une adresse douteuse', async () => {
  const { server, make } = setup();
  const host = make('host');
  const questions = QUESTIONS.map((item, i) => (i < 2 ? { ...item, img: i ? 'themes/img/drapeau-japon.svg' : 'https://exemple.org/chat.png' } : item));
  const id = await host.store.saveTheme({ title: 'Avec images', questions });
  const theme = await host.store.getTheme(id);
  assert.equal(theme.questions[0].img, 'https://exemple.org/chat.png');
  assert.equal(theme.questions[1].img, 'themes/img/drapeau-japon.svg');
  const code = await host.store.createGame(id, 6);
  const images = asList(server.read(`${game(code)}/questions`)).map((item) => item.img).filter(Boolean).sort();
  assert.deepEqual(images, ['https://exemple.org/chat.png', 'themes/img/drapeau-japon.svg']);

  const { db } = make('alice');
  const bad = (img) => ({ meta: { title: 'X', count: 1, updatedAt: db.TIMESTAMP, owner: 'alice' }, questions: [{ q: 'Q', a: ['1', '2', '3', '4'], c: 0, t: 20, img }] });
  await denied(db.set(`${ROOT}/themes/x`, bad('javascript:alert(1)')));
  await denied(db.set(`${ROOT}/themes/x`, bad('http://exemple.org/chat.png')));
  await denied(db.set(`${ROOT}/themes/x`, bad('themes/img/../secret.svg')));
  await db.set(`${ROOT}/themes/x`, bad('https://exemple.org/chat.png'));
});

test('revanche : l\'animateur relance, les joueurs restent ou partent, ceux qui restent rejoignent la nouvelle partie', async () => {
  const { server, make } = setup();
  const host = make('host');
  const alice = make('alice');
  const bob = make('bob');
  const id = await host.store.saveTheme({ title: 'Revanche', questions: QUESTIONS });
  const code = await host.store.createGame(id, 1);
  assert.equal(await alice.store.join(code, 'Alice', '🦊'), null);
  assert.equal(await bob.store.join(code, 'Bob', '🐼'), null);
  assert.ok(await host.store.endGame(code));

  assert.equal(await alice.store.proposeRematch(code, true), false, 'seul l\'animateur relance');
  assert.ok(await host.store.proposeRematch(code, true));
  assert.equal(server.read(`${game(code)}/meta/replay`), true);

  assert.ok(await alice.store.answerRematch(code, true));
  assert.ok(await bob.store.answerRematch(code, false));
  await denied(alice.db.set(`${game(code)}/players/bob/rematch`, true));
  await denied(alice.db.set(`${game(code)}/players/alice/rematch`, 'oui'));
  assert.equal(server.read(`${game(code)}/players/alice/rematch`), true);
  assert.equal(server.read(`${game(code)}/players/bob/rematch`), false);

  const next = await host.store.createGame(id, 2, { mode: 'battle', lives: 2 });
  await denied(host.db.set(`${game(code)}/meta/next`, 'abcd'));
  await denied(alice.db.set(`${game(code)}/meta/next`, next));
  assert.ok(await host.store.linkRematch(code, next));
  assert.equal(server.read(`${game(code)}/meta/next`), next);

  assert.equal(await alice.store.join(next, 'Alice', '🦊'), null);
  assert.deepEqual(Object.keys(server.read(`${game(next)}/players`)), ['alice']);

  assert.ok(await host.store.proposeRematch(code, false));
  assert.equal(server.read(`${game(code)}/meta/replay`), null);
});

test('mode enfants : partie créée en mode kids, temps doublé, points fixes', async () => {
  const { server, make } = setup();
  const host = make('host');
  const alice = make('alice');
  const id = await host.store.saveTheme({ title: 'Enfants', questions: QUESTIONS });
  const code = await host.store.createGame(id, 2, { mode: 'kids' });
  assert.equal(server.read(`${game(code)}/meta/mode`), 'kids');
  assert.equal(await alice.store.join(code, 'Alice', '🦊'), null);
  assert.ok(await host.store.openQuestion(code, 0));
  const t = server.read(`${game(code)}/questions/0/t`);
  assert.equal(server.read(`${game(code)}/meta/duration`), Math.min(120, t * 2));
  const c = server.read(`${game(code)}/secret/0/c`);
  assert.ok(await alice.store.answer(code, 0, c));
  assert.ok(await host.store.revealQuestion(code));
  assert.equal(server.read(`${game(code)}/scores/alice/last`), 100);
  await denied(host.db.set(`${game(code)}/meta/mode`, 'bebe'));
});

test('pouvoirs : option de la partie, Double appliqué, 50/50 révélé au seul joueur, usage contrôlé par la base', async () => {
  const { server, make } = setup();
  const host = make('host');
  const alice = make('alice');
  const bob = make('bob');
  const id = await host.store.saveTheme({ title: 'Pouvoirs', questions: QUESTIONS });
  const code = await host.store.createGame(id, 4, { powers: true });
  assert.equal(server.read(`${game(code)}/meta/powers`), true);
  const battleCode = await host.store.createGame(id, 4, { mode: 'battle', powers: true });
  assert.equal(server.read(`${game(battleCode)}/meta/powers`), null, 'pas de pouvoirs en battle royale');
  assert.equal(await alice.store.join(code, 'Alice', '🦊'), null);
  assert.equal(await bob.store.join(code, 'Bob', '🐼'), null);
  await denied(alice.db.set(`${game(code)}/powers/alice`, { double: 2, fifty: 0 }));
  assert.ok(await host.store.openQuestion(code, 0));
  assert.equal(await alice.store.usePower(code, 0, 'double'), false, 'pas de pouvoir en réserve');
  await host.db.set(`${game(code)}/powers/alice`, { double: 1, fifty: 0 });
  await host.db.set(`${game(code)}/powers/bob`, { double: 0, fifty: 1 });
  assert.equal(await alice.store.usePower(code, 0, 'fifty'), false, 'pouvoir non possédé');
  assert.ok(await alice.store.usePower(code, 0, 'double'));
  assert.equal(await alice.store.usePower(code, 0, 'double'), false, 'un seul pouvoir par question');
  assert.ok(await bob.store.usePower(code, 0, 'fifty'));
  const c = server.read(`${game(code)}/secret/0/c`);
  assert.ok(await host.store.giveFiftyHint(code, 0, 'bob'));
  const hint = Object.values(server.read(`${game(code)}/hints/0/bob`));
  assert.equal(hint.length, 2);
  assert.ok(!hint.includes(c));
  assert.ok(await bob.db.get(`${game(code)}/hints/0/bob`));
  await denied(alice.db.get(`${game(code)}/hints/0/bob`));
  assert.ok(await alice.store.answer(code, 0, c));
  assert.ok(await host.store.revealQuestion(code));
  const last = server.read(`${game(code)}/scores/alice/last`);
  assert.ok(last >= 1000 && last <= 2000, `points doublés (${last})`);
  assert.deepEqual(server.read(`${game(code)}/powers/alice`), { double: 0, fifty: 0 });
  assert.equal(server.read(`${game(code)}/powers/bob/fifty`), 0);
  assert.equal(await alice.store.usePower(code, 0, 'double'), false, 'question fermée');
});
