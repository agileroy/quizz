// Lecture et écriture des classeurs : aller-retour, et lecture d'un fichier produit par un vrai tableur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readXlsx, writeXlsx, crc32 } from '../site/js/xlsx.js';
import { templateSheets, themeSheets, parseQuestionRows, TEMPLATE_HEADERS } from '../site/js/quizz-core.js';

test('crc32 de référence', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('aller-retour : un thème exporté se réimporte à l\'identique', async () => {
  const questions = [
    { q: 'Qui a dit « <bonjour> & adieu » ?', a: ['Moi', 'Toi', 'Lui', 'Elle 🦊'], c: 3, t: 20, x: 'Ligne spéciale' },
    { q: 'Deuxième ?', a: ['1', '2', '3', '4'], c: 0, t: 45 },
  ];
  const bytes = writeXlsx(themeSheets(questions));
  const { sheet, rows } = await readXlsx(bytes);
  assert.equal(sheet, 'Questions');
  assert.deepEqual(rows[0], TEMPLATE_HEADERS);
  const parsed = parseQuestionRows(rows);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.questions, [
    { ...questions[0], x: 'Ligne spéciale' },
    questions[1],
  ]);
});

test('le modèle vide ne contient que les en-têtes', async () => {
  const { rows } = await readXlsx(writeXlsx(templateSheets()));
  assert.deepEqual(rows, [TEMPLATE_HEADERS]);
});

test('lecture d\'un classeur enregistré par un tableur (compressé, chaînes partagées, cellules vides)', async () => {
  const bytes = await readFile(new URL('./fixtures/tableur.xlsx', import.meta.url));
  const { rows } = await readXlsx(bytes);
  const { questions, errors } = parseQuestionRows(rows);
  assert.deepEqual(errors, []);
  assert.deepEqual(questions, [
    { q: 'Quelle est la capitale du Canada ?', a: ['Toronto', 'Ottawa', 'Montréal', 'Vancouver'], c: 1, t: 20 },
    { q: 'Combien de côtés a un hexagone ?', a: ['5', '6', '7', '8'], c: 1, t: 15, x: 'Hexa = six.' },
  ]);
});

test('un fichier qui n\'est pas un classeur est refusé', async () => {
  await assert.rejects(readXlsx(new TextEncoder().encode('pas un zip')), /pas un classeur/);
});
