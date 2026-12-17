// Cohérence de la copie des règles (tests/database.rules.json, publiée par le dépôt roti) avec le quiz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CODE_ALPHABET, LIMITS, MIN_TIME, MAX_TIME, GAME_TTL_MS, GRACE_MS } from '../site/js/quizz-core.js';
import { ROOT } from '../site/js/quizz-store.js';

const text = await readFile(new URL('./database.rules.json', import.meta.url), 'utf8');
const rules = JSON.parse(text).rules;
const branch = rules[ROOT];

test('copie du fichier du projet roti-vleroy : branches roti, meteo, quizz et confiance, racine fermée', () => {
  assert.equal(text, `${JSON.stringify(JSON.parse(text), null, 2)}\n`);
  assert.deepEqual(Object.keys(rules).sort(), ['.read', '.write', 'confiance', 'meteo', 'quizz', 'roti']);
  assert.equal(rules['.read'], false);
  assert.equal(rules['.write'], false);
});

test('la branche quizz ne fait référence qu\'à elle-même', () => {
  const paths = JSON.stringify(branch).match(/root\.child\('[^']*/g) ?? [];
  assert.ok(paths.length > 0);
  for (const path of paths) assert.ok(path.startsWith("root.child('quizz/"), path);
});

test('les limites des règles correspondent à celles de l\'outil', () => {
  const json = JSON.stringify(branch);
  const alphabet = branch.expiry.$code['.validate'].match(/\[([A-Z-]+)\]\{4\}/)[1];
  const allowed = alphabet.replace(/([A-Z])-([A-Z])/g, (_, a, b) => {
    let out = '';
    for (let c = a.charCodeAt(0); c <= b.charCodeAt(0); c += 1) out += String.fromCharCode(c);
    return out;
  });
  assert.equal(allowed, CODE_ALPHABET);
  assert.ok(json.includes(`now - ${GAME_TTL_MS}`));
  assert.ok(json.includes(`* 1000 + ${GRACE_MS}`));
  const question = branch.themes.$themeId.questions.$i;
  assert.ok(question.q['.validate'].includes(`<= ${LIMITS.question}`));
  assert.ok(question.a.$j['.validate'].includes(`<= ${LIMITS.answer}`));
  assert.ok(question.x['.validate'].includes(`<= ${LIMITS.explanation}`));
  assert.ok(question.t['.validate'].includes(`>= ${MIN_TIME}`) && question.t['.validate'].includes(`<= ${MAX_TIME}`));
  assert.ok(branch.games.$code.players.$uid.pseudo['.validate'].includes(`<= ${LIMITS.pseudo}`));
  assert.ok(branch.themes.$themeId.meta.title['.validate'].includes(`<= ${LIMITS.title}`));
});
