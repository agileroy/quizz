# Partie Specification

## Purpose
Déroulé d'une partie : création, salle d'attente, questions, révélation, classement et podium.

## Requirements

### Requirement: Création
L'animateur SHALL choisir un thème et un nombre de questions (10 par défaut, au plus le nombre de questions du thème). Les questions SHALL être tirées au hasard, à tour de rôle dans chaque catégorie du thème (une question de chaque catégorie, dans un ordre au hasard, avant d'en reprendre une dans la même), et leurs réponses mélangées. La catégorie de chaque question SHALL être affichée avec elle. La partie SHALL recevoir un code libre de 4 lettres (sans I, L ni O) ; son adresse et un QR code SHALL être affichés. Les parties de plus de 24 heures SHALL être supprimées automatiquement : n'importe quel navigateur SHALL pouvoir supprimer une partie expirée, et le lancement d'une partie SHALL supprimer les parties expirées que ce navigateur a lancées (il garde la liste de leurs codes). La liste des codes réservés MUST NOT être lisible : une réservation ne se lit que par son code.

### Requirement: Joueurs
Un joueur SHALL rejoindre avec un pseudo (24 caractères au plus, unique dans la partie sans tenir compte des majuscules ni des accents) et un avatar, sans compte ; pseudo et avatar SHALL être mémorisés dans le navigateur et modifiables en salle d'attente. Un joueur SHALL pouvoir rejoindre une partie commencée. L'animateur SHALL pouvoir retirer un joueur.

#### Scenario: Pseudo déjà pris
- **GIVEN** Léa connectée à la partie
- **WHEN** un autre joueur choisit le pseudo « lea »
- **THEN** il est invité à choisir un autre pseudo

### Requirement: Question
Quand l'animateur ouvre une question, chaque joueur SHALL voir la question, son image s'il y en a une (comme l'écran de l'animateur ; une image qui ne se charge pas est masquée), les 4 réponses (repérées par les lettres A à D) et un compte à rebours calé sur l'heure du serveur. Chaque joueur SHALL pouvoir changer de réponse tant que la question est ouverte (jusqu'à la révélation, déclenchée dès que tous les joueurs ont répondu ou à la fin du temps) ; seule sa dernière réponse compte, et les points SHALL être calculés à l'heure de cette dernière réponse. Recliquer la réponse déjà choisie MUST NOT changer son heure ; la base MUST refuser une réponse hors du temps imparti (plus 2 secondes de tolérance réseau), à une autre question que celle en cours, ou d'un spectateur sans pseudo. La bonne réponse MUST NOT être lisible par un joueur avant la révélation.

### Requirement: Révélation et points
La bonne réponse SHALL être révélée à la fin du compte à rebours, dès que tous les joueurs connectés ont répondu, ou quand l'animateur clique sur « Révéler maintenant ». L'animateur SHALL voir la répartition des réponses et l'explication ; chaque joueur SHALL voir son verdict, ses points, la bonne réponse, l'explication et son rang. Une bonne réponse SHALL rapporter de 1000 points (immédiate) à 500 (au dernier moment), une mauvaise ou une absence de réponse 0. Seul l'animateur MUST pouvoir écrire les scores.

#### Scenario: Réponse à mi-temps
- **GIVEN** une question de 20 secondes
- **WHEN** un joueur donne la bonne réponse au bout de 10 secondes
- **THEN** il marque 750 points

### Requirement: Classement et podium
Après chaque révélation, l'animateur SHALL afficher le classement (10 premiers) : scores avant la question, puis montée des scores et glissement vers le nouvel ordre, avec les points gagnés et, à partir de la deuxième question, les places gagnées ou perdues. Après la dernière question, le podium (3 premiers) puis le reste du classement SHALL s'afficher, avec confettis. Chaque joueur SHALL voir aussi le podium sur son écran, sa propre place mise en avant s'il y figure, puis la suite du classement et son rang.

### Requirement: Mode enfants
À la création (et pour une revanche), l'animateur SHALL pouvoir choisir le mode « Enfants ». Dans ce mode, seule la bonne réponse compte : chaque bonne réponse SHALL rapporter 100 points, quelle que soit la rapidité, et une mauvaise réponse ou une absence de réponse 0 point. Le temps de chaque question SHALL être doublé (120 s au plus), pour ne pas presser les enfants. La salle d'attente SHALL l'indiquer à l'animateur et aux joueurs. Le reste se déroule comme en mode classique (nombre de questions choisi, classement, podium).

#### Scenario: Points sans chronomètre
- **GIVEN** une partie en mode enfants, une question de 20 s
- **WHEN** Léa répond juste au bout d'1 s et Tom répond juste au bout de 30 s
- **THEN** la question dure 40 s, Léa et Tom gagnent chacun 100 points et sont ex æquo

### Requirement: Pouvoirs
L'option « Pouvoirs » se coche à la création d'une partie et à la revanche (choix retenu par le navigateur). Elle s'ajoute au mode classique ou enfants, jamais au battle royale.
- Un joueur gagne un pouvoir tiré au hasard toutes les 3 bonnes réponses d'affilée ; à la révélation de la question du milieu (parties de 4 questions ou plus, 2 joueurs ou plus), le tiers du bas du classement en reçoit un. Un joueur en garde 2 au plus.
- **Double** : si la réponse est juste, les points de la question comptent double. **50/50** : deux mauvaises réponses sont retirées de l'écran du joueur seul, tant qu'il n'a pas répondu.
- Un seul pouvoir par question, utilisable seulement pendant que la question est ouverte et s'il est en réserve (contrôlé par la base). Un pouvoir utilisé est perdu même si la réponse est fausse.
- L'animateur voit qui a utilisé quel pouvoir ; le joueur voit le pouvoir gagné sur son écran de résultat.

#### Scenario: Double gagnant
- **GIVEN** une partie avec pouvoirs où Léa a un Double
- **WHEN** Léa l'utilise puis répond juste
- **THEN** ses points de la question sont doublés et le Double sort de sa réserve

### Requirement: Rejouer avec les mêmes joueurs
Sur le podium, l'animateur SHALL pouvoir proposer une nouvelle partie aux mêmes joueurs, sans recréer de salle à la main. Chaque joueur SHALL alors choisir s'il reste ou s'il part ; pendant ce temps, l'animateur SHALL choisir le thème, le mode de jeu et le nombre de questions (ou de vies), et voir en direct qui reste, qui part et qui n'a pas répondu. Il SHALL pouvoir annuler sa proposition. Quand il lance la nouvelle partie, les joueurs qui restent SHALL la rejoindre automatiquement avec le même pseudo et le même avatar ; un joueur qui répond après le lancement et choisit de rester SHALL la rejoindre aussi. Seul l'animateur MUST pouvoir proposer la revanche et donner le code de la nouvelle partie ; chaque joueur MUST ne pouvoir donner que sa propre réponse.

#### Scenario: Revanche
- **GIVEN** une partie terminée avec Léa, Tom et Mamie
- **WHEN** l'animateur clique sur « Rejouer avec les mêmes joueurs », Léa choisit « Je reste », Tom « Je pars », puis l'animateur choisit un autre thème en battle royale et lance la partie
- **THEN** Léa arrive dans la salle de la nouvelle partie ; Tom retourne à l'accueil ; Mamie, qui répond « Je reste » ensuite, rejoint aussi la nouvelle salle

### Requirement: Battle royale
L'animateur SHALL pouvoir choisir, avec le thème, le mode « Classique » ou « Battle royale » ; en battle royale, il SHALL régler le nombre de vies (1 à 5, 3 par défaut) au lieu du nombre de questions. Les joueurs présents à la première question SHALL recevoir ces vies ; les autres SHALL être spectateurs. À chaque question, les survivants SHALL être apairés au hasard, en trio si leur nombre est impair, en évitant si possible l'adversaire de la question précédente. Dans chaque groupe, une mauvaise réponse ou une absence de réponse SHALL coûter un cœur, et, s'il y a au moins deux bonnes réponses, la plus lente SHALL coûter un cœur (personne en cas d'égalité parfaite). Un joueur à 0 cœur SHALL être éliminé ; il SHALL pouvoir continuer à répondre sans effet sur la partie. La partie SHALL continuer jusqu'au dernier survivant. Si tous les survivants tombent à 0 sur la même question, ils SHALL jouer une question subsidiaire : le plus rapide à répondre juste gagne, et si personne n'a juste, ils sont ex æquo. L'animateur SHALL voir les duels pendant la question (qui a répondu) et à la révélation (qui perd un cœur et pourquoi, avec le temps de réponse de chaque joueur, au centième de seconde), puis les survivants à la place du classement, puis le podium, que chaque joueur voit aussi sur son écran ; chaque joueur SHALL voir son adversaire et le résultat de son duel.

#### Scenario: Les deux ont juste
- **GIVEN** Léa et Tom en duel, à 3 cœurs
- **WHEN** les deux donnent la bonne réponse, Tom après Léa
- **THEN** Tom passe à 2 cœurs et Léa garde ses 3 cœurs

#### Scenario: Temps de réponse affichés
- **GIVEN** Léa et Tom en duel, Léa répond 3,2 s après le début de la question et Tom 5,75 s après
- **WHEN** l'animateur révèle la réponse
- **THEN** l'écran de l'animateur affiche « 3,20 s » sous Léa et « 5,75 s » sous Tom ; rien pour un joueur sans réponse

#### Scenario: Derniers à égalité
- **GIVEN** Léa et Tom seuls survivants, à 1 cœur
- **WHEN** les deux se trompent
- **THEN** personne n'est éliminé et une question subsidiaire les départage

### Requirement: Sons
L'écran de l'animateur SHALL jouer un tic-tac pendant les 5 dernières secondes, un son à la fin du temps, à la révélation, à l'arrivée d'un joueur et une fanfare au podium, coupables depuis l'en-tête. Une musique d'attente SHALL pouvoir être activée (désactivée par défaut). Les réglages SHALL être mémorisés dans le navigateur. Les sons SHALL être synthétisés, sans fichier audio.
