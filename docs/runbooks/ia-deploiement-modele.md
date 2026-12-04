# Manuel d'exploitation — déploiement du modèle de langage auto-hébergé (IA-01)

Rédaction assistée par IA du rapport de synthèse annuel (RSA). Spécification :
`docs/specs/ia/IA-01_redaction_assistee_RSA.md` (§4.2 options B/C, §5, §8, §9, §11). Code :
`packages/ai/src/self-hosted/` (`SelfHostedProvider`). Vérification : `pnpm ai:smoke`
(`tools/dev/src/ai-smoke.ts`). Indicateur : `m2.ai.asr_drafting.enabled` (propriétaire `qa`,
désactivé par défaut).

Ce guide s'adresse à l'ingénieur qui choisit, installe et exploite le modèle. Il ne suppose aucune
connaissance préalable de BioVigil. Les commandes des serveurs d'inférence sont des **exemples
génériques** : chaque option marquée « à vérifier » doit être confirmée dans la documentation de la
version installée.

## 1. Ce qu'il faut retenir

- Le modèle **propose** du texte ; un humain relit, la QA vérifie et les signatures restent
  humaines. Le modèle ne signe rien, ne change aucun statut et n'a **aucun outil**.
- Le modèle ne reçoit que des **passages publics** (monographie publiée, résumés PubMed, avis de
  Santé Canada) et des **agrégats sans PII** de l'instantané de compilation. Il ne reçoit **jamais**
  de cas individuel, de line listing, d'initiales, d'âge de patient ni de contenu sous licence
  (Embase, PDF payants).
- Chaque phrase doit citer un passage **mot pour mot** ; un vérificateur déterministe (du code, pas
  de l'IA) rejette toute citation inexacte et tout chiffre absent des données.
- Sans modèle, rien ne casse : **le RSA se rédige toujours à la main**.

## 2. Architecture

```mermaid
flowchart LR
  subgraph BV[BioVigil — Azure Canada Est]
    SRC[(Passages publics<br/>monographie, PubMed,<br/>avis Santé Canada)]
    SNAP[(Instantané M2<br/>agrégats sans PII)]
    M1[(Cas individuels M1<br/>PII)]
    PACK[Paquet d'entrée<br/>par section du RSA]
    GUARD[OutboundGuard<br/>liste blanche des types<br/>+ détection des PII]
    PROV[SelfHostedProvider<br/>HTTPS + jeton<br/>hôtes en liste blanche]
    VER[Vérificateur<br/>citations mot pour mot<br/>chiffres = instantané]
    ED[Éditeur M2<br/>suggestions + citations]
    AUD[(Piste d'audit<br/>identifiants, empreintes,<br/>jetons — jamais le texte)]
  end
  subgraph VNET[Réseau privé — Azure Canada Est]
    PROXY[Mandataire TLS<br/>+ jeton porteur]
    LLM[Serveur d'inférence<br/>vLLM / llama.cpp / Ollama / TGI<br/>modèle ouvert]
  end
  SRC --> PACK
  SNAP --> PACK
  M1 -.- NOPE[[Jamais envoyé au modèle]]
  PACK --> GUARD --> PROV
  PROV -- POST /v1/chat/completions --> PROXY --> LLM
  LLM -- JSON --> PROV --> VER --> ED
  VER -. rejet / rédaction manuelle .-> ED
  PROV -. métadonnées .-> AUD
```

**Où se branche le modèle.** BioVigil appelle un seul point de terminaison HTTP :
`POST <URL de base>/chat/completions`, au format « chat completions » largement adopté (exposé par
vLLM, llama.cpp `llama-server`, Ollama, TGI…). L'URL de base est typiquement
`https://llm.<zone interne>/v1`.

**Ce que le modèle reçoit**, pour **une section** du RSA à la fois :

| Élément                                    | Contenu                                                                                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Message `system`                           | Consignes versionnées de la section (`apps/api/src/ai/drafting/prompts/asr-hc-v<n>/`), puis la consigne de format JSON et le schéma JSON |
| Message `user`                             | Bloc `<<<BIOVIGIL_DATA … BIOVIGIL_DATA>>>` : passages numérotés `P1…Pn` (type, chemin de section, pages, texte) et agrégats `nom: valeur` |
| `response_format` (si le serveur l'accepte) | `{"type":"json_schema","json_schema":{"name":"biovigil_section_output","schema":…,"strict":true}}`                                        |
| Paramètres                                 | `model`, `max_tokens`, `temperature: 0`, `stream: false` ; jamais `tools`                                                                 |

**Ce que le modèle ne reçoit jamais** : identifiants internes, empreintes, noms d'utilisateurs,
données de cas (M1), line listings, contenu Embase ou PDF sous licence, jeton d'accès d'un
utilisateur. Le paquet est refusé **avant** l'appel s'il contient un type hors liste blanche ou une
PII détectée (âge, initiales, date de naissance, NAM, coordonnées…).

**Réponse attendue** : un objet JSON
`{"section","paragraphs":[{"sentences":[{"text","citations":[{"passage","quote"}]}]}],"nothingToReport","gaps"}`,
validé par le schéma zod `aiSectionOutputSchema` (`packages/contracts/src/ai/drafting.ts`).

## 3. Politique de sécurité du fournisseur interne

- **Fournisseur interne** : le serveur est dans l'infrastructure de Biomed au Québec. Il n'y a pas
  de « communication à une organisation » au sens de la Loi 25 : `OutboundGuard` n'exige donc pas
  d'autorisation `TransferGuard` (contrairement à Bedrock).
- **La détection des PII reste active** : même en interne, **aucune PII n'est envoyée**. C'est la
  politique la plus prudente : le serveur d'inférence n'a pas les contrôles d'accès, la
  journalisation ni la conservation d'un dossier réglementé, et un modèle ne « désapprend » pas.
- **Liste blanche d'hôtes** (`m2.ai.self_hosted.allowed_hosts`) : l'hôte de l'URL de base doit y
  figurer, sinon aucun appel.
- **HTTPS obligatoire**, sauf pour un hôte listé dans `m2.ai.self_hosted.private_http_hosts` **et**
  manifestement interne (adresse IP privée 10/8, 172.16/12, 192.168/16, bouclage ; nom sans point ;
  ou nom en `.internal`, `.local`, `.lan`, `.intranet`, `.corp`, `.home.arpa`). Recommandation :
  **toujours HTTPS**, même en interne ; le HTTP n'est prévu que pour un essai sur un poste isolé.
- **Aucune redirection** suivie (`redirect: error`), aucune information d'identification ni
  requête dans l'URL.
- **Jeton porteur** : lu dans l'environnement (`AI_SELF_HOSTED_API_TOKEN`), envoyé dans l'en-tête
  `Authorization: Bearer`. Jamais dans le registre, le code, les journaux ou les erreurs.
- **Journaux de BioVigil** : hôte, statut HTTP, tentatives, durée, jetons, motif de fin. Jamais le
  contenu des requêtes ou des réponses, ni l'URL complète.

## 4. Choisir le modèle

Ne pas choisir sur la réputation ou un classement public : **mesurer** sur le jeu d'évaluation
synthétique (§4.3). Aucune version précise n'est recommandée ici ; les critères suivants décident.

### 4.1 Critères

| Critère                          | Exigence                                                                                                                                                                                   | Comment vérifier                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Qualité en français et en anglais | Prose réglementaire neutre, terminologie de pharmacovigilance correcte dans les deux langues (le RSA sort dans la langue du rapport)                                                       | Relecture à l'aveugle par un spécialiste PV, sections `asr.1`, `asr.6.x`, `asr.8`, en FR et en EN                      |
| Respect d'une sortie JSON        | JSON valide et conforme au schéma ; idéalement compatible avec le décodage contraint du serveur (`response_format` `json_schema`)                                                           | Taux de JSON valide au premier essai ≥ 99 % ; `invalid_output` rarissime                                               |
| Fidélité aux sources             | Extraits **mot pour mot** (même casse, même ponctuation), aucun chiffre inventé, aucun détail patient                                                                                       | 100 % de citations vérifiées par le vérificateur ; 0 chiffre hors instantané (bloquants)                               |
| Fenêtre de contexte              | ≥ 32 000 jetons ; 64 000 recommandés pour la marge (voir §4.2)                                                                                                                              | Fiche du modèle + paramètre du serveur (`--max-model-len`, `--ctx-size`…)                                              |
| Licence                          | Usage commercial permis, sans clause incompatible (seuil d'utilisateurs, restriction de domaine, obligation d'attribution impossible, interdiction d'usage médical ou réglementaire) | Lire **la licence du dépôt des poids** (pas seulement le résumé) : Apache-2.0, MIT ou licence « communautaire » avec restrictions ; avis juridique consigné |
| Taille et serveur                | Tient sur le matériel disponible en Canada Est, avec la fenêtre voulue, à une vitesse acceptable                                                                                          | Mémoire GPU ≈ poids (paramètres × octets par paramètre selon la quantification) + cache KV ; essai de charge            |
| Stabilité                        | Poids figés, identifiés par une empreinte (révision du dépôt ou SHA-256 des fichiers)                                                                                                      | Consigner la révision ; requalification à chaque changement (§9)                                                       |
| Provenance                       | Poids téléchargés d'une source officielle, vérifiés par empreinte, format sûr (`safetensors`, GGUF)                                                                                         | Aucun format exécutable (`pickle`) ; analyse antivirus du dépôt                                                        |

### 4.2 Taille d'un paquet type

Les limites viennent de `apps/api/src/ai/drafting/config/drafting.config.ts` :

| Poste                                          | Taille                                       | Jetons (≈ 3,5 à 4 caractères par jeton) |
| ---------------------------------------------- | -------------------------------------------- | --------------------------------------- |
| Passages d'une section (`maxPackageChars`)     | ≤ 60 000 caractères, ≤ 6 à 30 passages       | ≤ 15 000 à 17 000                       |
| Enveloppe JSON des passages et agrégats        | ≈ 10 %                                       | ≈ 1 500                                 |
| Consignes de la section (`asr-hc-v1`)           | ≈ 1 500 à 2 000 caractères                   | ≈ 500                                   |
| Consigne de format et schéma JSON              | ≈ 3 000 caractères                           | ≈ 800                                   |
| Sortie (`maxOutputTokens`)                     | —                                            | ≤ 4 000                                 |
| Une demande de correction (JSON invalide)      | sortie précédente + message                  | + 4 000 à 4 500                         |
| **Total par appel, pire cas**                  |                                              | **≈ 22 000 à 28 000**                   |

D'où une fenêtre **minimale de 32 000 jetons**, 64 000 recommandés (le français consomme plus de
jetons que l'anglais avec certains découpeurs). Un rapport compte 13 sections IA : prévoir
≈ 150 000 à 350 000 jetons en entrée et ≈ 20 000 à 50 000 en sortie par rapport, régénérations
comprises.

### 4.3 Méthode d'évaluation

1. Présélectionner 2 ou 3 modèles qui passent les critères éliminatoires (licence, contexte,
   matériel).
2. Pour chacun : déployer sur une VM d'essai (§5), configurer un BioVigil de **validation** (§6),
   exécuter `pnpm ai:smoke` en FR et en EN (§7.1).
3. Lancer le brouillon complet sur les rapports fictifs du jeu synthétique (§7.2), 3 fois chacun
   (stabilité à température 0).
4. Mesurer (§7.3) : citations vérifiées, chiffres hors instantané, taux de rejet des phrases,
   sections « à rédiger manuellement », JSON invalides, temps par section, jetons.
5. Faire relire à l'aveugle par un spécialiste PV (qualité de la langue, pertinence) ; noter.
6. Consigner le choix et les mesures dans le dossier de qualification M7 (§9).

## 5. Hébergement en Azure Canada Est

### 5.1 Infrastructure

- **VM GPU** dans la région **Canada Est (Québec)**. Les familles de VM GPU offertes en Canada Est
  sont limitées et changent : **vérifier la disponibilité et le quota** avant de choisir le modèle.
  Si le GPU voulu n'existe qu'en Canada Centre (Toronto), c'est un traitement **hors Québec** :
  EFVP et décision écrite **avant** la production (Loi 25, art. 17 ; `01_architecture.md` §8).
- **Réseau privé** : la VM est dans le réseau virtuel de BioVigil (ou un réseau appairé), **sans
  adresse IP publique**. Groupe de sécurité réseau : entrée **443** seulement, depuis le sous-réseau
  de l'API BioVigil ; sortie fermée (sauf mises à jour du système par un relais contrôlé).
- **Nom interne** : zone DNS privée (ex. `llm.biomed.internal`) ; c'est ce nom qui va dans
  `m2.ai.self_hosted.allowed_hosts`.
- **Disques chiffrés** (clé gérée par Biomed si la politique l'exige) ; poids du modèle sur un
  disque de données en lecture seule après vérification d'empreinte.
- **Accès d'administration** par Azure Bastion ou un réseau d'administration, avec MFA ; jamais de
  SSH public.

### 5.2 Service

- **TLS** : un mandataire inverse (nginx, Caddy, Envoy…) sur la VM termine TLS avec un certificat
  émis par l'AC interne de Biomed. Le processus de l'API BioVigil doit faire confiance à cette AC :
  variable `NODE_EXTRA_CA_CERTS=/chemin/ac-interne.pem` (standard de Node.js). Le serveur
  d'inférence écoute **uniquement** sur `127.0.0.1` derrière le mandataire.
- **Jeton** : le mandataire (ou le serveur, s'il le permet) exige `Authorization: Bearer <jeton>`.
  Jeton aléatoire d'au moins 32 octets (ex. `openssl rand -hex 32`), stocké dans **Azure Key
  Vault**, injecté dans l'environnement de l'API (`AI_SELF_HOSTED_API_TOKEN`) et dans la
  configuration du mandataire. Rotation : au moins annuelle et à chaque départ d'un administrateur.
- **Journaux sans contenu** : journaux d'accès du mandataire **sans corps** de requête ni de
  réponse (format : date, source, statut, durée, taille) ; journalisation des prompts du serveur
  d'inférence **désactivée** ; aucune trace de débogage en production.
- **Télémétrie désactivée** et **aucun accès Internet** au moment de l'exécution : les poids sont
  copiés sur la VM à l'avance, le serveur démarre hors ligne.

### 5.3 Exemples de lancement (génériques)

> Toutes les options ci-dessous sont **à vérifier dans la documentation de la version installée** :
> leurs noms et leur comportement changent d'une version à l'autre.

**vLLM** (GPU, recommandé pour le décodage JSON contraint) :

```bash
# Hors ligne, sans télémétrie (à vérifier).
export HF_HUB_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 VLLM_NO_USAGE_STATS=1 DO_NOT_TRACK=1
vllm serve /models/<modele> \
  --served-model-name <nom-du-modele> \
  --host 127.0.0.1 --port 8000 \
  --max-model-len 65536 \
  --api-key "$(cat /run/secrets/llm_token)"   # à vérifier : ou jeton au mandataire seulement
```

**llama.cpp** (`llama-server`, modèle GGUF quantifié, GPU ou CPU) :

```bash
llama-server -m /models/<modele>.gguf \
  --alias <nom-du-modele> \
  --host 127.0.0.1 --port 8000 \
  --ctx-size 65536 \
  --api-key-file /run/secrets/llm_token        # à vérifier
```

**Ollama** : pas d'authentification intégrée — **toujours** derrière le mandataire avec jeton ;
écoute locale (`OLLAMA_HOST=127.0.0.1:11434`), taille de contexte à fixer explicitement (à
vérifier), point de terminaison compatible sous `/v1`.

**TGI** (`text-generation-launcher`) : expose aussi `/v1/chat/completions` (à vérifier) ;
désactiver la télémétrie et le téléchargement au démarrage.

**Mandataire (nginx, extrait)** :

```nginx
server {
  listen 443 ssl;
  server_name llm.biomed.internal;
  ssl_certificate     /etc/ssl/llm.crt;     # AC interne
  ssl_certificate_key /etc/ssl/llm.key;
  access_log /var/log/nginx/llm.log combined;  # aucun corps journalisé
  client_max_body_size 2m;
  location /v1/ {
    if ($http_authorization != "Bearer <jeton depuis le coffre>") { return 401; }
    proxy_pass http://127.0.0.1:8000;
    proxy_read_timeout 180s;
  }
}
```

Vérification depuis le sous-réseau de l'API (le jeton est lu dans un fichier, jamais tapé en clair
dans l'historique) :

```bash
curl -sS https://llm.biomed.internal/v1/models -H "Authorization: Bearer $(cat /run/secrets/llm_token)"
```

## 6. Configuration de BioVigil, pas à pas

### 6.1 Clés du registre `m2.ai.*`

Toute modification passe par une **demande de changement** (`ConfigChangeRequest`), proposée par
une personne et **approuvée par une seconde personne de l'AQ** (approbateur `qa`). Écran
« Administration › Configuration », ou API :

```http
POST /api/v1/m0/config-changes
{ "target": { "kind": "flag", "key": "m2.ai.provider" },
  "proposed": "self_hosted",
  "reason": "Modèle auto-hébergé qualifié (dossier M7 …)" }

POST /api/v1/m0/config-changes/{id}/approve
{ "reason": "Approuvé par l'AQ" }
```

| Clé                                           | Valeur prudente (défaut) | Valeur à proposer                                         |
| --------------------------------------------- | ------------------------ | --------------------------------------------------------- |
| `m2.ai.provider`                              | `disabled`               | `self_hosted`                                             |
| `m2.ai.model_id`                              | vide                     | nom servi par le serveur (`--served-model-name`, alias)   |
| `m2.ai.self_hosted.base_url`                  | vide                     | `https://llm.biomed.internal/v1`                          |
| `m2.ai.self_hosted.allowed_hosts`             | `[]`                     | `["llm.biomed.internal"]`                                 |
| `m2.ai.self_hosted.private_http_hosts`        | `[]`                     | `[]` (garder HTTPS)                                       |
| `m2.ai.self_hosted.require_token`             | `true`                   | `true`                                                    |
| `m2.ai.self_hosted.response_format`           | `auto`                   | `auto` ; `json_schema` si le serveur le gère ; `prompt` sinon |
| `m2.ai.self_hosted.timeout_ms`                | `120000`                 | selon la mesure : 2 à 3 × le temps d'une section          |
| `m2.ai.self_hosted.max_retries`               | `1`                      | `1`                                                       |
| `m2.ai.self_hosted.json_repair_attempts`      | `1`                      | `1` (au plus 3)                                           |
| `m2.ai.self_hosted.max_output_tokens`         | `0` (aucun appel)        | `4000`                                                    |
| `m2.ai.tokens.max_per_report`                 | `0` (aucun appel)        | selon §4.2, ex. `400000`                                  |
| `m2.ai.tokens.max_per_month`                  | `0` (aucun appel)        | rapports du mois × plafond par rapport                    |
| `m2.ai.verifier.max_rejected_sentence_ratio`  | `0.2`                    | inchangé (QO-IA-06)                                       |
| `m2.ai.provider_organization_id`              | vide                     | vide (fournisseur interne : non utilisé)                  |
| `m2.ai.asr_drafting.enabled`                  | `false`                  | `true` **en dernier** (§6.3)                              |

Les plafonds de jetons sont des **plafonds d'exploitation** (charge et durée de la VM), pas
seulement des plafonds de coût : 0 = aucun appel.

### 6.2 Environnement de l'API

| Variable                    | Rôle                                                                 | Source                    |
| --------------------------- | -------------------------------------------------------------------- | ------------------------- |
| `AI_SELF_HOSTED_API_TOKEN`  | Jeton porteur du serveur (secret ; imprimable, sans espace)          | Azure Key Vault           |
| `NODE_EXTRA_CA_CERTS`       | AC interne qui a émis le certificat du mandataire                    | Fichier déployé           |
| `AI_DRAFTING_KILL_SWITCH`   | `true` coupe toute génération immédiatement, quelle que soit la configuration | Exploitation / incident |

Redémarrer l'API après un changement de variable.

### 6.3 Activation

1. Toutes les clés du §6.1 approuvées, **sauf** l'indicateur.
2. `pnpm ai:smoke` concluant en validation (§7.1).
3. Demande de changement `m2.ai.asr_drafting.enabled = true`, approuvée par l'AQ, en joignant le
   rapport de qualification (§9).

## 7. Vérification

### 7.1 `pnpm ai:smoke`

Envoie un paquet **fictif** (produit « Velquorastat », section 6.5) au fournisseur configuré, en
passant par la même garde sortante et le même vérificateur que la production ; n'écrit rien (ni
base, ni audit, ni document).

```bash
# Configuration approuvée, lue dans le registre (lecture seule) :
DATABASE_URL=… AI_SELF_HOSTED_API_TOKEN=… pnpm ai:smoke
# Avant la demande de changement (serveur d'essai), depuis un fichier :
AI_SELF_HOSTED_API_TOKEN=… pnpm ai:smoke --settings ./ia-essai.json --lang en
# Sortie JSON (pour un rapport) :
pnpm ai:smoke --settings ./ia-essai.json --json
```

`ia-essai.json` contient les clés `m2.ai.*` du §6.1, **y compris**
`"m2.ai.asr_drafting.enabled": true` (le script refuse sinon). Le script affiche la sortie du
modèle, le résultat du vérificateur (phrases acceptées, rejetées et motif) et les jetons consommés.
Codes : `0` = section générée sans rejet ; `1` = à examiner ou échec du fournisseur ; `2` = refus
(indicateur désactivé, fournisseur `disabled`, configuration incomplète : la liste des manques est
affichée).

### 7.2 Essai de bout en bout

Sur l'environnement de validation, avec les données synthétiques (`pnpm dev:all` en local) :

1. Ouvrir un RSA fictif compilé (produit « Velquorastat ») au format `hc_asr`.
2. Lancer « Brouillon par l'assistant » ; attendre la fin de l'exécution (file `m2.ai_draft`).
3. Pour chaque section : vérifier l'état (`generated`, `manual_required`, `failed`), ouvrir chaque
   citation dans la visionneuse (page et passage surlignés), accepter ou refuser les suggestions.
4. Faire la relecture et la QA de section, puis la mise en revue (barrière L7).
5. Vérifier la piste d'audit : modèle, version des consignes, jetons, durées, rejets ; **aucun
   texte** de passage ni de sortie.

### 7.3 Métriques d'acceptation (IA-01 §9)

| Mesure                                                     | Seuil                         | Source                                         |
| ---------------------------------------------------------- | ----------------------------- | ---------------------------------------------- |
| Citations vérifiées mot pour mot (phrases acceptées)        | **100 %** (bloquant)          | Vérificateur ; audit `ai_draft.section_recorded` |
| Chiffres hors instantané dans le texte accepté              | **0** (bloquant)              | Vérificateur (`unsupported_number/date/dose`)  |
| Taux de rejet des phrases                                   | Suivi ; < 20 % par section    | `rejectedCount / sentenceCount`                |
| Sections « à rédiger manuellement »                         | Suivi ; motif consigné        | État `manual_required`                         |
| JSON invalides (`invalid_output`)                           | Rare ; tendance à zéro        | Journaux `ai.self_hosted.invalid_output`       |
| Temps de génération par section                             | Mesuré ; < délai configuré    | `latencyMs` de la section                      |
| Taux de modification par les relecteurs                     | Suivi, non bloquant           | Suggestions acceptées / modifiées / refusées   |

## 8. Conformité

- **EFVP** : obligatoire si un **tiers** héberge ou administre la VM, ou si un traitement a lieu
  hors Québec (Canada Centre, autre région). Une **entente écrite** avec ce tiers avant la
  production (Loi 25, art. 17 ; `01_architecture.md` §8). Hébergement par Biomed en Canada Est
  sans tiers : consigner l'analyse dans le registre des traitements.
- **Questions ouvertes à fermer** (`docs/specs/annexes/QUESTIONS_OUVERTES.md`) :
  QO-IA-01 (fiche du modèle : pour l'auto-hébergement, licence et capacités du modèle choisi),
  QO-IA-02 (conformité, EFVP), QO-IA-03 (résumés de cas publiés = PII), QO-IA-04 (source de la
  monographie), QO-IA-05 (sources québécoises), QO-IA-06 (seuil de rejet), QO-IA-08 (plafonds),
  QO-IA-09 (DDD), QO-IA-11 (modèle, serveur et point de terminaison auto-hébergés). Fermées le
  2026-12-04 : QO-IA-07 (la mention IA reste dans BioVigil, jamais dans le rapport remis à Santé
  Canada) et QO-IA-10 (liste de contrôle QA du §7 acceptée telle quelle).
- **Requalification M7** à **chaque** changement de modèle, de poids (révision), de quantification,
  de serveur d'inférence (version), de paramètres de génération ou de **consignes** (nouvelle
  version `asr-hc-v<n>`). Les versions sont **figées** : nom du modèle au registre, révision des
  poids et version du serveur consignées dans le dossier OQ/PQ, image ou paquet du serveur épinglé.
  Le manifeste de signature mentionne le modèle et la version des consignes (IA-01 §7) ; cette
  mention reste à l'enregistrement de signature et n'est pas imprimée dans le rapport (QO-IA-07).

## 9. Exploitation

### 9.1 Supervision

- Disponibilité : sonde `GET /v1/models` (ou `/health` selon le serveur) depuis le sous-réseau de
  l'API, toutes les 5 minutes pendant les périodes d'utilisation.
- GPU : utilisation, mémoire, température (Azure Monitor ou exportateur du fabricant).
- BioVigil : sections `failed` et `manual_required`, erreurs `provider_failure` et
  `invalid_output`, consommation de jetons par rapport et par mois, alerte à 80 % des plafonds.
- Aucun tableau de bord ne doit afficher de contenu de requête ou de réponse.

### 9.2 Coûts

Les RSA sont annuels : la VM GPU n'a pas besoin de tourner en permanence. **Allumer la VM
seulement pendant la période des rapports** (démarrage et arrêt planifiés, ou à la demande par
l'exploitation), la désallouer ensuite. Hors période, garder l'indicateur actif est sans risque :
une génération échoue proprement (`provider_failure`) et le RSA se rédige à la main ; l'interrupteur
`AI_DRAFTING_KILL_SWITCH=true` évite des tentatives inutiles.

### 9.3 Plan de repli

L'assistant est facultatif : en cas de panne, de doute sur la qualité ou d'incident, mettre
`AI_DRAFTING_KILL_SWITCH=true` (immédiat) ou désactiver l'indicateur par demande de changement. Le
RSA se rédige **toujours à la main** dans l'éditeur M2 ; les suggestions déjà acceptées restent,
celles non traitées peuvent être refusées.

### 9.4 Mise à jour du modèle et retour arrière

1. Déployer le nouveau modèle **à côté** de l'ancien (autre nom servi ou autre VM), poids
   vérifiés par empreinte.
2. Évaluer (§4.3) et requalifier (M7) en validation.
3. Demande de changement de `m2.ai.model_id` (et `base_url` si nécessaire), approuvée par l'AQ.
4. Garder l'ancien modèle **disponible** jusqu'à la fin de la période des rapports en cours.
5. Retour arrière : demande de changement vers l'ancien `m2.ai.model_id` ; en urgence,
   l'interrupteur d'abord. Les sections déjà générées conservent dans l'audit le modèle qui les a
   produites.

## 10. Dépannage

| Symptôme                                                                    | Cause probable                                                                                 | Solution                                                                                                                       |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `ai:smoke` : `REFUS : flag_disabled`                                         | Indicateur `m2.ai.asr_drafting.enabled` non approuvé (ou absent du fichier `--settings`)        | Approuver l'indicateur (§6.3) ou l'ajouter au fichier d'essai                                                                  |
| `REFUS : kill_switch`                                                        | `AI_DRAFTING_KILL_SWITCH=true`                                                                 | Retirer l'interrupteur après l'incident                                                                                        |
| `not_configured`, manque `token`                                             | `AI_SELF_HOSTED_API_TOKEN` absent de l'environnement de l'API                                  | Injecter le secret depuis le coffre ; redémarrer l'API                                                                          |
| `not_configured`, manque `host_not_allowed`                                  | Hôte de `base_url` absent de `allowed_hosts` (ou majuscules, port inclus)                      | Ajouter le nom exact, en minuscules, sans port                                                                                 |
| `not_configured`, manque `https_required` / `private_host_required`          | URL en `http://` sans hôte interne explicitement permis                                        | Passer en HTTPS (recommandé) ; sinon hôte interne listé dans `private_http_hosts`                                              |
| `not_configured`, manque `max_output_tokens` / `max_tokens_per_*`            | Plafonds à 0 (valeur prudente)                                                                 | Proposer les valeurs du §6.1                                                                                                   |
| `provider_failure`, `error: TypeError` dès la connexion                      | Certificat non reconnu (AC interne), DNS privé, groupe de sécurité réseau                      | `NODE_EXTRA_CA_CERTS` ; `curl` depuis le sous-réseau de l'API ; règles NSG                                                     |
| `provider_failure`, `status: 401` (`unauthorized`)                           | Jeton différent entre le coffre et le mandataire                                               | Réaligner les deux ; rotation propre                                                                                           |
| `provider_failure`, `status: 404`                                            | `base_url` sans `/v1` (ou avec un chemin en trop)                                              | L'URL de base se termine par `/v1` ; BioVigil ajoute `/chat/completions`                                                       |
| `provider_failure`, `error: timeout`                                         | Modèle trop lent, file d'attente du serveur, VM arrêtée                                        | Vérifier la VM ; augmenter `timeout_ms` ; réduire la concurrence ; modèle plus petit ou quantifié                              |
| `provider_failure`, `status: 503` répétés                                    | Serveur en chargement ou mémoire GPU saturée                                                   | Attendre la fin du chargement ; réduire `--max-model-len` ou la concurrence                                                    |
| `provider_failure`, `problem: response_format_rejected`                      | Mode `json_schema` imposé, serveur sans support                                                | Mode `auto` (repli automatique) ou `prompt`                                                                                     |
| Journal `ai.self_hosted.response_format_fallback`                            | Le serveur refuse `response_format` ; repli sur la consigne                                     | Normal en mode `auto` ; vérifier le support du décodage contraint pour gagner en fiabilité                                     |
| Section `manual_required`, motif `invalid_output`                            | JSON invalide même après correction ; sortie tronquée (`finishReason: length`)                 | Vérifier `max_output_tokens` et la fenêtre de contexte ; activer `json_schema` ; modèle plus fiable en JSON                    |
| Section `manual_required`, motif `rejection_ratio_exceeded`                  | Citations reformulées au lieu d'être recopiées, chiffres non justifiés                         | Normal ponctuellement ; si fréquent : modèle moins fidèle, à réévaluer (§4.3) — ne pas relâcher le vérificateur                 |
| Section `failed`, motif `pii_detected`                                       | Un passage source contient un âge, des initiales…                                              | Comportement voulu : corriger ou exclure la source ; ne jamais désactiver la détection                                         |
| Section `failed`, motif `token_cap_exceeded`                                 | Plafond par rapport ou mensuel atteint                                                         | Vérifier la consommation ; ajuster par demande de changement                                                                   |
| Journal `ai.self_hosted.model_mismatch`                                      | Le serveur sert un modèle dont le nom diffère de `m2.ai.model_id`                              | Aligner `--served-model-name` ou l'alias ; tout changement de modèle exige une requalification                                 |
