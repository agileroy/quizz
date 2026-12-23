# quizz

Quiz à choix multiples façon Kahoot pour lancer une rétro, sans publicité : l'animateur projette (ou partage en visio) les questions, chacun répond depuis son ordinateur ou son téléphone, et le classement évolue à chaque question.

**Site : https://agileroy.github.io/quizz/**

## Fonctionnement

- **Thèmes** : un thème est une liste de questions à 4 réponses, dont une seule est juste. On les importe depuis un fichier Excel (modèle vide à télécharger depuis la page « Thèmes »), CSV ou JSON ; un import qui porte le titre d'un thème existant le remplace, s'il vient de son auteur (même navigateur) ou de l'administrateur. Les thèmes sont publics : partagés entre tous les animateurs, ils doivent rester cohérents et partageables avec le grand public (note sur la page « Thèmes »). Ils s'exportent en Excel pour être modifiés puis réimportés. **Seul l'administrateur supprime un thème** : connexion Google depuis le bas de la page « Thèmes », réservée au compte `vinchou59@gmail.com` (adresse vérifiée), contrôlée aussi par les règles de la base ; les autres sont invités à le contacter. L'accueil a un encart dédié pour importer un thème et télécharger le modèle. Les **thèmes fournis** avec l'outil (dossier [`site/themes/`](site/themes/), listés dans `site/themes/index.json` : fichier, titre, description) s'importent en un clic depuis la page « Thèmes » ; premier thème : `culture-generale-2026.xlsx` (44 questions sur 2026 en 6 catégories : sport (dont JO d'hiver), musique, cinéma, politique et monde, sciences et espace, culture et loisirs) ; puis, pour jouer en famille, `dessins-animes.xlsx` (64 questions en 8 catégories : Disney, Pixar, DreamWorks, Ghibli, Astérix…), `animaux.xlsx` (48 questions en 6 catégories, dont 6 illustrées en pixel art) `annees-80-90.xlsx` (48 questions en 6 catégories : jouets, télé, jeux vidéo, musique, cinéma, vie quotidienne), `geographie.xlsx` (51, dont 8 drapeaux en images), `sciences-rigolotes.xlsx` (40), `contes-et-livres.xlsx` (48), `histoire-de-france.xlsx` (48), `noel.xlsx` (40), `vrai-ou-faux.xlsx` (40), `super-heros.xlsx` (40), `records-insolites.xlsx` (40) ; et pour briser la glace en début de rétro, `culture-geek.xlsx` (dont 10 questions illustrées en pixel art), `logos-et-marques.xlsx` (37 questions, dont 12 illustrées) et `series-cultes.xlsx` (30 questions chacun). Pour en ajouter un : déposer le fichier Excel dans ce dossier et l'ajouter à `index.json`.
- **Une partie** : l'animateur choisit un thème et un nombre de questions (10 par défaut), tirées au hasard à tour de rôle dans chaque catégorie du thème (pas 8 questions de sport sur 10) ; les réponses sont mélangées à chaque partie. Il projette le code de 4 lettres, l'adresse (copiable) et le QR code (agrandissable d'un clic).
- **Joueurs** : un pseudo (unique dans la partie, mémorisé dans le navigateur) et un avatar, sans compte. Chacun voit la question et les 4 réponses sur son écran, ce qui convient aux rétros à distance où l'écran partagé peut avoir du retard. Un retardataire peut rejoindre en cours de partie ; l'animateur peut retirer un joueur d'un clic.
- **Déroulé** : l'animateur lance chaque question ; un compte à rebours (20 s par défaut, réglable par question de 5 à 120 s) tourne sur tous les écrans. La bonne réponse est révélée à la fin du temps, ou dès que tous les joueurs connectés ont répondu (« Révéler maintenant » pour abréger) : répartition des réponses, explication facultative, verdict et points de chacun sur son écran. Puis le classement animé, et à la fin le podium, affiché aussi sur l'écran de chaque joueur (sa place mise en avant). Le mode **Enfants** ne compte que les bonnes réponses : 100 points chacune, sans bonus de rapidité, avec deux fois plus de temps par question. L'option **Pouvoirs** (hors battle royale) fait gagner un pouvoir toutes les 3 bonnes réponses d'affilée, plus un coup de pouce aux derniers à mi-partie : ⚡ Double (points doublés si juste) ou ✂️ 50/50 (deux mauvaises réponses retirées), un par question, deux en réserve au plus. Depuis le podium, l'animateur peut relancer une partie avec les mêmes joueurs : chacun choisit « Je reste » ou « Je pars » pendant que l'animateur choisit le thème et le mode, puis ceux qui restent arrivent directement dans la nouvelle salle, avec leur pseudo et leur avatar.
- **Battle royale** (mode au choix, avec le thème, à la création) : chaque joueur a de 1 à 5 vies (3 par défaut). À chaque question, les survivants sont apairés au hasard (un trio si leur nombre est impair, en évitant l'adversaire précédent). Une mauvaise réponse ou une absence de réponse coûte un cœur ; si plusieurs ont juste, le plus lent perd un cœur (égalité parfaite : personne). On joue jusqu'au dernier survivant (le thème repasse s'il est épuisé). Si tous les survivants tombent sur la même question, ils jouent une question subsidiaire : le plus rapide à répondre juste gagne, sinon ex æquo. Les éliminés et les retardataires (arrivés après la première question) répondent pour le plaisir, sans effet. L'animateur voit les duels (qui a répondu, puis qui perd un cœur et pourquoi, avec le temps de réponse de chacun au centième de seconde), la liste des survivants à la place du classement, et le podium (aussi sur l'écran de chaque joueur) ; chaque joueur voit son adversaire et le résultat de son duel.
- **Points** : de 1 000 (réponse immédiate) à 500 (au dernier moment) pour une bonne réponse, 0 sinon. Une seule réponse par question, non modifiable.
- **Sons** (écran de l'animateur) : tic-tac des 5 dernières secondes, révélation, arrivée d'un joueur, fanfare finale, synthétisés dans le navigateur (aucun fichier audio) ; musique d'attente facultative, désactivée par défaut. Les deux se coupent depuis l'en-tête.
- **Purge** : les parties sont supprimées après 24 heures, par le navigateur qui les a lancées, à sa partie suivante (n'importe qui peut supprimer une partie expirée).
- **Mode démo** : avec `?demo` dans l'adresse, l'outil fonctionne sans Firebase, entre les onglets d'un même navigateur (un onglet animateur, d'autres onglets joueurs). Les règles de sécurité n'y sont pas appliquées.

### Format des fichiers de questions

Une ligne par question, avec ces colonnes (la ligne de titres est reconnue où qu'elle soit dans les 10 premières lignes) :

| Question | Réponse A | Réponse B | Réponse C | Réponse D | Bonne réponse | Temps (s) | Explication | Catégorie | Image |
|---|---|---|---|---|---|---|---|---|---|
| 300 caractères au plus | 150 au plus | | | | A, B, C ou D | facultatif, 5 à 120 | facultative, 500 au plus | facultative, 40 au plus | facultative : adresse `https://…`, ou `themes/img/…` pour les images fournies avec l'outil |

La bonne réponse accepte aussi 1 à 4, ou le texte exact de la réponse. Les lignes en erreur sont listées à l'import (numéro de ligne et raison) et ignorées. En JSON : `[{ "question", "reponses": [4], "bonne": "A" ou 0, "temps", "explication", "categorie", "image" }]`.

L'image s'affiche sous la question, sur l'écran de l'animateur et sur celui des joueurs ; si elle ne se charge pas, la question s'affiche sans elle. Une image en ligne est chargée depuis son site par chaque écran : choisissez une image que vous avez le droit de partager, sur un site fiable. Les images des thèmes fournis sont dans `site/themes/img/`.

## Réseau d'entreprise

Le VPN de l'entreprise (proxy Zscaler) bloque GitHub Pages et Firebase : jouer hors VPN, ou depuis son téléphone via le QR code.

## Tuto vidéo

Un tuto vidéo de 1 min 15, avec sous-titres, est intégré à l'accueil (`site/video/`) : créer une partie, rejoindre, répondre, classement, mode battle royale, thèmes.

## Architecture

Site statique (HTML/CSS/JavaScript, sans build) publié sur GitHub Pages, polices système, ni CDN ni traceur. Style « pop » (bande dessinée : fond crème à pois, contours noirs épais, ombres décalées, autocollants A à D), en clair et en sombre (bouton dans l'en-tête, réglage du système par défaut). Seul service tiers : Firebase Realtime Database (connexion anonyme), branche `quizz` du projet Firebase `roti-vleroy`, **partagé avec le [ROTI](https://github.com/agileroy/roti) et la [Météo du sprint](https://github.com/agileroy/meteo-sprint)**, joués dans les mêmes rétros.

- `site/js/quizz-core.js` : logique pure (lecture des fichiers de questions, modèle Excel, tirage, points, classement), testée avec Node.js ;
- `site/js/quizz-store.js` : actions sur la base (thèmes, création et pilotage d'une partie, réponses, présence) ;
- `site/js/xlsx.js` : lecture et écriture de classeurs Excel sans bibliothèque ;
- `site/js/firebase-db.js` (seul module qui parle à Firebase), `site/js/memory-db.js` (même interface en mémoire, pour les tests et le mode démo), `site/js/firebase-config.js` ;
- `site/js/ui.js` : accueil, thèmes, vue animateur et vue joueur ; `site/js/sound.js` : sons et musique ; `site/js/confetti.js`, `site/js/theme.js` : confettis du podium, thème clair ou sombre ; `site/js/app.js` : point d'entrée ;
- `site/vendor/qrcode-generator-1.4.4.js` : QR code de la partie (licence MIT).

L'onglet de l'animateur pilote la partie : il ouvre les questions, révèle les réponses et compte les points. Les bonnes réponses restent dans `secret`, lisible par l'animateur seul, jusqu'à leur révélation.

Données de la branche `quizz` :

```
quizz/themes/{id}/meta                       { title, description, count, updatedAt }
quizz/themes/{id}/questions/{i}              { q, a: [4], c: 0-3, t, x? }
quizz/expiry/{code}                          { createdAt, hostUid }   réservation du code, purge à 24 h (lisible par son code seulement, la liste ne l'est pas)
quizz/games/{code}/meta                      { hostUid, createdAt, themeId, title, total, status, current, startedAt, duration, mode, lives? }
quizz/games/{code}/questions/{i}             { q, a: [4], t }          sans la bonne réponse
quizz/games/{code}/secret/{i}                { c, x? }                 animateur seul
quizz/games/{code}/reveals/{i}               { c, x?, counts: [4] }    écrit à la révélation
quizz/games/{code}/players/{uid}             { pseudo, avatar, joinedAt, connections }
quizz/games/{code}/pseudos/{clé}             uid                       pseudo unique dans la partie
quizz/games/{code}/answers/{i}/{uid}         { choice, at }            modifiable pendant le compte à rebours
quizz/games/{code}/scores/{uid}              { total, last, correct, answered, streak }   écrit par l'animateur
quizz/games/{code}/battle/lives/{uid}        vies restantes (battle royale), écrit par l'animateur
quizz/games/{code}/battle/duels/{i}          groupes de la question : [[uid, uid], [uid, uid, uid]]
quizz/games/{code}/battle/results/{i}/{uid}  { lost, reason, lives }
quizz/games/{code}/battle/out/{uid}          question d'élimination ; battle/sudden et battle/winners : { uid: true }
```

### Règles de sécurité : dans le dépôt `roti`

Les règles de la branche `quizz` sont dans `database.rules.json` **du dépôt [roti](https://github.com/agileroy/roti)**, seul à publier les règles du projet `roti-vleroy` (deux dépôts qui publieraient chacun leur fichier s'écraseraient). Pour les modifier : changer et tester `database.rules.json` dans `roti` (`tests/quizz-rules.test.mjs`), puis recopier le fichier dans `tests/database.rules.json` de ce dépôt, où les tests du store tournent sous ces règles.

## Développement

```sh
npm test                                          # logique, Excel, règles, parcours complets sous les règles
python3 -m http.server 8765 --directory site      # puis http://localhost:8765/?demo
```

Les tests de `tests/quizz-store.test.mjs` jouent des parties à plusieurs joueurs sur une base en mémoire soumise à `tests/database.rules.json`, évalué par un petit simulateur de règles (`tests/rules-sim.mjs`) : bonnes réponses cachées, une réponse par joueur, modifiable pendant le temps imparti, joueur malveillant, purge.

Chaque push sur `main` lance les tests puis publie `site/` sur GitHub Pages ; un test en échec bloque la publication.

## Méthode

Le projet suit le développement piloté par les spécifications avec [OpenSpec](https://github.com/Fission-AI/OpenSpec) : `openspec/specs/` décrit le comportement attendu, `openspec/changes/` les changements en cours. Commandes Claude Code : `/opsx:explore`, `/opsx:propose`, `/opsx:apply`, `/opsx:archive`.
