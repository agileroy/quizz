import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// L'accueil intègre directement le tuto vidéo : la vidéo, son aperçu et ses sous-titres sont publiés avec le site.
test("le tuto vidéo de l'accueil a sa vidéo, son aperçu et ses sous-titres", () => {
  const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  for (const [re, file] of [[/<source src="video\/tuto\.mp4"/, 'mp4'], [/poster="video\/tuto\.jpg"/, 'jpg'], [/<track[^>]+src="video\/tuto\.vtt"/, 'vtt']]) {
    assert.match(page, re, file);
    assert.ok(existsSync(new URL(`../site/video/tuto.${file}`, import.meta.url)), file);
  }
});
