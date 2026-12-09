import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairPlayers, resolveBattle, battleRanking, pickBattleQuestions, duelMessage } from '../site/js/quizz-core.js';

const seeded = (seed = 7) => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const ans = (choice, at) => ({ choice, at });

test('apairage : paires, trio si impair, évite les adversaires de la question précédente', () => {
  const r = seeded();
  const four = pairPlayers(['a', 'b', 'c', 'd'], [], r);
  assert.deepEqual(four.map((g) => g.length), [2, 2]);
  const five = pairPlayers(['a', 'b', 'c', 'd', 'e'], [], r);
  assert.deepEqual(five.map((g) => g.length).sort(), [2, 3]);
  assert.deepEqual(new Set(five.flat()), new Set(['a', 'b', 'c', 'd', 'e']));
  for (let i = 0; i < 20; i += 1) {
    const next = pairPlayers(['a', 'b', 'c', 'd'], [['a', 'b'], ['c', 'd']], r);
    for (const g of next) assert.ok(!(g.includes('a') && g.includes('b')) && !(g.includes('c') && g.includes('d')));
  }
  assert.deepEqual(pairPlayers(['a'], [], r), [['a']]);
  assert.deepEqual(pairPlayers([], [], r), []);
});

test('duel : le plus lent des deux justes perd un cœur, les faux perdent tous un cœur', () => {
  const lives = { a: 3, b: 3, c: 3, d: 3 };
  const res = resolveBattle({
    groups: [['a', 'b'], ['c', 'd']], correct: 1, lives,
    answers: { a: ans(1, 100), b: ans(1, 200), c: ans(0, 100) },
  });
  assert.deepEqual(res.lives, { a: 3, b: 2, c: 2, d: 2 });
  assert.equal(res.results.a.reason, 'won');
  assert.equal(res.results.b.reason, 'slower');
  assert.equal(res.results.c.reason, 'wrong');
  assert.equal(res.results.d.reason, 'none');
  assert.equal(res.winners, null);
});

test('duel : un juste et un faux, seul le faux perd ; égalité parfaite de temps, personne ne perd', () => {
  const res = resolveBattle({ groups: [['a', 'b'], ['c', 'd']], correct: 2, lives: { a: 2, b: 2, c: 2, d: 2 },
    answers: { a: ans(2, 300), b: ans(0, 100), c: ans(2, 150), d: ans(2, 150) } });
  assert.deepEqual(res.lives, { a: 2, b: 1, c: 2, d: 2 });
  assert.equal(res.results.c.reason, 'tie');
});

test('trio : les faux perdent, et le plus lent des justes', () => {
  const res = resolveBattle({ groups: [['a', 'b', 'c']], correct: 0, lives: { a: 3, b: 3, c: 3 },
    answers: { a: ans(0, 100), b: ans(0, 300), c: ans(3, 50) } });
  assert.deepEqual(res.lives, { a: 3, b: 2, c: 2 });
});

test('élimination et vainqueur : le dernier en vie gagne', () => {
  const res = resolveBattle({ groups: [['a', 'b']], correct: 0, lives: { a: 1, b: 1, x: 0 },
    answers: { a: ans(0, 100), b: ans(0, 200) } });
  assert.deepEqual(res.out, ['b']);
  assert.deepEqual(res.winners, ['a']);
});

test('tous à zéro en même temps : question subsidiaire, puis ex æquo si personne n\'a juste', () => {
  const res = resolveBattle({ groups: [['a', 'b']], correct: 0, lives: { a: 1, b: 1 }, answers: { a: ans(1, 1), b: ans(2, 2) } });
  assert.deepEqual(res.sudden, ['a', 'b']);
  assert.deepEqual(res.out, []);
  assert.equal(res.winners, null);
  const won = resolveBattle({ groups: [], sudden: ['a', 'b'], correct: 3, lives: res.lives, answers: { a: ans(3, 500), b: ans(3, 200) } });
  assert.deepEqual(won.winners, ['b']);
  assert.deepEqual(won.out, ['a']);
  assert.equal(won.results.a.reason, 'sudden-lost');
  const tie = resolveBattle({ groups: [], sudden: ['a', 'b'], correct: 3, lives: res.lives, answers: { a: ans(0, 1) } });
  assert.deepEqual(tie.winners, ['a', 'b']);
  assert.equal(tie.results.b.reason, 'sudden-tie');
});

test('classement final : vainqueur, puis du dernier éliminé au premier, ex æquo au même rang', () => {
  const players = { a: { pseudo: 'A' }, b: { pseudo: 'B' }, c: { pseudo: 'C' }, d: { pseudo: 'D' }, late: { pseudo: 'Late' } };
  const rows = battleRanking(players, { lives: { a: 1, b: 0, c: 0, d: 0 }, winners: { a: true }, out: { b: 7, c: 3, d: 3 } });
  assert.deepEqual(rows.map((r) => [r.pseudo, r.rank]), [['A', 1], ['B', 2], ['C', 3], ['D', 3]]);
});

test('questions d\'une battle royale : le thème repasse dans un nouvel ordre', () => {
  const source = Array.from({ length: 4 }, (_, i) => ({ q: `Q${i}`, a: ['w', 'x', 'y', 'z'], c: 0, t: 20 }));
  const picked = pickBattleQuestions(source, 10, seeded());
  assert.equal(picked.length, 10);
  assert.equal(new Set(picked.slice(0, 4).map((q) => q.q)).size, 4);
});

test('messages de duel', () => {
  assert.equal(duelMessage({ reason: 'slower' }, [{ pseudo: 'Tom' }]), 'Tu perds un cœur : Tom a répondu plus vite.');
  assert.equal(duelMessage({ reason: 'won' }, [{ pseudo: 'Tom' }, { pseudo: 'Léa' }]), 'Tu gagnes ton duel contre Tom et Léa !');
});
