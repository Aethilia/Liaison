# Liaison — Main courante du tronc principal

Application de bureau (Windows) qui remplace la saisie dans le classeur Excel
« main courante » et facilite la **liaison entre les services** matin (5H-13H),
après-midi (13H-20H) et nuit (20H-4H).

Elle reprend exactement la structure de l'onglet « Modèle » du classeur
(agents absents, entrées, sorties, état des boxs, N.B.) et sait **exporter vers
un classeur Excel au même format** (un onglet `JJ-MM` par jour, mise en forme
du modèle, listes déroulantes, remplissage coloré du vert au rouge, une page A4
par service). Les sections s'allongent selon le contenu (absents, sorties
ponctuelles, déchets non conformes, tâches, observations). Un onglet masqué
garde toutes les données pour que le réimport soit fidèle ; les classeurs
remplis à la main à l'ancien format restent importables. Un onglet **Synthèse**
reprend les chiffres clés de la période avec de **vrais graphiques Excel**
(modifiables) : tonnage par matière et entrées par service (camemberts),
tonnage par jour et nombre de sorties par matière (histogrammes), absences par
motif, et le tableau des déchets non conformes.

## Parcours

1. **Qui prend le poste ?** — choix du responsable parmi la liste (partagée entre
   tous les postes, modifiable dans les paramètres ou avec « Ajouter »). Un
   **superviseur** saisit son code PIN.
2. **Quel site ?** — toujours demandé, pour tout le monde : on peut changer de
   site d'un jour à l'autre. Le dernier site choisi est mis en avant ; la carte
   **+ Ajouter un site** ajoute le dossier d'un autre site. Un responsable qui
   choisit un site où il n'est pas encore inscrit y est ajouté automatiquement.
3. **Quel service ?** — les trois services du jour en cartes : état (clôturé, en
   cours…), responsable, nombre d'observations et d'alertes. « Voir le détail »
   ouvre la fiche du service sans entrer en saisie.
4. **Main courante** — la saisie du service choisi. Le responsable choisi à
   l'étape 1 est inscrit automatiquement s'il n'y en a pas encore. Le bouton en
   haut à droite (nom + service) ramène au choix du service ou du responsable.

## Jour non travaillé, saisie par erreur

Ouvrir un service sans rien saisir ne l'enregistre pas : la case reste vide
dans le récap. Le bouton **Vider** (en haut de la saisie) efface toute la saisie
d'un service, comme si rien n'avait été fait (un service clôturé doit d'abord
être rouvert).

## Intro fun 🔥

Réglage discret, hors des Paramètres : cliquer sur le **numéro de version** en
bas à droite de l'écran d'accueil (fenêtre *Diagnostic*), puis choisir **un**
responsable. Juste après le clic
sur son nom, une intro plein écran d'environ 3,5 secondes se joue, façon
générique de cinéma : anneau doré, ruban gravé, pellicules, et **sa photo qui
rugit** au centre (la mâchoire s'ouvre), puis textes WordArt et accord de cuivres.

- **Photo** : *Choisir sa photo…*, puis cliquer sur sa bouche dans l'aperçu.
- **Son** : *Choisir un son…* (MP3, WAV, OGG… 10 Mo max) pour un vrai
  rugissement, joué quand la mâchoire s'ouvre ; sinon rugissement synthétisé.
- **Textes** libres : ruban, titre, sous-titre, bulle. *Tester* la montre.
- Un clic ou Échap la passe. À l'enregistrement, le réglage, la photo et le son
  sont recopiés dans **tous les sites** connus du poste (CTVO, CPTP…) : l'intro
  se joue quel que soit le site ou le poste où il choisit son nom.

## Observations

Les observations sont en tête de la saisie, avec une ligne de saisie rapide
(heure préremplie, texte, Entrée). Chaque observation garde le nom de son auteur
et peut être marquée **importante** (drapeau) : elle ressort alors en rouge dans
la relève, la fiche et le journal, et est précédée de « ⚠ » dans l'export Excel.

- Bouton **+ Observation** (ou **Ctrl+O**) accessible depuis tous les écrans.
- Onglet **Observations** : journal de toutes les observations et consignes,
  sur la journée, 7 jours ou le mois, avec recherche, filtre par service et
  filtre « importantes ».

## Plusieurs sites, superviseur

- **Site** = un dossier de données, avec son nom (Paramètres → *Nom du site*).
  Deux sites indépendants n'ont qu'à utiliser deux dossiers différents : aucune
  donnée partagée. Chaque poste peut connaître plusieurs sites (carte
  *+ Ajouter un site* ou Paramètres) : on choisit le site après son nom.
- **Superviseur** : ajouté dans les paramètres de chaque site avec un code PIN
  (4 à 8 chiffres ; seule une empreinte du code est enregistrée). Il accède à
  tous les sites du poste et dispose d'un **tableau de bord** : services du jour,
  tâches en attente, services saisis non clôturés, observations importantes,
  boxs en alerte et déchets non conformes des 7 derniers jours, pour chaque site.
  Le code PIN est une protection légère : la vraie confidentialité dépend des
  droits Windows sur le dossier partagé.

## Planning

Onglet **Planning**, un par site (dossier `planning/`), partagé entre les postes.

- **Agents** : ajoutés par équipe (Matin 5H-13H, Après-midi 13H-20H, Nuit
  20H-4H, Responsables, Autres), ordre réglable. Ce sont **les seuls agents
  proposés** dans « Agents absents » de la main courante.
- **Semaine** (lundi → dimanche) : un clic sur une case ouvre la palette des
  codes (R repos, CP, MAL, ABS, naissance, FOR, RET retard, VM, INT, T
  travaille le week-end, H horaire/note libre). Case vide = travaille normalement. Chaque
  équipe affiche le nombre de présents par jour ; notes de la semaine à droite.
- **Nuit** : une case = une vacation, du soir 20H au lendemain 4H (rattachée
  au jour où elle commence, comme le service de nuit de la main courante).
- **Heures supp** : petite case « + … h supp » dans la palette (1, 2,5 ou
  3h30), seule (code HS) ou avec un autre code. Badge « +1h » dans la case,
  total du mois par agent dans la synthèse (colonne *H. supp*).
- **Heures supp, trois types** : 🔵 bleues (normales), 🔴 rouges (dimanche /
  férié), 🟢 vertes (nuit). Synthèse : une colonne « H. supp » (total + mini
  barre des trois couleurs ; détail par type et régulières / ponctuelles au
  survol). Dans la grille, les heures automatiques sont un simple point de
  couleur (détail au survol).
  - *Régulières* (CTVO, calculées à l'affichage, rien n'est enregistré) :
    matin et nuit +1h verte par jour travaillé du lundi au vendredi ;
    après-midi +7h bleues le samedi (case vide) ; dimanche travaillé (case
    remplie) 6h rouges ; jour férié travaillé
    (jour normalement travaillé ou case remplie) : 7h rouges pour tout le
    monde, sans heure verte. Une case saisie (R, CP…) prime. CTVO
    seulement (le CPTP garde un total simple).
  - *Ponctuelles* : « + … h supp » dans la palette, type au choix (rouge
    proposé un dimanche ou un férié, bleu sinon).
  - *HS auto modifiables* : ligne « HS auto » dans la palette d'une case
    (calcul rappelé à côté) ; on change le nombre ou « Retirer » (0), « Auto »
    revient au calcul. Point cerclé dans la case (barré si retirées) ; la
    synthèse et la simulation en tiennent compte. Dans la **simulation**,
    le détail d'un jour (clic sur le jour) permet la même chose par agent
    (champ HS, « 0 », « auto ») ; « Appliquer au planning » reporte ces
    corrections sur les cases.
  - Jours fériés calculés automatiquement (colonne rouge « Férié »).
- **Couleurs et repères** : chaque semaine a ses **repères** (textes colorés,
  à droite de la grille, ex. « Congé de naissance du 14/10 au 14/11 » en
  violet) ; la palette d'une case permet de lui donner la couleur d'un repère,
  comme dans le classeur Excel.
- **Codes** (onglet du planning) : les abréviations du site (PAT, AT, ASA,
  APM…, ajoutées à la main ou trouvées à l'import, gardées telles quelles) se
  détaillent : libellé, couleur, et si elles comptent comme absence. Les codes
  de base (R, CP, MAL…) peuvent aussi être précisés, puis rétablis.
- **Importer un planning Excel** (onglet *Agents*, sauf au CPTP) : reprend un
  classeur au format du CTVO (blocs 5H-13H / 13H-20H / 20H-4H par semaine,
  responsables MATIN / AM / NUIT). Agents de la semaine en cours et des
  suivantes (avec leur équipe), toutes les cases avec leurs couleurs, les
  heures supp « (+1) », les notes et les repères colorés. On choisit la date
  **à partir de laquelle** importer (rien ne change avant) : les cases
  identiques ne bougent pas, les cases vides de Liaison sont remplies, et le
  reste est proposé au choix avant d'importer — noms inconnus (rapprochés d'un
  agent existant : LAMRANI → LAMRINI), cases non comprises (code, note ou
  ignorer), différences avec Liaison (garder Liaison par défaut, ou prendre
  l'Excel), équipe différente, agents absents du fichier (laisser ou parti).
  Les HS corrigées à la main et le service du jour sont conservés.
- **Responsables** : chacun a un service de rattachement (matin, après-midi
  ou nuit), choisi dans l'onglet *Agents* et repris à l'import (colonnes
  MATIN / AM / NUIT). Il compte alors dans « Agents absents » de ce service
  et suit ses règles d'heures supp. Changement ponctuel : « Service ce jour »
  dans la palette de sa case (petite étiquette dans la case).
- **Rôles** : sous le nom de chaque agent (onglet *Agents*), un clic ouvre
  le choix des rôles : Pelliste (violet), Chauffeur (orange), Agent de quai
  (turquoise). Un agent peut en avoir plusieurs (★ = son rôle habituel) ; sa
  couleur devient alors un dégradé de ses rôles. Pastille de couleur à côté
  du nom dans la semaine, la synthèse et la simulation ; dans la simulation,
  chaque jour montre la couleur du rôle tenu ce jour-là, et seuls les rôles
  de l'agent sont proposés quand on le pose. Les couleurs se changent via le
  petit bouton « Couleurs » en bas à droite du planning (pour tout le site,
  « défaut » pour revenir à la couleur d'origine).
- **Simulation** (onglet du planning) : brouillon d'un mois pour organiser les
  jours en surveillant la limite de **35h d'HS par mois** (toutes HS
  confondues ; report possible pour les responsables). Agents à gauche avec
  leur compteur et une jauge (vert, orange, rouge au-delà de 35h ; violet =
  à reporter pour un responsable), calendrier du mois à droite avec le nombre
  de présents par rôle et par équipe. Un clic sur un agent le « colle » à la
  souris : chaque clic sur un jour l'ajoute (avec le rôle choisi), change son
  rôle ou le retire ; Échap ou clic droit le lâche. Sélecteur **Matin /
  Après-midi / Nuit / Total** : on travaille un service à la fois (ses agents
  et ses responsables), ou tout le monde. Sans
  agent en main, un clic sur un jour ouvre son **détail** : présents par
  service et par rôle, HS du jour de chacun, absence au planning réel, et
  retrait d'un agent. Les jours n'affichent que le nombre d'agents par rôle
  (et par équipe en vue Total) ; **au survol**, un encadré montre qui est
  là, rangé par rôle. HS d'un jour posé : matin
  et nuit +1h verte en semaine, samedi +7h bleues, dimanche 6h rouges, férié
  7h rouges (+ les HS ponctuelles du planning, au choix). Plusieurs scénarios
  par mois, enregistrés et partagés ; « Partir du planning réel » ;
  « Appliquer au planning » pose « T » (jour travaillé en plus) ou « R »
  (jour non travaillé) sur les cases vides seulement.
- **Dimanche ponctuel** : onglet *Agents*, « Dimanches ouverts du … au … »
  (fin facultative) ; matin 6h-12h et nuit 20h30-2h30, 6h rouges. Tout agent
  peut avoir un **service ce jour** (palette de la case) : un agent de
  l'après-midi posé le dimanche matin ou la nuit compte dans ce service. Dans
  la semaine, la colonne du dimanche ouvert compte qui tient chaque service.
  Dans la simulation, le pinceau a un choix « Service : Auto / Matin / APM /
  Nuit » (Auto = service affiché, sinon le matin pour l'après-midi le
  dimanche) ; le détail d'un jour permet de le changer par agent, et
  « Appliquer au planning » reporte « T » avec le service.
- **Arrivée / départ** (icône horloge d'un agent, onglet *Agents*) : en dehors
  de ces dates l'agent n'apparaît pas (cases hachurées), ne compte pas dans
  l'effectif de l'équipe ni dans la synthèse. Après son départ il n'est plus
  proposé dans « Agents absents » et passe dans *Anciens agents* (repliés en
  bas de l'onglet). L'import Excel les pré-remplit d'après les semaines où
  chaque nom apparaît (et la veille du premier « FDC », fin de contrat).
- **Retirer un agent** (croix) demande son dernier jour : il reste affiché
  jusqu'à cette date puis passe dans *Anciens agents*. « Supprimer
  complètement » l'efface de toutes les semaines.
- **Fusionner** (petite icône au survol d'un agent, onglet *Agents*) : réunit
  deux agents qui sont la même personne écrite autrement ; les cases de
  l'agent gardé priment.
- **Vider le planning** (petit lien en bas de l'onglet *Agents*, confirmation
  en tapant VIDER) : supprime agents et semaines pour réimporter un classeur
  propre ; les codes de l'onglet *Codes* sont gardés.
- **Retard** (RET) : la palette demande la durée (« 30 » devient « 30 min »).
  L'agent reste compté présent, mais apparaît dans « Agents absents » avec la
  durée (ex. *Retard · 30 min*).
- **Agents absents** de la main courante : remplis automatiquement d'après le
  planning (équipe du service, codes d'absence et retards), non modifiables à la main ;
  enregistrés dans le service dès qu'il y a une saisie (un jour sans saisie
  reste vide dans le récap).
- **Synthèse** du mois par agent : jours travaillés, nombre de chaque code,
  barre de répartition ; un clic sur un agent ouvre son mois en calendrier.

## Inventaire

Onglet **Inventaire**, indépendant de la main courante, **un par site** (rangé
dans le sous-dossier `inventaire` du dossier du site).

- **Catégories** entièrement personnalisables (ajouter, renommer, supprimer ;
  les articles d'une catégorie supprimée passent « Sans catégorie »).
- **Articles** créés par les utilisateurs : nom, catégorie, unité, seuil
  d'alerte, note. Cliquer sur le nom pour modifier ou supprimer.
- **Suivi en continu** : *+ Entrée*, *− Sortie*, *= Comptage* (le stock devient
  la quantité comptée). Chaque mouvement garde sa date, son auteur et un
  commentaire ; l'horloge ouvre l'historique (un mouvement saisi par erreur
  peut y être annulé).
- **Seuil d'alerte** par article : sous le seuil, la ligne passe en rouge, un
  petit badge apparaît sur l'onglet et le tableau de bord du superviseur le
  signale.
- Recherche et filtres par catégorie / stock bas.

## Versions différentes sur les postes

Chaque service enregistré note la version de l'application. Un poste plus
ancien **ne peut pas écraser** un service enregistré par une version plus
récente (il l'affiche en lecture seule) et conserve les informations qu'il ne
connaît pas. Chaque poste inscrit sa version dans `postes/` : si un autre poste
est plus à jour, un bandeau invite à installer la nouvelle version.

## Agents absents

Quatre lignes comme sur la feuille, et **« Ajouter un agent »** pour en mettre
davantage (à partir du 5e, ils sont reportés dans les N.B. de l'export Excel).
Les noms déjà saisis sont **mémorisés** et proposés au fil de la frappe (liste
commune, modifiable dans les paramètres). « Reprendre les absents du service
précédent » recopie les absences en cours (CP, maladie…).

## Tâches pour la relève

Les anciennes « consignes » sont devenues des **tâches à cocher**. Une tâche non
faite reste affichée aux services suivants (et dans le panneau de relève)
jusqu'à ce qu'un responsable la valide ; on voit qui l'a créée, qui l'a faite et
quand. Les autres postes reçoivent une alerte discrète à chaque ajout ou
validation, et le nombre de tâches en attente s'affiche à côté de « Saisie ».

## État des boxs

Les lignes de bennes et de plateaux se règlent pour le site : **+ Benne** /
**+ Plateau** sous chaque liste, et la petite croix (au survol) pour retirer une
ligne. Le changement vaut pour tous les services suivants ; les services déjà
saisis gardent leurs chiffres (y compris dans l'export Excel).

Au **CPTP**, un seul bloc **Stockage** (lignes en %, « + Ligne » pour en
ajouter) remplace bennes et plateaux (réglage `boxUnique` dans `site.json`).

## CPTP : deux services

Le CPTP tourne en **Matin 6H-13H** et **Soir 18H-3H** (pas d'après-midi) : choix
du service, onglets, planning (équipes Matin / Soir), récap, fiche, impression,
tableau de bord et export Excel n'affichent que ces deux services. À partir de
13H l'application propose le soir ; entre minuit et 6H, le soir de la veille.
Activé d'office pour un site nommé CPTP (réglage `deuxServices` dans
`site.json`).

## Tonnage des entrées (CPTP)

Sur le site **CPTP**, la carte *Entrées — passages de véhicules* a une case
**Tonnage (T)** en plus (« 12,540 » ou « 12T540 »). Elle figure dans la fiche,
l'impression, l'export Excel et le récap du mois. Réglage par site dans
⚙ Paramètres (*Case « Tonnage » dans les entrées*) : activé d'office pour un
site nommé CPTP, désactivé ailleurs.

## Stockage et commandes

- **Stockage** (dans la saisie) : une ligne par lot de bennes stockées sur site,
  avec le type (ex. « Benne Fer »), le nombre et l'état **Vide / Pleine / En
  cours**. Ajout et suppression libres ; *Reprendre le service précédent* recopie
  les lignes du service d'avant. Un total par état s'affiche sous la liste.
- **Commandes** : remplies par le **matin** (quoi, quantité, fournisseur, date
  prévue, case *Reçue*). L'après-midi et la nuit les voient en haut de leur
  saisie, en information.

Les deux figurent dans la fiche, l'impression, la recherche et l'export Excel.

## Sorties

- **Plusieurs bennes** : taper `5,54+4,74` dans la case tonnage, ou indiquer le
  nombre de sorties (2 ou plus) pour faire apparaître une case par pesée. Le
  total se calcule seul ; dans Excel la cellule contient la formule `=5.54+4.74`.
- **Matières du site** : « + Matière » ajoute une matière proposée à tous les
  services du site ; la petite croix (au survol) la retire. Les services déjà
  saisis gardent leurs chiffres.
- **Services externes** (Bois, Matelas en bennes, DEEE en caisses par défaut) : on
  compte les enlèvements dans la saisie, le poids arrive plus tard. « + Service
  externe » (sous les sorties) en ajoute un pour le site, avec son unité (bennes,
  caisses, palettes…) ; chacun a son cadre dans l'onglet Externes, où l'on saisit
  les poids. La croix de la ligne le retire (les chiffres saisis restent).
- **À part** (TV par défaut) : comptés à la pièce, sans tonnage, hors total des
  sorties. Liste propre au site (« + Élément à part », croix pour retirer) ; repris
  sur la fiche, le récap, l'impression et l'Excel.
- **Sorties ponctuelles** (ex. sapins en hiver) : « + Sortie ponctuelle »,
  supprimables, comptées dans les totaux et le récap.
- **Couleurs** : la pastille devant chaque matière choisit sa couleur (nom seul
  ou ligne entière) ; les sorties externes sont en vert par défaut. Les couleurs
  sont communes au site (`site.json`) et reprises dans l'export Excel.

## Important

Dans la saisie, une pastille **Important** dans la barre du haut : n'importe
quel responsable y laisse un message. Tant qu'il n'est pas validé, la pastille
passe au rouge (« 2 importants ») pour tous les services et un fin liseré
rouge borde la saisie ; un clic ouvre la liste, « Valider » le fait
disparaître pour tout le monde (qui et quand sont gardés, « Validés
récemment »). Fichiers dans `<données>/importants/`.

À côté, deux pastilles :
- **Tâches** : comme Important (ajouter, valider), mais propres au service
  affiché (le matin ne voit que les siennes, etc.).
- **Commandes de bennes** : historique (nombre de bennes, matière du site ou « Autre… » à préciser, date de la commande) avec
  leur état : à faire, faite, non réalisée (la pastille compte celles à faire).
  Une fois saisies, elles sont vues par tous les services (le service qui l'a
  saisie est indiqué). Elles remplacent l'ancienne carte « Commandes » du matin.
  Fichiers dans `<données>/notes-service/`.

## Synthèse (valorisation)

Onglet **Synthèse** du menu du haut, par mois ou par année :
- **Tonnages par filière** repris automatiquement des sorties de la saisie
  (pesées détaillées : « 4,2+3,96 » reste visible jour par jour) et des poids
  saisis dans l'onglet Externes (à la date de l'enlèvement ; les poids encore
  en attente sont signalés).
- **Correspondances** : chaque matière de Liaison est reliée à une filière
  (plusieurs matières peuvent aller dans la même), filières renommables, avec
  un type : matière, énergétique, réemploi, enfouissement ou non valorisé.
- **Prix** €/T par filière, valables à partir d'un mois (les mois précédents
  gardent l'ancien prix ; un prix négatif est une recette), et prix de
  référence « avant CPTP » (par défaut celui de la 1re filière enfouissement).
- Saisis à la main chaque mois : **entrée PAP** et **prestataires extérieurs**
  (lignes rouges : quantité × prix).
- Calculs : coût par filière, coût réel, tonnage valorisé (matière +
  énergétique + réemploi) et % de l'entrée PAP, coût avant CPTP, gain.
- **Export Excel** : une feuille par mois (une ligne par pesée sous chaque
  filière, jours en colonnes, puis le bilan) et une feuille SYNTHESE pour
  l'année. Fichiers dans `<données>/synthese/`.

## Services externes

Onglet **Externes** : les sorties gérées par un service externe (Bois,
Matelas…) n'ont qu'un nombre de bennes dans la main courante ; leur poids
arrive plus tard.
- **Enlèvements du mois** : repris de la main courante, « en attente » tant
  qu'aucun poids n'est saisi (« Saisir le poids »). Le nombre en attente
  (mois en cours et précédent) s'affiche sur l'onglet.
- **Pesées** : date de l'enlèvement (modifiable), matière, bennes, poids
  (`5,54+4,74` accepté), n° de bon, commentaire ; « + Pesée » pour une pesée
  libre. Fichiers dans `<données>/externes/`.
- Le **récap du mois** affiche ces poids pour les matières externes.

## Déchets non conformes et photos

Sous l'état des boxs : type, quantité (pièces, kg ou T), provenance,
commentaire et photos. Les types déjà saisis sont proposés avec leur unité.
Les **photos** s'ajoutent aux observations et aux déchets non conformes (bouton
appareil photo, glisser-déposer ou Ctrl+V) ; elles sont réduites et rangées dans
`photos/` du dossier commun, et reprises en miniature dans l'onglet « Photos »
de l'export Excel. Dans les listes de suggestions (agents, déchets), la croix
retire une entrée mémorisée par erreur.

## Synthèse Excel

Premier onglet de l'export : bandeau du site et de la période, **chiffres
clés** avec leur précision (moyenne par jour, part externe, % clôturés…), un
encadré **En bref** (jour le plus chargé, matière principale…), puis six blocs
numérotés tableau + graphique (anneaux, histogrammes) avec lignes zébrées,
totaux et barres dans les cellules. Les **poids des services externes**
(onglet Externes) sont repris : tonnage total, tonnage par matière (« Bois
(externe) »), tonnage par jour empilé main courante / externes.

## Récap du mois : graphiques et recherche

Le récap affiche le **tonnage sorti par jour** (survoler une barre pour le
détail) et la répartition des **entrées par service**.

La **recherche** par mots-clés (sans tenir compte des accents) porte dans les observations,
tâches, absents, déchets non conformes, sorties ponctuelles et responsables,
sur le mois affiché ou une période au choix. Un clic ouvre la fiche du service.

## Fiche détaillée d'un service

L'icône « œil » (onglets de service, cartes de l'étape 2, panneau de relève,
journal) et les pastilles du récap mensuel ouvrent la **fiche du service** :
observations, consignes, responsable, absents, activité, sorties par matière et
état des boxs, avec navigation vers le service précédent / suivant.

## Ce que l'application apporte en plus du classeur

- **Passation de la relève** : à l'ouverture d'un service, le panneau de droite
  affiche ce que le service précédent a transmis : responsable, consignes,
  boxs à 80 % ou plus, observations, activité, absents. Un bouton permet de
  reprendre l'état des boxs pour ne mettre à jour que ce qui a changé.
- **Consignes pour la relève** : un champ dédié, affiché en priorité au service
  suivant (et recopié dans les lignes N.B. à l'export Excel).
- **Clôture du service** : le chef de service clôture son service (avec rappel
  des oublis éventuels : responsable, boxs, observations). On voit d'un coup
  d'œil, sur les onglets, quels services sont clôturés, non clôturés ou en cours.
- **Ouverture sur le service en cours** selon l'heure (entre minuit et 5H, on est
  toujours sur la nuit de la veille).
- **Plusieurs postes** : les données sont des fichiers dans un dossier qui peut
  être un **partage réseau**. Chaque service a son propre fichier, les écrans se
  mettent à jour seuls toutes les quelques secondes, et si deux postes modifient
  le même service en même temps, l'application le signale au lieu d'écraser.
- **Récap du mois** : entrées, sorties et tonnage par jour et par matière,
  absences par motif, services clôturés.
- **Saisie rapide** : enregistrement automatique, totaux calculés, tonnage saisi
  en `5,54` ou en notation terrain `5T540`, Entrée pour passer à l'observation
  suivante (l'heure est préremplie).
- **Import** d'un classeur existant (ex. `OCTOBRE_2026.xlsx`) et **impression**
  de la journée (une page A4 par service, comme le classeur).

## Installation et partage avec les collègues

Voir [PARTAGE.md](PARTAGE.md) : téléchargement, dossier commun, configuration des postes.

## Utilisation

1. Au premier lancement, renseigner le **nom du poste** (ex. « Pont-bascule »),
   le **dossier des données** et les **responsables**. Pour partager entre plusieurs PC, choisir le
   même dossier réseau sur chaque poste (ex. `\\serveur\partage\Liaison`).
2. Choisir son nom, puis le service (la date se change aux deux étapes).
3. Saisir : tout est enregistré automatiquement (Ctrl+S force l'enregistrement).
4. En fin de service : remplir les **consignes pour la relève** puis
   **Clôturer le service**.
5. **Exporter la journée / le mois** produit un classeur au format habituel
   (nommé par défaut `OCTOBRE_2026.xlsx` pour un mois).

Les données sont stockées en JSON lisible dans le dossier commun :
`AAAA/MM/AAAA-MM-JJ_service.json` (un fichier par service), `taches/` (un fichier
par tâche), `photos/`, `responsables.json`, `agents.json`,
`types-non-conformes.json`, `site.json` (nom du site, couleurs) et `postes/`
(version de chaque poste). Les superviseurs sont dans `responsables.json`.

## Développement

Prérequis : Node.js 20 ou plus.

```bash
npm install
npm start        # lance l'application
npm test         # tests du modèle, du stockage et de l'export/import Excel
npm run dist     # construit l'installateur et la version portable Windows (dossier dist/)
```

Pour publier une version : augmenter `version` dans `package.json`, puis lancer
le workflow GitHub Actions `Build Windows` (à la main). Il crée la Release `vX.Y.Z`
avec l'installateur et la version portable, à déposer ensuite dans le dossier
`mises-a-jour` du dossier commun (voir [PARTAGE.md](PARTAGE.md)).

### Organisation du code

| Fichier | Rôle |
| --- | --- |
| `src/core/model.js` | Structure d'un service, totaux, ordre de relève (partagé avec l'interface) |
| `src/core/store.js` | Lecture/écriture des fichiers, détection des conflits entre postes |
| `src/core/update.js` | Détection d'une nouvelle version dans `<dossier des données>/mises-a-jour` |
| `src/core/dashboard.js` | Résumé d'un site pour le tableau de bord du superviseur |
| `src/core/excel-synthese.js`, `excel-charts.js` | Onglet Synthèse et graphiques Excel natifs (DrawingML) |
| `src/core/excel-sheet.js` | Construction d'un onglet jour à hauteur variable (styles repris du modèle) |
| `src/core/excel.js` | Export/import au format du classeur à partir de `assets/modele.xlsx` |
| `src/main.js`, `src/preload.js` | Processus Electron, dialogues fichiers, configuration |
| `src/renderer/` | Interface (HTML/CSS/JS sans framework) : `app.js`, `taches.js`, `photos.js`, `suggest.js`, `icons.js` |
| `assets/modele.xlsx` | Onglets « Légende » et « Modèle » du classeur d'origine |

Pour modifier les matières, bennes, plateaux ou motifs d'absence, mettre à jour
`src/core/model.js` **et** l'onglet « Modèle » de `assets/modele.xlsx`.
