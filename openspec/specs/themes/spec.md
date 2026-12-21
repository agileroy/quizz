# Themes Specification

## Purpose
Bibliothèque de thèmes partagée entre animateurs : import depuis un fichier, modèle Excel, export, suppression.

## Requirements

### Requirement: Format des questions
Une question SHALL comporter un texte (300 caractères au plus), exactement 4 réponses différentes (150 caractères au plus chacune), une seule bonne réponse, un temps de réponse entre 5 et 120 secondes (20 par défaut) une explication facultative (500 caractères au plus) une catégorie facultative (40 caractères au plus) et une image facultative : une adresse `https://` ou un fichier fourni avec l'outil (`themes/img/…`), 500 caractères au plus. La base MUST refuser toute autre adresse d'image. Un thème SHALL compter de 1 à 500 questions.

#### Scenario: Deux réponses identiques
- **GIVEN** un fichier dont la ligne 4 a deux réponses identiques
- **WHEN** l'animateur l'importe
- **THEN** l'import signale « Ligne 4 : deux réponses sont identiques. » et ignore cette ligne

### Requirement: Import d'un thème
La page « Thèmes » SHALL accepter un fichier Excel (.xlsx), CSV ou JSON. La ligne des titres de colonnes (Question, Réponse A à D, Bonne réponse, Temps (s), Explication, Catégorie, Image) SHALL être reconnue sans tenir compte des majuscules ni des accents. La bonne réponse SHALL accepter A à D, 1 à 4 ou le texte exact de la réponse. Avant d'enregistrer, l'animateur SHALL voir le nombre de questions prêtes et la liste des lignes ignorées avec leur raison, et choisir le titre (proposé à partir du nom du fichier) et une description facultative. Un import qui porte le titre d'un thème existant (sans tenir compte des majuscules, des accents ni des espaces) SHALL le remplacer, après confirmation, s'il vient de l'auteur du thème (même connexion) ou de l'administrateur ; sinon il MUST être refusé avec l'invitation à choisir un autre titre. La page SHALL rappeler que les thèmes sont publics et doivent être cohérents et partageables avec le grand public.

#### Scenario: Remplacement
- **GIVEN** un thème « Culture générale 2026 »
- **WHEN** l'animateur importe un fichier sous le titre « culture generale 2026 » et confirme
- **THEN** les questions du thème sont remplacées par celles du fichier

### Requirement: Modèle et export
La page « Thèmes » SHALL proposer un modèle Excel vide (onglet « Questions » avec les titres de colonnes et une liste déroulante A à D pour la bonne réponse, onglet « Mode d'emploi »). Chaque thème SHALL s'exporter dans ce même format, réimportable à l'identique.

### Requirement: Suppression
Seul l'administrateur (compte Google à l'adresse vérifiée vinchou59@gmail.com) SHALL pouvoir supprimer un thème, après confirmation, et la base MUST refuser la suppression à tout autre compte ; les autres animateurs SHALL voir l'invitation à contacter l'administrateur. L'accueil SHALL proposer, dans un encart séparé, d'importer un thème et de télécharger le modèle ; les parties déjà créées à partir de ce thème MUST NOT être touchées.
