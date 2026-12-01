# Direction visuelle de BioVigil — « L'Officine lumineuse »

> Phase 1 de la refonte visuelle. Ce document fait foi pour tout écran de BioVigil : il fixe le
> concept, les jetons (`packages/ui/src/styles/theme.css`), les composants (`@biovigil/ui`) et les
> règles d'ergonomie. Captures avant/après : `docs/design/captures/`.

## 1. Concept directeur

**L'Officine lumineuse** : une pharmacie d'aujourd'hui, claire et ordonnée, héritière de l'officine
d'autrefois. Trois images en découlent, et chacune règle un problème d'usage :

| Image | Ce qu'elle donne à l'écran | Pourquoi (ergonomie) |
| --- | --- | --- |
| **L'encre de la pharmacopée** (vert pétrole profond) | Couleur de marque, barre latérale, titres, action principale | Un seul repère fort et calme : l'œil sait où agir sans chercher. Le vert pétrole évoque le soin sans le bleu générique des logiciels. |
| **Le flacon d'ambre** (ambre chaud) | Accent rare : élément actif de la navigation, anneau de focus, motif de marque | L'ambre ne sert qu'à dire « vous êtes ici » ou « le clavier est ici » : rareté = signal. |
| **Le tiroir étiqueté** (papier chaud, étiquettes) | Fond papier légèrement teinté, cartes blanches « tiroirs » avec en-tête, puces d'état comme des étiquettes de pot | Chaque information a sa place ; on lit une étiquette avant d'ouvrir le tiroir (hiérarchie, charge cognitive réduite). |

Précision clinique **et** chaleur : la rigueur réglementaire (chiffres alignés, échéances
explicites, aucune ambiguïté de couleur) dans un environnement qui ne fait pas peur à une
personne peu à l'aise avec l'informatique.

Ce que la refonte abandonne : texte gris sur fond gris, liens bleus soulignés partout, cartes plates
interchangeables, barre latérale de texte brut, codes techniques visibles (`CORE_SIGNATURE_STEP`).

## 2. Palette signature

Neutres **teintés** (vert-gris chaud), jamais de gris pur : la page paraît éclairée, pas éteinte.

| Jeton | Hex | Usage |
| --- | --- | --- |
| `canvas` (fond) | `#F4F2EC` | Fond de page « papier » |
| `surface` | `#FFFFFF` | Cartes, tables, champs |
| `sunken` | `#ECE9E1` | Zones en retrait, en-têtes de table, pistes |
| `foreground` (encre) | `#16211F` | Texte principal |
| `muted-foreground` | `#4A5552` | Texte secondaire (jamais plus clair) |
| `border` | `#DCD8CD` | Séparateurs décoratifs |
| `border-strong` | `#7A817C` | Bordures de champs et de contrôles (≥ 3:1) |
| `primary` (encre de pharmacopée) | `#0E5C55` | Action principale, liens, marque |
| `primary-hover` | `#0A4A44` | Survol |
| `primary-strong` | `#073A36` | Titres de marque, texte sur `primary-soft` |
| `primary-soft` | `#DCEFEA` | Fonds de sélection |
| `accent` (flacon d'ambre) | `#B5651D` | Décor, filet actif, motif (jamais en petit texte) |
| `accent-strong` | `#8A4A10` | Texte ambre lisible |
| `accent-soft` | `#FBEBD8` | Fond d'accent |
| `nav` | `#0B3431` | Barre latérale |
| `nav-foreground` / `nav-muted` | `#E9F2EF` / `#A9C2BC` | Texte de la barre latérale |
| `focus` | `#C4610F` | Anneau de focus (double anneau blanc + ambre) |

### États sémantiques — toujours **icône + texte** (jamais la couleur seule, WCAG 1.4.1)

| État | Texte / fond | Icône (lucide) | Exemple de libellé |
| --- | --- | --- | --- |
| Information | `#1D5A9E` / `#E6EFF9` | `Info` | « Dans 4 jours » |
| Succès | `#2F6B34` / `#E5F2E3` | `CircleCheck` | « Signé » |
| Attention | `#8A5100` / `#FCF0D9` | `TriangleAlert` | « Dans 2 jours » |
| Danger | `#B3261E` / `#FBE7E4` | `OctagonAlert` | « En retard de 2 jours » |
| Neutre | `#4A5552` / `#ECE9E1` | `Circle` | « Brouillon » |

### Contrastes vérifiés (WCAG 2.1, formule de luminance relative)

Calculés par script ; seuil 4,5:1 pour le texte normal, 3:1 pour les composants et grands textes.

| Paire | Ratio | Verdict |
| --- | --- | --- |
| encre `#16211F` / surface `#FFFFFF` | 16,52 | AAA |
| encre / canvas `#F4F2EC` | 14,75 | AAA |
| texte secondaire `#4A5552` / surface | 7,74 | AAA |
| texte secondaire / canvas | 6,92 | AA |
| texte secondaire / sunken `#ECE9E1` | 6,38 | AA |
| blanc / primary `#0E5C55` (bouton) | 7,83 | AAA |
| blanc / primary-hover `#0A4A44` | 10,12 | AAA |
| primary / canvas (lien) | 7,00 | AAA |
| primary-strong `#073A36` / primary-soft `#DCEFEA` | 10,54 | AAA |
| accent-strong `#8A4A10` / accent-soft `#FBEBD8` | 5,86 | AA |
| nav-foreground `#E9F2EF` / nav `#0B3431` | 11,88 | AAA |
| nav-muted `#A9C2BC` / nav | 7,18 | AAA |
| primary-strong / élément actif `#F4F2EC` | 11,25 | AAA |
| accent `#B5651D` / nav (filet actif, non textuel) | 3,13 | ≥ 3:1 |
| border-strong `#7A817C` / surface (bord de champ) | 3,99 | ≥ 3:1 |
| border-strong / canvas | 3,57 | ≥ 3:1 |
| focus `#C4610F` / surface, canvas, nav | 4,15 · 3,70 · 3,27 | ≥ 3:1 |
| info `#1D5A9E` / info-soft | 6,01 | AA |
| succès `#2F6B34` / success-soft | 5,54 | AA |
| attention `#8A5100` / warning-soft | 5,71 | AA |
| danger `#B3261E` / danger-soft | 5,49 | AA |
| blanc / danger (bouton destructif) | 6,54 | AA |

## 3. Typographie

| Rôle | Police | Pourquoi |
| --- | --- | --- |
| Titres (`font-display`) | **Fraunces** variable (axes `opsz`, `SOFT`, `wght`), `@fontsource-variable/fraunces@5.3.0`, OFL-1.1 | Sérif « à l'ancienne » adoucie : l'autorité de la pharmacopée sans la froideur. Réservée aux titres (≥ 20 px) : c'est un repère, pas un texte à lire longtemps. |
| Texte (`font-sans`) | **Atkinson Hyperlegible Next** variable, `@fontsource-variable/atkinson-hyperlegible-next@5.3.0`, OFL-1.1 | Dessinée par le Braille Institute pour la basse vision : formes de lettres très distinctes (I/l/1, O/0, rn/m). Idéale pour des personnes peu technophiles et pour la lecture de valeurs réglementaires. |
| Chiffres et identifiants (`font-mono`) | **Atkinson Hyperlegible Mono** variable, `@fontsource-variable/atkinson-hyperlegible-mono@5.3.0`, OFL-1.1 | Numéros de cas et codes alignés, même famille que le texte. |

Auto-hébergement : `next/font/local` sur les fichiers `woff2` des paquets épinglés
(`apps/web/app/fonts.ts`), `font-display: swap`, aucune requête vers un service tiers (Loi 25).

**Échelle** (rapport ≈ 1,2, base 16 px ; corps à 16 px minimum, jamais de texte sous 13 px) :

| Jeton | Taille / interligne | Usage |
| --- | --- | --- |
| `text-xs` | 13 / 18 | Mentions, légendes |
| `text-sm` | 14 / 20 | Métadonnées, cellules denses |
| `text-base` | 16 / 26 | Texte courant |
| `text-lg` | 18 / 28 | Intertitres de carte |
| `text-xl` | 21 / 28 | Titres de carte (Fraunces) |
| `text-2xl` | 26 / 32 | Titres de section |
| `text-3xl` | 32 / 38 | Titre de page (h1, Fraunces) |
| `text-4xl` | 40 / 46 | Salutation d'accueil |

## 4. Forme, espace, élévation

- **Grille de 8 px** : tous les espacements sont des multiples de 4/8 px (Tailwind `--spacing: 4px`, usage par pas de 2).
- **Rayons** : `sm` 6 px (puces), `md` 10 px (champs, boutons), `lg` 14 px (cartes), `xl` 20 px (bandeaux). Des coins généreux mais pas « bulles » : sérieux et amical.
- **Ombres** chaudes teintées d'encre (`rgb(22 33 31 / …)`) : `shadow-card` (repos, très légère), `shadow-raised` (survol, menus), `shadow-overlay` (dialogues). L'élévation signale l'interactivité : une carte cliquable se soulève au survol, une carte d'information ne bouge pas.
- **Bordures** : 1 px `border` pour délimiter, 1 px `border-strong` pour tout ce qui se manipule.
- **Cibles** : 44 × 44 px minimum pour tout élément interactif (boutons `md`/`lg`, liens de navigation, onglets, bulles « ? » : zone de clic de 44 px même si l'icône est plus petite).

## 5. Motif graphique de marque

- **Pictogramme « goutte vigilante »** : une goutte (le médicament, le patient) contenant un cercle
  concentrique (l'œil qui veille) et un point ambre. Composant `BrandMark` (`@biovigil/ui`), SVG pur,
  décoratif (`aria-hidden`) — le nom « BioVigil » porte le sens.
- **Filigrane moléculaire** : réseau hexagonal discret (liaisons et atomes) dessiné en SVG, en
  `primary` à 6–8 % d'opacité, dans les bandeaux d'en-tête de page (`PageHeader` variante `hero`)
  et le haut de la barre latérale. Jamais derrière du texte courant.
- **Filet ambre** : 3 px, à gauche de l'élément actif de la navigation et en sur-titre des pages.

## 6. Icônes et illustrations

- **lucide-react 1.72.0** épinglé ; trait 1,75 px, tailles 16/20/24 px ; toujours `aria-hidden`
  accompagnée d'un texte visible (ou d'un nom accessible pour les boutons d'icône seule).
- **Illustrations d'état vide** (`EmptyState`) : SVG simples en deux tons (encre + ambre sur
  `sunken`) — `inbox` (rien à faire), `search` (aucun résultat), `folder` (aucun dossier),
  `done` (tout est à jour). Décoratives, accompagnées d'un titre et d'une phrase qui dit quoi faire.

## 7. Micro-interactions

- Transitions de 150–200 ms (`ease-out`) sur couleur, ombre et `translate` de 1 px au survol des cartes cliquables.
- Ouverture de menu/dialogue : légère montée (8 px), sans fondu (contrastes exacts dès le premier instant).
- `prefers-reduced-motion: reduce` : toutes les durées ramenées à ~0 (règle globale du thème).
- Aucune animation porteuse d'information ; aucun clignotement.

## 8. Règles d'ergonomie (pour des utilisateurs novices)

1. **Une page = une question.** Chaque écran ouvre sur un `PageHeader` dont le titre ou le
   sous-titre répond à « Que dois-je faire ici ? ». L'accueil pose la question « Que dois-je faire maintenant ? ».
2. **Une action principale par écran**, en bouton `primary` (le seul de l'écran) placé dans
   l'en-tête de page ; les autres actions sont `secondary` ou `ghost`.
3. **Langage simple, zéro jargon technique visible** : pas de code de règle, d'identifiant
   interne ni d'énumération brute à l'écran ; les codes restent disponibles pour les lecteurs
   d'écran ou dans un détail repliable si un expert en a besoin.
4. **Termes réglementaires expliqués** par une bulle « ? » (`HelpHint`) : bouton de 44 px,
   ouvert au clic et au clavier, fermé par Échap ; texte de 1 à 2 phrases.
5. **Avancement en étapes** (`StepIndicator`) : où en est le dossier, ce qui reste, l'étape courante annoncée (`aria-current="step"`).
6. **Échéances en clair** (`DeadlineChip`) : « Dans 3 jours », « Aujourd'hui », « En retard de 2 jours », avec icône et couleur ; la date exacte (heure de l'Est) reste visible ou annoncée.
7. **Confirmation explicite** avant toute action irréversible (signature, soumission,
   annulation) : dialogue `Dialog` avec titre-question, conséquence en une phrase, bouton
   d'action libellé par le verbe (« Signer », jamais « OK ») et bouton « Annuler ».
8. **Messages d'erreur qui disent quoi faire** (`Callout` ton `danger`) : ce qui s'est passé + la prochaine étape (« Réessayez ; si le problème persiste, contactez… »).
9. **Navigation par tâches** : groupes de la barre latérale nommés par intention
   (« Mon travail », « Dossiers réglementaires », « Contrôle et administration »), icône + libellé, élément actif marqué par fond clair, filet ambre et `aria-current`.
10. **Sous-navigation à onglets** (`SubNav`) à la place des rangées de liens soulignés.
11. **États vides utiles** : illustration, phrase rassurante, action suivante.
12. **Accessibilité non négociable** : WCAG 2.1 AA, focus double anneau visible partout,
    parcours clavier complet, cibles ≥ 44 px, `lang` correct, couleur jamais seule.

## 9. Composants (`@biovigil/ui`)

Refondus : `Button` (primary/secondary/ghost/danger/link, tailles sm 36 / md 44 / lg 52 px),
`Card` (tiroir : en-tête, icône, actions), `Badge`, `StatusBadge` (icône + texte),
`Table` (en-tête en `sunken`, lignes de 56 px, zébrage au survol), `Dialog` (confirmation, bouton
de fermeture icône), `Countdown` (délègue à `DeadlineChip`), `SkipLink`, palette des graphiques.

Nouveaux : `PageHeader`, `EmptyState`, `KpiTile`, `StepIndicator`, `HelpHint`, `Callout`,
`FormField`, `DeadlineChip`, `Avatar`, `Tabs`, `SubNav`, `Breadcrumb`, `BrandMark`, `MoleculePattern`.

Le paquet UI ne contient aucun texte : tout libellé arrive par propriété depuis `@biovigil/i18n`.

## 10. Phase 2 (à migrer avec ce langage)

Voir le rapport de l'orchestrateur ; en bref : widgets de l'accueil (`_widgets/widgets.tsx`),
file de travail, échéances, documents (bibliothèque, détail, signature), recherche, référentiels,
imports, piste d'audit, espace inspecteur, administration, puis chaque module (M2 à M8) et les
autres écrans de M1 (réception, accusés, doublons, concédants, exports, tableau de bord).
