# Site Publication Specification

## Purpose
Publication sur GitHub Pages, interface (langue, appareils, thème), connexion au service temps réel et règles de sécurité.

## Requirements

### Requirement: Publication automatique
Le site SHALL être publié sur GitHub Pages, à l'adresse https://agileroy.github.io/quizz/, à chaque push sur `main`, après les tests automatiques ; la publication MUST NOT avoir lieu si un test échoue.

### Requirement: Interface et appareils
L'interface SHALL être en français, utilisable sur ordinateur et sur téléphone (360 px et plus) sans défilement horizontal. Toutes les pages SHALL partager le même style « pop » (fond à pois, contours épais, ombres décalées), en thème clair (fond crème, contours noirs) et en thème sombre (fond brun nuit, contours crème) ; le thème suit le réglage du système par défaut et un bouton, mémorisé dans le navigateur, permet d'en changer. Le site MUST NOT afficher de publicité ni charger de traceur.

### Requirement: Connexion au service temps réel
Le site SHALL n'utiliser que HTTPS vers Firebase. Si la connexion est perdue, un message « Connexion perdue, reconnexion… » SHALL s'afficher et disparaître à son retour, sans recharger la page. Le compte à rebours de l'animateur SHALL continuer si son onglet passe en arrière-plan.

### Requirement: Règles de sécurité partagées
Les règles de la branche `quizz` SHALL être éditées, testées et publiées par le dépôt `roti` (projet Firebase `roti-vleroy`) ; ce dépôt SHALL en garder une copie identique dans `tests/database.rules.json`, sous laquelle tournent ses tests. La branche `quizz` MUST NOT faire référence aux branches des autres outils.
