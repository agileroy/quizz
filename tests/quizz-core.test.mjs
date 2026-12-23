import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseQuestionRows, parseCorrect, parseCsv, jsonRows, pickQuestions, pointsFor, scoreQuestion, leaderboard,
  themeId, pseudoKey, generateCode, isValidCode, normalizeCode, titleFromFileName, remainingSeconds, TEMPLATE_HEADERS, answerSeconds, formatSeconds, isImageUrl, themeSheets, questionDuration, KIDS_POINTS, applyPowers, fiftyHint, powerCount,
} from '../site/js/quizz-core.js';

test('lecture des lignes : en-têtes repérés, temps et explication facultatifs', () => {
  const { questions, errors } = parseQuestionRows([
    ['Mon quiz'],
    TEMPLATE_HEADERS,
    ['Capitale de l\'Italie ?', 'Rome', 'Milan', 'Naples', 'Turin', 'a', '', ''],
    ['2 + 2 ?', '3', '4', '5', '22', 'B', 15, 'Facile.'],
    [null, null, null],
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(questions, [
    { q: 'Capitale de l\'Italie ?', a: ['Rome', 'Milan', 'Naples', 'Turin'], c: 0, t: 20 },
    { q: '2 + 2 ?', a: ['3', '4', '5', '22'], c: 1, t: 15, x: 'Facile.' },
  ]);
});

test('lecture des lignes : erreurs détaillées par ligne', () => {
  const { questions, errors } = parseQuestionRows([
    TEMPLATE_HEADERS,
    ['Q1', 'a', 'b', 'c', '', 'A'],
    ['Q2', 'a', 'b', 'c', 'd', 'E'],
    ['Q3', 'a', 'a', 'c', 'd', 'A'],
    ['Q4', 'a', 'b', 'c', 'd', 'D', 300],
    ['Q5', 'a', 'b', 'c', 'd', 'D', '30 s'],
  ]);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].t, 30);
  assert.deepEqual(errors, [
    'Ligne 2 : il manque la réponse D.',
    'Ligne 3 : bonne réponse à indiquer : A, B, C ou D.',
    'Ligne 4 : deux réponses sont identiques.',
    'Ligne 5 : temps à indiquer en secondes, entre 5 et 120.',
  ]);
  assert.match(parseQuestionRows([]).errors[0], /Aucune question/);
});

test('bonne réponse : lettre, chiffre ou texte de la réponse', () => {
  const answers = ['Paris', 'Lyon', 'Nice', 'Lille'];
  assert.equal(parseCorrect('c', answers), 2);
  assert.equal(parseCorrect('Réponse D', answers), 3);
  assert.equal(parseCorrect('2', answers), 1);
  assert.equal(parseCorrect(' lyon ', answers), 1);
  assert.equal(parseCorrect('Marseille', answers), null);
});

test('CSV et JSON', () => {
  assert.deepEqual(parseCsv('Question;Réponse A\n"Dit ""oui"" ?";"a;b"\r\n'), [['Question', 'Réponse A'], ['Dit "oui" ?', 'a;b']]);
  const rows = jsonRows([{ question: 'Q', reponses: ['1', '2', '3', '4'], bonne: 2, temps: 10 }]);
  assert.deepEqual(parseQuestionRows(rows).questions, [{ q: 'Q', a: ['1', '2', '3', '4'], c: 2, t: 10 }]);
});

test('tirage : nombre demandé, réponses mélangées, bonne réponse suivie', () => {
  let seed = 42;
  const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const source = Array.from({ length: 20 }, (_, i) => ({ q: `Q${i}`, a: [`ok${i}`, 'x', 'y', 'z'], c: 0, t: 20 }));
  const picked = pickQuestions(source, 10, random);
  assert.equal(picked.length, 10);
  assert.equal(new Set(picked.map((p) => p.q)).size, 10);
  for (const p of picked) assert.equal(p.a[p.c], `ok${p.q.slice(1)}`);
  assert.ok(new Set(picked.map((p) => p.c)).size > 1, 'la bonne réponse change de place');
  assert.equal(pickQuestions(source, 50, random).length, 20);
});

test('points : 1000 instantané, 500 au dernier moment, 0 si faux', () => {
  assert.equal(pointsFor(true, 0, 20000), 1000);
  assert.equal(pointsFor(true, 10000, 20000), 750);
  assert.equal(pointsFor(true, 25000, 20000), 500);
  assert.equal(pointsFor(false, 0, 20000), 0);
});

test('score d\'une question et classement avec rangs précédents', () => {
  const players = { a: { pseudo: 'A', avatar: '🦊', joinedAt: 1 }, b: { pseudo: 'B', avatar: '🐼', joinedAt: 2 }, c: { pseudo: 'C', joinedAt: 3 } };
  const result = scoreQuestion({
    answers: { a: { choice: 1, at: 1000 }, b: { choice: 2, at: 1000 } },
    correct: 1, startedAt: 1000, durationMs: 20000, players, scores: { b: { total: 1500, streak: 2 } },
  });
  assert.deepEqual(result.counts, [0, 1, 1, 0]);
  assert.deepEqual(result.scores.a, { total: 1000, last: 1000, correct: true, answered: true, streak: 1 });
  assert.deepEqual(result.scores.b, { total: 1500, last: 0, correct: false, answered: true, streak: 0 });
  assert.equal(result.scores.c.answered, false);
  const board = leaderboard(players, result.scores);
  assert.deepEqual(board.map((r) => [r.pseudo, r.rank, r.previousRank]), [['B', 1, 1], ['A', 2, 2], ['C', 3, 2]]);
});

test('identifiants : code de partie, thème, pseudo, titre depuis le fichier', () => {
  const code = generateCode(() => 0.99);
  assert.ok(isValidCode(code));
  assert.equal(normalizeCode(' ab-cd9 '), 'ABCD');
  assert.equal(isValidCode('ABCI'), false);
  assert.equal(themeId('  Culture G : l\'année 2026 !'), 'culture-g-l-annee-2026');
  assert.equal(pseudoKey('Léa.B'), 'lea_b');
  assert.equal(titleFromFileName('culture-g_2026.xlsx'), 'Culture g 2026');
});

test('temps restant selon l\'heure du serveur', () => {
  const meta = { status: 'question', startedAt: 1000, duration: 20 };
  assert.equal(remainingSeconds(meta, 6000), 15);
  assert.equal(remainingSeconds(meta, 30000), 0);
  assert.equal(remainingSeconds({ ...meta, status: 'reveal' }, 6000), 0);
});

test('catégories : lues dans le fichier, comptées, et tirage équilibré entre elles', async () => {
  const { categoriesOf } = await import('../site/js/quizz-core.js');
  const rows = [TEMPLATE_HEADERS, ['Q ?', 'a', 'b', 'c', 'd', 'A', '', '', ' Musique ']];
  assert.equal(parseQuestionRows(rows).questions[0].k, 'Musique');
  const source = [
    ...Array.from({ length: 16 }, (_, i) => ({ q: `S${i}`, a: ['w', 'x', 'y', 'z'], c: 0, t: 20, k: 'Sport' })),
    ...Array.from({ length: 3 }, (_, i) => ({ q: `M${i}`, a: ['w', 'x', 'y', 'z'], c: 0, t: 20, k: 'Musique' })),
    ...Array.from({ length: 3 }, (_, i) => ({ q: `C${i}`, a: ['w', 'x', 'y', 'z'], c: 0, t: 20, k: 'Cinéma' })),
    ...Array.from({ length: 3 }, (_, i) => ({ q: `P${i}`, a: ['w', 'x', 'y', 'z'], c: 0, t: 20, k: 'Politique' })),
  ];
  assert.deepEqual(categoriesOf(source).map((c) => [c.name, c.count]), [['Sport', 16], ['Cinéma', 3], ['Musique', 3], ['Politique', 3]]);
  let seed = 11;
  const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let run = 0; run < 20; run += 1) {
    const picked = pickQuestions(source, 10, random);
    const sport = picked.filter((p) => p.k === 'Sport').length;
    assert.ok(sport <= 4, `au plus 4 questions de sport sur 10 (et non ${sport})`);
    assert.equal(new Set(picked.slice(0, 4).map((p) => p.k)).size, 4, 'les 4 premières questions couvrent les 4 catégories');
  }
});

test('temps de réponse en battle royale : secondes depuis le début de la question, au centième', () => {
  assert.equal(answerSeconds({ choice: 1, at: 13_200 }, 10_000), 3.2);
  assert.equal(formatSeconds(answerSeconds({ choice: 1, at: 13_200 }, 10_000)), '3,20 s');
  assert.equal(formatSeconds(5.754), '5,75 s');
  assert.equal(answerSeconds(undefined, 10_000), null);
  assert.equal(answerSeconds({ choice: 0, at: 9_000 }, 10_000), 0);
  assert.equal(answerSeconds({ choice: 0, at: 12_000 }, undefined), null);
});

test('images : colonne « Image » lue à l\'import, vérifiée, et gardée à l\'export', () => {
  const head = ['Question', 'Réponse A', 'Réponse B', 'Réponse C', 'Réponse D', 'Bonne réponse', 'Temps (s)', 'Explication', 'Catégorie', 'Image'];
  const { questions, errors } = parseQuestionRows([
    head,
    ['Quel drapeau ?', 'Japon', 'Chine', 'Corée', 'Inde', 'A', '', '', 'Drapeaux', 'themes/img/drapeau-japon.svg'],
    ['Quel animal ?', 'Chat', 'Chien', 'Lapin', 'Rat', 'B', '', '', '', 'https://exemple.org/chien.png'],
    ['Sans image ?', '1', '2', '3', '4', 'C', '', '', '', ''],
    ['Image refusée ?', '1', '2', '3', '4', 'D', '', '', '', 'http://exemple.org/x.png'],
  ]);
  assert.deepEqual(errors, ['Ligne 5 : image : indiquez une adresse qui commence par https://.']);
  assert.deepEqual(questions.map((item) => item.img), ['themes/img/drapeau-japon.svg', 'https://exemple.org/chien.png', undefined]);
  assert.equal(themeSheets(questions)[0].rows[1][9], 'themes/img/drapeau-japon.svg');
  assert.equal(isImageUrl('javascript:alert(1)'), false);
  assert.equal(isImageUrl('themes/img/../x.svg'), false);
});

test('mode enfants : 100 points par bonne réponse, quelle que soit la rapidité ; deux fois plus de temps', () => {
  const players = { a: { pseudo: 'A' }, b: { pseudo: 'B' }, c: { pseudo: 'C' } };
  const answers = { a: { choice: 1, at: 1_000 }, b: { choice: 1, at: 19_900 }, c: { choice: 2, at: 500 } };
  const kids = scoreQuestion({ answers, correct: 1, startedAt: 0, durationMs: 20_000, scores: null, players, kids: true });
  assert.equal(kids.scores.a.last, KIDS_POINTS);
  assert.equal(kids.scores.b.last, KIDS_POINTS);
  assert.equal(kids.scores.c.last, 0);
  const classic = scoreQuestion({ answers, correct: 1, startedAt: 0, durationMs: 20_000, scores: null, players });
  assert.ok(classic.scores.a.last > classic.scores.b.last);
  assert.equal(questionDuration(20, 'kids'), 40);
  assert.equal(questionDuration(90, 'kids'), 120);
  assert.equal(questionDuration(20, 'classic'), 20);
});

test('pouvoirs : Double, consommation, gain toutes les 3 bonnes réponses, coup de pouce à mi-partie, 2 au plus', () => {
  const players = { a: { pseudo: 'A' }, b: { pseudo: 'B' }, c: { pseudo: 'C' } };
  const scores = {
    a: { total: 1800, last: 900, correct: true, answered: true, streak: 3 },
    b: { total: 500, last: 0, correct: false, answered: true, streak: 0 },
    c: { total: 100, last: 0, correct: false, answered: false, streak: 0 },
  };
  const powers = { a: { double: 1, fifty: 0 }, b: { double: 1, fifty: 1 } };
  const uses = { a: { p: 'double' }, b: { p: 'double' } };
  const out = applyPowers({ scores, uses, powers, players, index: 1, total: 4, random: () => 0 });
  assert.equal(out.scores.a.last, 1800, 'Double si juste');
  assert.equal(out.scores.a.total, 2700);
  assert.equal(out.scores.b.last, 0, 'Double sans effet si faux');
  assert.equal(out.powers.b.double, 0, 'pouvoir utilisé retiré, même si faux');
  assert.equal(out.powers.a.double, 1, 'Double utilisé puis regagné (série de 3)');
  assert.equal(out.powers.a.wonAt, '1');
  assert.equal(out.powers.c.double, 1, 'coup de pouce au dernier à mi-partie');
  assert.equal(out.powers.b.won, undefined);
  const full = applyPowers({ scores: { a: { ...scores.a } }, uses: {}, powers: { a: { double: 1, fifty: 1 } }, players, index: 5, total: 10 });
  assert.equal(powerCount(full.powers.a), 2, 'pas plus de 2 en réserve');
  for (let k = 0; k < 20; k += 1) {
    const hint = fiftyHint(2, Math.random);
    assert.equal(hint.length, 2);
    assert.ok(!hint.includes(2) && new Set(hint).size === 2);
  }
});
