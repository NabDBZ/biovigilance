# BioVigil User Guide

_A step-by-step booklet for people who are not comfortable with computers. Application version:
`1.0.0-rc.1`. Version française : [Guide utilisateur](../fr/GUIDE_UTILISATEUR.md)._

> **Read this first.** Every screenshot in this booklet shows **synthetic data** ("Utilisateur
> fictif" accounts, `Bio-…` products, fictitious DINs). The demonstration application sends
> **nothing** to Health Canada: transmissions go to a simulator. Some features (PubMed, email, real
> channels) are deliberately switched off in development. The page content (record titles, synthetic
> data) is partly in French because it is stored data, not interface text.

## Contents

1. [Signing in](#1-signing-in)
2. [Getting to know the screen](#2-getting-to-know-the-screen)
3. [My tasks and deadlines](#3-my-tasks-and-deadlines)
4. [Documents: create, write, review, sign](#4-documents-create-write-review-sign)
5. [Individual case safety reports (M1)](#5-individual-case-safety-reports-m1)
6. [Periodic reports and signals (M2)](#6-periodic-reports-and-signals-m2)
   - [6.5 AI drafting assistant for the annual summary report (ASR)](#65-ai-drafting-assistant-for-the-annual-summary-report-asr)
7. [Literature monitoring (M3)](#7-literature-monitoring-m3)
8. [Recalls, shortages and designated substances (M4)](#8-recalls-shortages-and-designated-substances-m4)
9. [Registrations (M5)](#9-registrations-m5)
10. [Submissions (M6)](#10-submissions-m6)
11. [Quality and compliance (M7)](#11-quality-and-compliance-m7)
12. [Statistics (M8)](#12-statistics-m8)
13. [Privacy](#13-privacy)
14. [Audit trail and inspector workspace](#14-audit-trail-and-inspector-workspace)
15. [Administration](#15-administration)
16. [Glossary](#16-glossary)
17. [Frequently asked questions](#17-frequently-asked-questions)

---

## 1. Signing in

BioVigil has **no password of its own**. You sign in with your company account (Microsoft Entra ID,
with two-step verification). In the demonstration, a fake identity provider lets you pick a
fictitious account.

1. Open the BioVigil address (in the demonstration: `http://localhost:3000/en`). You see the home
   page without a session: top right, the **Sign in** button.

   ![Home page before signing in](../captures/en/01-accueil-deconnecte.png)

2. Click **Sign in**. You are sent to the company identity provider. In the demonstration it lists
   fictitious accounts, one per role: click the one that fits the task (for example `pv_specialist`).
   Multi-factor authentication (MFA) is simulated.

   ![Choosing a fictitious account at the development identity provider](../captures/en/02-choix-compte.png)

3. You come back to the BioVigil **home page**, signed in.

   ![Home page after signing in](../captures/en/03-accueil.png)

**Signing out or switching account**: user menu (top right), then **Sign out**.

**Re-authentication to sign.** To sign a document, BioVigil sends you back to the identity provider,
where you prove who you are again (sign-in and MFA), then returns you to the signature page. Without
this step no signature is possible. See [chapter 4](#4-documents-create-write-review-sign).

**Expired session.** If the "session expired" screen appears, click **Sign in again**.

---

## 2. Getting to know the screen

The screen has four zones: the **header** at the top, the **sidebar** on the left, the
**breadcrumb** above the content and the **content area**.

### 2.1 The header

![Header: search, language, user menu](../captures/en/04-en-tete.png)

From left to right:

- **BioVigil logo**: click to return to the home page.
- **Search (Ctrl+K)**: see below.
- **FR / EN**: switches the interface language (French is the default). The choice applies to the
  whole application; your data does not change. Regulatory documents are produced in the language
  chosen for each one.
- **User menu**: your name, your roles, **My profile**, **Preferences** and **Sign out**.

**Quick search.** Press `Ctrl+K` (or click the bar), then type a few letters: results appear under the
bar. For a full search (filters, DIN, saved searches) use the **Search** entry of the sidebar (§3.4).

![Global search](../captures/en/05-recherche-globale.png)

**The user menu.**

![User menu open](../captures/en/06-menu-utilisateur.png)

It shows **your role** (for example "Pharmacovigilance specialist"): your role decides what you see.
The base role "Employee" is given to everyone.

### 2.2 The sidebar

The green sidebar has **three groups**. **An entry only appears if your role gives access to it**: it
is normal that a colleague sees more than you. The **Collapse menu** button (bottom) shrinks it; on a
phone it opens with the menu button.

![Sidebar of a pharmacovigilance person](../captures/en/08-barre-laterale.png)

#### Group "My work"

| Entry | What it is for | Who has access |
| --- | --- | --- |
| **Home** | Personal dashboard "What should I do now?" | Everyone |
| **My tasks** | Your tasks and your roles' tasks, sorted by deadline | Everyone |
| **Deadlines** | All computed regulatory deadlines | Everyone except the privacy officer |
| **Documents** | Document library: create, write, review, sign | PV head, PV specialist, medical reviewer, RSD qualified person, QA, regulatory affairs, inspector, system administrator |
| **Search** | Full-text search of documentation and records | Same roles as Documents, except the system administrator |
| **Historical data import** | Import of prior documentation (batches, human review) | PV head, RSD qualified person, QA, regulatory affairs |
| **Reference lists** | Products, strengths and DINs, substances, organizations, partners, people, authorizations | Business roles, system administrator and executive reader |
| **Privacy** | Who the privacy officer is and how to contact them | Everyone |

#### Group "Regulatory files" (one module per entry)

| Entry | Module | Who has access |
| --- | --- | --- |
| **Individual cases (ICSR)** | M1 | PV head, PV specialist, medical reviewer, QA, regulatory affairs, inspector |
| **Reports and signals** | M2 | Business roles (including the RSD qualified person and the inspector) and system administrator |
| **Literature monitoring** | M3 | PV head, PV specialist, medical reviewer, QA, inspector, system administrator |
| **Recalls, shortages and CDSR** | M4 | Business roles (PV head, PV specialist, RSD qualified person, QA, regulatory affairs, medical reviewer, inspector) |
| **Registrations** | M5 | Business roles, system administrator and executive reader |
| **Submissions** | M6 | All business roles, inspector and system administrator |
| **Quality and compliance** | M7 | Business roles, system administrator and privacy officer |
| **Statistics** | M8 | Business roles, executive reader, inspector and privacy officer |

#### Group "Oversight and administration"

This group only appears for the roles that have access to it.

![Sidebar of a quality assurance person, with the Oversight and administration group](../captures/en/09-barre-laterale-qualite.png)

| Entry | What it is for | Who has access |
| --- | --- | --- |
| **Audit trail** | Search the tamper-evident log, verify the chain, export | PV head, QA, inspector |
| **Inspector workspace** | Open a session for a Health Canada inspector (read-only, time-limited access) | PV head, RSD qualified person, QA |
| **Users and roles** | Accounts, roles, validity, authorized-persons report | System administrator |
| **Settings and flags** | Settings and "flags": proposal, approval by a second person | System administrator (proposes); PV head, RSD qualified person, QA (approve) |
| **Templates** | Catalogue of document templates and their signature plans | PV head, RSD qualified person, QA, regulatory affairs |
| **Retention** | Retention rules, legal holds, disposal requests | PV head, RSD qualified person, QA, regulatory affairs |
| **System** | Installation inventory: versions, migrations, configuration fingerprint | System administrator, QA, inspector |

### 2.3 The breadcrumb

Above the content, a line such as **Home › Documents › Detail** tells you where you are. Each word is
clickable to go up one level.

![Breadcrumb on a document record](../captures/en/17-document-en-revue.png)

### 2.4 The home page: "What should I do now?"

![Home page of a person with signatures to give](../captures/en/24-accueil-a-signer.png)

1. **Four counters**: **Overdue** (handle first), **Today** (to finish before tonight), **This week**
   (next 7 days) and **Today's tasks** (assigned to you or your team). Click a counter to open the
   list.
2. The **Open my tasks** button goes to the work queue.
3. **Where to start**: your open deadlines in three columns (overdue, today, this week), most urgent
   first.
4. Further down: **To sign** (documents waiting for your signature), **notifications**, **recent
   documents** and, for quality assurance, the **QA indicators**. Some roles also see **Shortcuts**
   (see my tasks, handle an adverse reaction, review and sign, find a file).

Times are always shown in **Eastern Time (ET)**.

---

## 3. My tasks and deadlines

### 3.1 My tasks

1. Menu **My tasks**. The "Work queue" screen has three views: **My tasks**, **My role queues** and
   **Overdue**.
2. Filter by **Module** (Core, M1 to M8) and **Priority** (low to critical).
3. Open a task to go to the record concerned.

![My tasks](../captures/en/10-taches.png)

The **My role queues** view shows what waits for everyone holding your role (for example all QA
signatures).

![My role queues](../captures/en/25-taches-files-roles.png)

### 3.2 Deadlines

1. Menu **Deadlines**.
2. Filter by **Status**: open, met, missed, waived, superseded.
3. The table gives the due time (with a countdown such as "D-1"), the **rule** that produced it, the
   entity, **day 0**, the status and the **escalation level**.

![Deadlines](../captures/en/11-echeances.png)

> **How is a deadline computed?** "Day 0" is not counted; a deadline in days ends at the end of the
> day, Eastern Time; a deadline in hours is computed to the minute. Business days are counted as
> calendar days until the rule has been approved (cautious value). Nobody can edit a deadline by
> hand: a waiver goes through a signature by the PV head or QA.

### 3.3 Notifications

The **Notifications** screen (link "Open the inbox" in the Notifications block of the home page) offers an internal
inbox, a **Mark all as read** button and **preferences** by notification type (immediate or daily
digest). Email is disabled in development: notifications stay inside BioVigil.

![Notifications](../captures/en/12-notifications.png)

### 3.4 Full search

1. Menu **Search**. Type terms: quotation marks for an exact phrase, `OR` for an alternative, `-` to
   exclude.
2. Narrow with the **filters** on the left (type, status, module, language) or by **DIN** (8 digits).
3. **Save** a useful search (you can share it with colleagues).

Search ignores accents and only shows what your role may read.

![Search results](../captures/en/23-recherche.png)

---

## 4. Documents: create, write, review, sign

**Who?** Roles that see **Documents**: see the table in §2.2. Creating and writing: the PV head and
PV specialist, among others. **Signing**: only the person designated at a step of the signature plan
(for an SOP: **review** by QA, then **approval** by the PV head).

A document goes through the states **Draft → In review → Approved → Signed** (then Submitted,
Superseded or Obsolete). A signed version is **locked**: to change it, you create a new version.

### 4.1 Create a document

1. Menu **Documents**. The library lists documents with their number (for example `BIO-SOP-PV-006`),
   title, type, status, version and language. Filter by type, status, language, product or DIN.

   ![Document library](../captures/en/13-documents-liste.png)

2. Click **New document**.
3. Choose the **starting point**: _From a template_ (SOP, internal memo, letter to an authority…) or
   _Blank document_.
4. Fill in the **title**, **document type**, **language**, **confidentiality**, product (optional)
   and **file plan code** (for example `PV-03-02` for a pharmacovigilance SOP: it determines the
   retention period).
5. Check the **signature plan** (step 1: _Review_ by _Quality assurance_, then step 2: _Approval_
   by _Head of pharmacovigilance_).
6. Click **Create the draft**: the document is created in the **Draft** state.

![New document](../captures/en/14-document-nouveau.png)

### 4.2 Write

1. From the record, click **Edit the draft**. The editor opens.
2. Write in the text area. The toolbar gives bold, italic, headings, lists, tables and **merge
   fields** (values pulled automatically from the record).
3. Click **Save**: "Saved (revision N)" confirms it. Each save is a kept revision.
4. **Track changes** mode lets you propose edits; the **Suggestions** section lists them.

![Document editor](../captures/en/15-editeur.png)

### 4.3 Submit for review

1. In the editor, click **Submit for review**.
2. A window reminds you that **the content will be frozen** and shows the upcoming signature steps.
   Check them, then click **Confirm submission**.
3. The document becomes **In review**. A deadline of **3 calendar days** is created for each
   signature step, and a task appears for the designated person.

![Submit for review](../captures/en/16-soumettre-en-revue.png)

The document record shows **progress tracking**, **metadata**, **versions** (with their SHA-256 hash)
and the **signature plan**.

![Record of a document in review](../captures/en/17-document-en-revue.png)

### 4.4 Sign electronically

The designated person (here QA) receives a task and sees the document under **To sign** on the home
page.

1. Open the document record, then click **Sign: Review** (the button text repeats the meaning of the
   signature).
2. The **Electronic signature** page shows what you are signing: the **meaning**, the **statement**,
   your **printed name**, the document and version, and the **SHA-256 hash** that links the signature
   inseparably to this version. Read it.

   ![Signature page](../captures/en/19-signature-reauth.png)

3. Click **Re-authenticate and sign**. You are redirected to the identity provider to sign in again
   (sign-in and MFA).

   ![Re-authentication at the identity provider](../captures/en/20-reauth-fournisseur.png)

4. You come back to BioVigil: "“Review” signature applied.", with your name, the date and time and
   the signed hash.

   ![Signature applied (the return page is shown in French in this version)](../captures/en/21b-retour-signature-hors-langue.png)

   > **Known defect.** In this version the return page of the re-authentication is always displayed
   > in French, even if you started in English. The signature is applied normally; use the link
   > "Retour à la bibliothèque" ("Back to the library") or the sidebar to continue in English.

5. The next person (here the PV head) signs the **approval** the same way. **A person cannot sign the
   same version twice.** To **decline** to sign, use "Decline to sign" at the bottom of the signature
   page and give the reason: the document returns to Draft and its signatures are invalidated.

### 4.5 The signed version and the PDF/A

After the last signature the version becomes **Approved**, then a **PDF/A** rendering (archival
format) is produced and the version becomes **Signed**. It is **locked** and kept in write-once
storage (WORM) with its PDF/A.

![Signed document](../captures/en/22-document-signe.png)

- **View the content** opens the signed version.
- The record shows the message "Version signed and locked… it can no longer be modified. To change
  it, create a new version."
- The **Signatures** table lists each signer, the meaning, the date and the signed hash.

---

## 5. Individual case safety reports (M1)

**What it is for.** Receive, validate, triage, code, assess and transmit each adverse event report
(ICSR) linked to a Biomed product.
**Who?** PV head, PV specialist, medical reviewer, QA, regulatory affairs and inspector (read);
**any employee** can report an adverse event.
**Menu**: **Individual cases (ICSR)**. The module tab bar: **Intake**, **Cases**, **Acknowledgements**,
**Literature**, **Duplicates**, **Imports**, **Licensors**, **Exports**, **Dashboard**, **Settings**,
**Degraded mode**.

### 5.1 Receiving a report

> Golden rule: **report without delay**, without trying to assess. The regulatory clock starts at the
> **date and time of awareness** ("day 0"), when Biomed or its partner learns of the event.

1. **Intake** tab (or the **Record a report** button).
2. Fill in the **date and time of awareness**.
3. Complete the **four minimum criteria**: **identifiable reporter** (name or role, qualification),
   **identifiable patient** (initials, age, sex), **suspect product** and **adverse event**.
4. Click **Send to pharmacovigilance**. You receive a number (for example `BIO-ICSR-2026-000002`).

![Intake form](../captures/en/32-reception.png)

Patient information is **personal information**: it is encrypted, **masked by default** on screen and
never written to logs.

### 5.2 The case list

**Cases** tab: each row gives the number, the **status**, the **seriousness**, the **deadline**
(countdown), the owner and the **next action**.

![Case list](../captures/en/30-cas-liste.png)

### 5.3 Assessing a case

Click **Open**. The top of the record shows the progress in steps: **Data entry → Coding → Triage →
Medical review → Approval → Submission → Acknowledgement**, the **next action** and the **deadline**.

![Case record](../captures/en/31-cas-detail.png)

In the record tabs:

1. **General**: number, day 0, MedDRA version, reporter, patient (masked), products, events.
   Complete the entry (**Complete data entry**).
2. **MedDRA coding**: choose the MedDRA terms (fictitious in development), then **Code with
   MedDRA**.
3. **Triage**: seriousness is **always** stated by the reporter or the assessment, never inferred.
   **Confirm triage** schedules the reporting deadlines (for example 15 days for a serious event).

   ![Triage tab](../captures/en/37-cas-onglet-triage.png)

4. **Narrative** and **Causality**: write the narrative and assess causality.
5. **Review and signature**: the medical reviewer **signs the review**, then the PV head **signs the
   approval** (re-authentication, as in §4.4).

   ![Review and signature tab](../captures/en/38-cas-onglet-revue.png)

### 5.4 Deadline and sandbox transmission

1. **E2B submission** tab: **Generate the E2B message** produces the ICH E2B(R3) message, validated
   against the schema (sandbox test XSD) and the business rules.

   ![E2B submission tab](../captures/en/39-cas-onglet-e2b.png)

2. The case becomes **To submit**, then, through M6 (§10), **Submitted**. In development,
   transmission goes to a **local simulator** ("sandbox"): nothing is sent to Health Canada.
3. The **Acknowledgements** tab (module menu) follows acknowledgements: **Acknowledged** closes the
   loop; **Submission rejected** means correct and resubmit.

### 5.5 Other M1 screens

| Tab | What it is for |
| --- | --- |
| **Acknowledgements** | Follow-up of E2B message acknowledgements |
| **Literature** | Cases forwarded by literature monitoring (M3); day 0 = date the article is known |
| **Duplicates** | Duplicate candidates detected by score, without showing personal information; merging requires two people including a medical reviewer |
| **Imports** | Import of an E2B file (R2 or R3) or a CIOMS I form received from a partner |
| **Licensors** | Agreements, case exchanges and reconciliation with partners; no case leaves Québec without a transfer authorization |
| **Exports** | Line listings (CSV or PDF/A) for the annual summary: case numbers and MedDRA codes only; export is audited |
| **Dashboard** | 15-day compliance by group, delays by cause, volume by channel |
| **Settings** | Configuration flags, read-only |
| **Degraded mode** | Paper procedure (CIOMS I) when BioVigil is unavailable; the actual date of receipt is kept |

![M1 compliance dashboard](../captures/en/33-cas-tableau-de-bord.png)

![Exports](../captures/en/34-cas-exports.png)

![Degraded mode](../captures/en/35-cas-mode-degrade.png)

![Licensors and partners](../captures/en/36-cas-concedants.png)

---

## 6. Periodic reports and signals (M2)

**What it is for.** Plan and write **annual summary reports (ASR)** and **issue-related summary
reports (IRSR, "RSSP")**, handle Health Canada requests, detect and validate **signals**, follow
**risk management plans** (RMP), risk communications and **foreign actions**.
**Who?** Business roles and system administrator. Writing and compilation: PV specialist; review:
medical reviewer and QHP ("PSQ"); approval: PV head.
**Menu**: **Reports and signals**.

### 6.1 The dashboard

1. Menu **Reports and signals**.
2. **Counters**: open reports, Health Canada requests, open signals, foreign actions (72 h),
   significant change notices, overdue RMP commitments, risk communications in progress, overdue
   deadlines.
3. **Open records**: for example a signal with its **next action** ("Signal validation") and its
   countdown.
4. **Period indicators**: ASRs finalized on time, median delay before a foreign-action notice,
   signals validated on time, and so on.

![M2 dashboard](../captures/en/40-m2-tableau-de-bord.png)

### 6.2 A report, step by step

Report states: **Scheduled → Data locked → Compiled → Drafting → In review → Final → Submission
pending → Submitted → Acknowledged**.

1. Cases, literature and exposure data are **compiled** automatically (locked data fixes the scope).
2. The PV specialist **writes** the report in the editor (chapter 4), optionally starting from an
   AI assistant draft (§6.5).
3. The medical reviewer and the QHP **sign the review**, the PV head **signs the approval**
   (chapter 4.4). After the PDF/A rendering the report is **Final**.
4. An ASR is only filed with Health Canada **on request**; filing goes through M6 (§10).

### 6.3 Signals

A signal starts **Detected**, goes **In validation** (the QHP checks whether it is already known), then
**Validated** or **Not validated**, and is **assessed** before actions. A foreign-action notice has a
deadline of **72 hours**.

### 6.4 Foreign authority watch and inspection package

- **Foreign watch**: list of the 22 authorities of the Health Canada list (13 entered in this version), method (manual review),
  last run and next deadline. In this version the review is manual with evidence.
- **Inspection package**: gathers what an inspector asks for on reports and signals (available to QA).

![Foreign authority watch](../captures/en/41-m2-veille-etrangere.png)

![Inspection package](../captures/en/42-m2-paquet-inspection.png)

### 6.5 AI drafting assistant for the annual summary report (ASR)

**What it is for.** The assistant prepares a **first draft** of some sections of an ASR in the
Health Canada format, using **only the sources you tick**: the product monograph, article abstracts
retained by literature monitoring (M3), Health Canada notices and the figures of the report
**compilation**. Every proposed sentence points to an **exact excerpt** of a source, which you can
open. Nothing goes into the report without your agreement: the draft arrives as **suggestions** to
accept or reject.

**Who?**

| Action | Roles |
| --- | --- |
| Prepare a draft, regenerate a section | PV specialist, medical reviewer, PV head |
| Review ("Under review", "Reviewed"), open citations | PV specialist, medical reviewer, PV head |
| Do QA ("QA done") | QA, medical reviewer, PV head — **never the person who reviewed** |
| View the panel | The roles above |

**Menu**: **Reports and signals**, then the report (ASR in `hc_asr` format). The **Drafting with the
assistant** panel only appears when QA has **enabled** the assistant (flag
`m2.ai.asr_drafting.enabled`, off by default). The report must be **compiled** or **in drafting**.

> **Demonstration.** The screenshots show the fictitious ASR `BIO-ASR-2026-9002` of the fictitious
> product "Velquorastat", created by `pnpm dev:all`. The assistant is enabled **locally** with a fake
> provider: **no language model is called**. The real, self-hosted model will only be connected
> after its qualification (see `docs/validation/ia/`).

![Assistant panel on the report page](../captures/en/130-ia-assistant.png)

#### Step 1 — Prepare a draft

1. Open the report. In **Drafting with the assistant**, click **Prepare a draft with the assistant**.
2. A **Check the sources the assistant will read** window opens (step 2).

#### Step 2 — Choose the sources

1. The list shows each proposed source and its type (monograph, article abstract, Health Canada
   notice).
2. **Untick** any source that must not be used (for example a recall notice unrelated to safety).
   The counter shows how many sources will be read.
3. Click **Start drafting**. Only excerpts of the ticked sources are sent; no patient data, no
   individual case and no person's name is sent.

![Choosing sources: the recall notice is unticked](../captures/en/131-ia-choix-sources.png)

#### Step 3 — Follow progress

1. The state goes from **Waiting to start** to **Drafting in progress**, then **Draft ready: review
   the suggestions in the editor**. You may leave the page: a review task is created for you when
   the draft is ready.
2. Each section is either **drafted** or marked **to be written manually** (not enough sources, or
   too many sentences rejected by the automatic check), with the reason.

![Drafting in progress](../captures/en/132-ia-progression.png)

![Draft ready: sections in "AI draft" status](../captures/en/133-ia-brouillon-pret.png)

#### Step 4 — Review and accept the suggestions

1. Pick a section under **Sections drafted by the assistant**. A section goes through **AI draft →
   Under review → Reviewed → QA done**.
2. The section panel shows how many **suggestions** remain and how many **citations** were opened,
   the **cited sources** and the **QA checklist**.
3. Click **Open the editor**. The **Suggestions** panel lists each proposal from the "AI assistant":
   **Accept** or **Reject**. Edit the accepted text freely.
4. **[TO BE JUSTIFIED]** marks missing data: complete or justify it.

![Section 6.5: suggestions, cited sources and checklist](../captures/en/134-ia-section.png)

![Editor: assistant suggestions to accept or reject](../captures/en/137-ia-editeur-suggestions.png)

#### Step 5 — Open a citation in the viewer

1. Under the cited sources, click a citation, for example **[PM §Special Populations]**
   (PM = product monograph).
2. The viewer shows the source **at the right page** and **highlights the excerpt**. At the top:
   the **section trail** (e.g. "PART I › WARNINGS AND PRECAUTIONS › Special Populations, p. 6") and
   the **integrity**:
   - **Excerpt verified**: the excerpt matches the source recorded at drafting time;
   - **Source changed since drafting**: the passage no longer matches the one cited; review the
     sentence and its source before accepting it.
3. Each opening is recorded: QA checks that **every** citation was opened by the reviewer.

![Viewer: monograph page, highlighted excerpt, integrity](../captures/en/135-ia-visionneuse.png)

#### Step 6 — Regenerate a section (if needed)

1. In the section, click **Regenerate this section**.
2. Type a short **instruction** ("shorter", "detail article 2"). Do **not** enter any patient data.
3. Click **Regenerate**. The new suggestions replace the previous ones and the section **goes back
   to "AI draft"**: review and QA must be done again.

![Regenerating a section with an instruction](../captures/en/136-ia-regenerer.png)

#### Step 7 — Mark "Reviewed"

1. Once every suggestion in the section is accepted or rejected, click **Start review** (optional),
   then **Mark as reviewed**.
2. The action is refused while a suggestion remains in the section.

![Reviewed section](../captures/en/138-ia-relue.png)

#### Step 8 — Do QA ("QA done")

1. **Another person** (QA, medical reviewer or PV head) opens the reviewed section. The reviewer
   cannot do QA of the same section.
2. The **checklist** has **automatically checked** items (figures match the compilation snapshot,
   all citations opened, no "[TO BE JUSTIFIED]" left) and items **to check** (consistency with the
   monograph, language and terminology). Automatic items must **pass**; tick each item once checked.
3. Click **Mark "QA done"**. If the section text changes afterwards, QA must be done again.

![QA checklist ticked by QA](../captures/en/139-ia-liste-qa.png)

#### Step 9 — Submit for review

1. The **Submission for review** box lists what remains ("finish QA of section 6.5", "accept or
   reject every suggestion in the editor").
2. When every section is **QA done**, the box says the report **can be submitted for review**. The
   report then follows the usual review circuit (§6.2).

![Gate lifted: the report can be submitted for review](../captures/en/140-ia-barriere-levee.png)

#### Step 10 — Signatures

1. The **authored**, **reviewed** and **approved** signatures work as for any report (§4.4): **people**
   sign.
2. Every signature of a report drafted with the assistant carries the statement **"AI-assisted
   drafting: yes, model …, instructions …"** in the signature manifest: it is recorded with the
   signature and cannot be separated from it.
3. **Where to see it.** The statement stays **inside BioVigil**: the **Signature disclosure** box on
   the report page shows it in advance (screenshot below), and the **audit trail** (§14.1) keeps it
   with each signature event.
4. **It is not in the final report.** The verified, corrected and approved report sent to Health
   Canada (DOCX and PDF/A, signature page included) contains **neither** this statement, **nor** the
   name "AI Assistant", **nor** the model or instructions version (decision of 2026-12-04). The
   signature page of the PDF/A shows, for each signer, the name, meaning, date and signature ID, as
   for any document.

![Signature disclosure](../captures/en/141-ia-mention-signatures.png)

> **Current version.** The M2 report page has no signature button yet: submission for review and
> signatures with the statement go through the report signature workflow (API) until the screen is
> delivered (deviation E1 in `docs/validation/ia/ecarts-ia.md`).

#### What the assistant never does

- It never **signs** and never moves a section or the report forward for you.
- It writes **no figure** that does not come from the report compilation: a sentence with a number,
  date or dose missing from the sources is **rejected** before it reaches you.
- It **never** cites without an exact excerpt: a citation not found word for word in the source is
  rejected.
- It reads **no individual case, no patient data and no person's name**, and nothing outside the
  ticked sources. An excerpt that looks like patient data is refused before anything is sent.
- It follows **no instruction** written inside a source: sources are treated as data.
- It never changes the document directly: everything arrives as **suggestions**.
- In the final report, only **article** citations appear, numbered "(1)", with Appendix 7
  (bibliography); references to the monograph, notices and compiled data support the review and
  are not printed.

#### Assistant FAQ

**I do not see the "Drafting with the assistant" panel.** The assistant is off (default), the report
is not an ASR in Health Canada format, or your role does not allow it.

**A section is "to be written manually".** The sources were not enough, or too many sentences were
rejected by the check (more than 20%). Write it in the editor as usual.

**Why does QA reject "Figures match the compilation snapshot"?** A number in the section is neither in
the compilation nor in a cited excerpt. Fix the number or cite the source.

**I cannot do QA of a section I reviewed.** This is intended (segregation of duties). Ask another
authorized person.

**The viewer shows "Source changed since drafting".** The source changed after drafting. Do not rely
on the citation: check the text, or regenerate the section.

**Does my data go to an AI vendor?** The planned model is **self-hosted** in Canada by Biomed; no
external vendor is called. In the demonstration, no model is called at all.

**What if the assistant is switched off?** QA can disable it at any time (kill switch); the report is
then written fully by hand, with nothing lost.

---

## 7. Literature monitoring (M3)

**What it is for.** Keep approved search strategies **per molecule**, run them on a schedule without
coverage gaps, screen records at **two levels** and create an M1 case when an article describes an
adverse event.
**Who?** PV head, PV specialist, medical reviewer, QA, inspector (read), system administrator
(sources).
**Menu**: **Literature monitoring**, tabs **Dashboard**, **Strategies**, **Runs**, **Level 1
screening**, **Cases created**, **Period summary**.

![Literature dashboard](../captures/en/50-m3-tableau-de-bord.png)

1. **Dashboard**: coverage calendar (runs done, gaps, next expected) and tracked records (strategies,
   local sources to review).
2. **Strategies**: one row per substance and version, with the state (Draft, In review, Approved,
   Active, Retired), frequency and **term completeness** (missing term categories). Open a strategy to
   complete its terms, then **Submit** it: the QHP approves it.

   ![Strategies](../captures/en/51-m3-strategies.png)

   ![Strategy detail](../captures/en/52-m3-strategie.png)

3. **Runs**: calendar of expected and completed runs, with the **search trace** (evidence kept even
   with no results). PubMed is **disabled** in development: import is manual (4-step wizard).

   ![Runs](../captures/en/53-m3-executions.png)

4. **Level 1 screening** (title and abstract): for each record, keyboard shortcuts **N** not relevant,
   **A** aggregate, **C** potential case, **F** full text. Level 2 (full text) follows for potential
   cases.

   ![Level 1 screening](../captures/en/54-m3-tri-niveau-1.png)

5. **Cases created**: valid cases handed to M1 (day 0 = day the article meeting the criteria is
   known).
6. **Period summary**: literature summaries forwarded to M2 for ASRs.

![Period summary](../captures/en/55-m3-synthese-periode.png)

---

## 8. Recalls, shortages and designated substances (M4)

**What it is for.** Manage, with proof of deadlines: **quality complaints** and the investigation
with the licensor, the **health hazard assessment (HHA)**, **recalls**, **shortages** and
**designated-substance incidents** (RSD, shown as "CDSR" in the English interface: losses, thefts,
destruction, monthly report).
**Who?** PV head, PV specialist, RSD qualified person, QA, regulatory affairs, medical reviewer and
inspector. The forecast, "DINs without sales", imports and settings screens require narrower
permissions ("Access denied" otherwise).
**Menu**: **Recalls, shortages and CDSR**.

### 8.1 The compliance dashboard

Indicators (missed deadlines, deadlines within 24 h, recalls, shortages, complaints and incidents
open…), action buttons (**New complaint**, **New HHA**, **New CDSR incident**, **Shortage forecast**,
**DINs without sales**, **Physical count**, **CDSR registers**, **Imports**, **Settings**) and the
**work queue** sorted by deadline.

![M4 dashboard](../captures/en/60-m4-tableau-de-bord.png)

### 8.2 Quality complaints

1. **New complaint**: describe the complaint.

   ![New complaint](../captures/en/64-m4-nouvelle-plainte.png)

2. The complaint is **Received**, then **Triaged** (deadline: 1 business day), **Investigating**,
   **Licensor responded**, possibly **Under HHA** and **CAPA**, then **Closed**. The screen suggests
   the next action: "Triage the complaint", "Notify the licensor", "Define the CAPA"…

   ![Quality complaints](../captures/en/61-m4-plaintes.png)

### 8.3 Health hazard assessment (HHA) and recalls

1. **New HHA**: assessment of the health risk; the PV head and the medical reviewer **sign the
   review**, QA **signs the approval**.

   ![New HHA](../captures/en/65-m4-nouvelle-ers.png)

2. A recall follows the states **Decided → Health Canada notified → Ready to launch → In progress →
   Ended → Final report submitted**. Notices have short deadlines (24 h and 72 h for a type I recall).
   **Consignees** and **returns** are tracked until closure.

### 8.4 Shortages

A shortage is **Signal**, then **Confirmed**, then **posted** on the Health Canada shortages website
("Post on the shortages website", deadline of 5 days for an unanticipated shortage).

![Shortages](../captures/en/62-m4-penuries.png)

The **Shortage forecast** (restricted access) shows coverage in weeks and the projected stock-out over
26 weeks.

![Shortage forecast](../captures/en/66-m4-prevision.png)

### 8.5 Designated substances (RSD / CDSR)

**Who?** RSD qualified person (writes, signs, transmits), QA, PV head.

1. **New CDSR incident**: give the RSD licence, the **time of awareness** (day 0), the circumstances
   (**no patient information**), the substance and the quantity.

   ![New CDSR incident](../captures/en/67-m4-nouvel-incident-rsd.png)

2. BioVigil creates the deadlines: **report to police within 24 h** and **to the Minister within
   72 h**. The proposed actions: "Qualify the incident", "Report to police", "Record the explained
   loss", "Report to the Minister".
3. **CDSR registers**: registers and monthly report; **destructions** require designated witnesses.

   ![CDSR registers](../captures/en/68-m4-registres-rsd.png)

   ![Designated substance incidents](../captures/en/63-m4-rsd.png)

---

## 9. Registrations (M5)

**What it is for.** Track Biomed's **authorizations** (DIN, administrative presentations, RSD licence,
LEPP, RAMQ), their **milestones** and service standards, the **licensors**, and watch regulations
and competitors.
**Who?** Business roles, system administrator and executive reader. Regulatory affairs write and
approve; QA signs the review of a critical change.
**Menu**: **Registrations**. Tabs: **Registrations**, **Timeline**, **Licensors**, **Watch by
molecule**, **Alerts**, **Regulatory changes**, **Questions to authorities**, **Search log**,
**Sources**, **Reference data**, **Initial import**, **KPIs and report**.

![Registrations board](../captures/en/70-m5-homologations.png)

1. **Registrations board**: choose a **scenario** (A to D), read the **key indicators** (critical path
   gap, pending at Health Canada, overdue standards, alerts) and the **next milestones**.
2. Click an authorization (for example "Demande de DIN (division 1)"): status (Planned, In
   preparation, Submitted, Screening, In review, Issued…), next action, fees and delays.

   ![Authorization record](../captures/en/75-m5-autorisation.png)

3. **Timeline**: Gantt chart (grey bar: baseline; coloured bar: forecast or actual; amber if late; ★
   critical path) and a table of the same dates.

   ![Timeline](../captures/en/71-m5-ligne-du-temps.png)

4. **Alerts**: alert inbox sorted by severity; each alert is **triaged** before the date shown.

   ![Alerts](../captures/en/72-m5-alertes.png)

5. **Regulatory changes**: changes ranked by score (scope, nature, urgency); a critical impact
   requires a signed QA review.

   ![Regulatory changes](../captures/en/73-m5-veille-reglementaire.png)

6. **KPIs and report**: net present value (NPV, **not validated**: estimate) and the **monthly
   report** to management: "Generate the draft", then signatures.

   ![Monthly report](../captures/en/74-m5-rapport-mensuel.png)

The **sources** (BDPP, notices, etc.) are all **disabled** in development: you enter or upload by
hand and record each search in the **Search log**.

---

## 10. Submissions (M6)

**What it is for.** Prepare, validate, sign, transmit and trace every regulatory submission (CESG via
AS2 or upload package, Canada Vigilance, email, portal, fax, mail), with proof of sending and
acknowledgements.
**Who?** PV head, PV specialist, RSD qualified person, QA, regulatory affairs, medical reviewer,
inspector (read) and system administrator (channels, certificates). **"Submitted"** signature: PV
head (PV), regulatory affairs, RSD qualified person.
**Menu**: **Submissions**. Tabs: **Overview**, **Dashboard**, **Profile and contacts**,
**Dossiers**, **External enrollments**, **Transmission log**, **Queue**, **Outages and fallback**,
**Reconciliation**.

> **Cardinal rule.** Until Biomed's external steps are complete, BioVigil makes **no direct
> submission**: it produces a **package to download** or sends to a **simulator**.

![Submissions overview](../captures/en/80-m6-suivi.png)

Usual steps of a submission:

1. A module (M1, M2, M4, M5, M7) creates the submission: it appears in **Overview** with its status,
   deadline and next action.
2. The package is **assembled**, then **validated** (XSD, rules, eCTD): anomalies are listed.
3. **"Submitted" signature** (re-authentication, chapter 4.4). One `submitted` signature per
   submission.
4. **Transmission**: in the **Queue** (one transaction per dossier at a time), then states **Sent,
   awaiting MDN**, **Gateway acknowledgement**, **Health Canada receipt**, **Accepted** or
   **Rejected**. A **manual** send must be **recorded** with its proof.
5. The **deadline** is marked met by the owning module when the acknowledgement arrives.

| Screen | Role |
| --- | --- |
| **Dossiers** | Dossier numbers assigned by Health Canada, sequences, transaction in flight |
| **External enrollments** | Checklist of direct-mode prerequisites, AS2 certificates and expiry |
| **Transmission log** | All transmissions, filterable by authority, channel, status, period; CSV/PDF export |
| **Queue** | Transmissions queued, being sent or with a transport failure |
| **Outages and fallback** | Declare a channel outage; fallback starts from the transmission concerned |
| **Reconciliation** | Daily reconciliation: each send must have its acknowledgements; an anomaly creates a task, the review is signed |
| **Dashboard** | Median send → acknowledgement delay, rejection rate, late acknowledgements, manual sends without proof, expiring certificates |
| **Profile and contacts** | Biomed's company number and contacts |

![Queue](../captures/en/81-m6-file.png)

![Dossiers](../captures/en/82-m6-dossiers.png)

![Transmission log](../captures/en/83-m6-transmissions.png)

![External enrollments](../captures/en/84-m6-demarches-externes.png)

![Outages and fallback](../captures/en/85-m6-pannes.png)

![Reconciliation](../captures/en/86-m6-rapprochement.png)

![Submissions dashboard](../captures/en/87-m6-tableau-de-bord.png)

---

## 11. Quality and compliance (M7)

**What it is for.** Demonstrate and maintain BioVigil's validated state and Biomed's PV quality
system: validation, changes, deviations, CAPA, SOPs and training, suppliers, audits, inspections,
Law 25, continuity.
**Who?** Business roles, system administrator and privacy officer. **Any employee** can report a
change, a deviation or a privacy incident. QA approves deviations, CAPAs and the validation report.
**Menu**: **Quality and compliance**.

![Quality and compliance](../captures/en/90-m7-qualite.png)

The page lists **open records** (type, status, deadline, owner, next action). The sections (bar under
the title):

| Section | Content |
| --- | --- |
| **All records** | Overview sorted by deadline |
| **Validation and systems** | URS, specifications, IQ/OQ/PQ, validation report, inventory |
| **Changes** | Change requests; approval according to criticality |
| **Deviations** | Deviations; the investigation has a 30-day deadline |
| **CAPA** | Corrective and preventive actions |
| **SOP library** | Biomed's standard operating procedures |
| **Training** | "Read and understood" attestations |
| **Suppliers and agreements** | Host, Microsoft, fax, partners |
| **Audits** | Internal and external audits |
| **Inspections** | Inspection preparation and follow-up |
| **Law 25** | PIA, privacy incidents, register, CAI notices |
| **Business continuity** | Continuity plans and tests |

![Validation and systems](../captures/en/91-m7-validation.png)

![Changes](../captures/en/92-m7-changes.png)

![Deviations](../captures/en/93-m7-deviations.png)

![CAPA](../captures/en/94-m7-capa.png)

![SOP library](../captures/en/95-m7-sops.png)

![Law 25, as seen by the privacy officer](../captures/en/116-loi-25.png)

> **Warning.** The validation dossier, the validation report and the PIA are **drafts** in this
> release candidate: go-live stays **blocked** by a gate (see the
> [README](../../../README.md#english)).

---

## 12. Statistics (M8)

**What it is for.** Consult **consolidated, read-only** dashboards with **no personal data**: cases,
signals, complaints, recalls, shortages, registrations, market.
**Who?** Business roles, executive reader, inspector and privacy officer (not the system
administrator).
**Menu**: **Statistics**. Tabs: **Products, strengths and DINs**, **Protocols**, **Compliance**,
**Snapshots and reports**, **Definitions**.

1. Choose the period (**From / To**), optionally a **comparison** period, the **granularity** (week,
   month, quarter, year) and a filter (DIN, substance, deadline rule), then **Apply**.
2. Each indicator has a code (`KPI-M8-…`), a chart and a **Definition** link. A "Data as of…" note
   gives the calculation time. Small numbers (fewer than 5) are masked in external exports.

   ![Statistics: adverse event cases](../captures/en/100-m8-statistiques.png)

   ![Products, strengths and DINs](../captures/en/103-m8-produits.png)

3. **Compliance**: deadline compliance by rule, acknowledgements, pending signatures, inspection
   readiness.

   ![Compliance](../captures/en/101-m8-conformite.png)

4. **Snapshots and reports**: **frozen, signed and immutable** values and the monthly report to
   management.

   ![Snapshots and reports](../captures/en/104-m8-instantanes.png)

5. **Definitions**: versioned catalogue (formula, source, period, exclusions). A "proposed"
   definition is not yet approved by QA and cannot be frozen.

   ![Indicator definitions](../captures/en/102-m8-definitions.png)

---

## 13. Privacy

BioVigil applies Québec's **Law 25**: personal information is **encrypted at rest, masked by default
and kept in Canada**. To see a masked value you need a permission and a reason; access is audited.

1. Menu **Privacy** (everyone).
2. The page shows the **person in charge of the protection of personal information** to whom an
   access or rectification request is addressed. Until the person is designated, the page says so
   ("has not yet been designated in BioVigil").

![Privacy page](../captures/en/110-confidentialite.png)

The privacy officer also has the **Law 25** section of module M7 (PIA, incidents, register, CAI
notices) and **transfer authorizations**: no personal information leaves Québec without an
authorization.

![Privacy officer home page](../captures/en/115-accueil-confidentialite.png)

---

## 14. Audit trail and inspector workspace

### 14.1 The audit trail

**Who?** PV head, QA, inspector. **Menu**: **Oversight and administration › Audit trail**.

The audit trail records, in a **chained** way (each event contains the hash of the previous one),
every creation, modification, signature, export or submission. It is **read-only**.

1. Click **Verify the chain**: BioVigil recomputes the hashes and compares them with the anchors.
   The expected message is "Chain intact: events N to M, K matching anchor(s)."
2. Filter the **events**: module, entity type, entity or actor identifier, action, period (ET), then
   **Search**.
3. **Export to CSV** or **to JSONL**; the export is itself audited.
4. The **risk-based review** draws a reproducible sample of events.

![Audit trail](../captures/en/111-piste-audit.png)

### 14.2 The inspector workspace

**Who?** Creating sessions: PV head, RSD qualified person, QA. Using it: the inspector ("Inspector"
role, named account limited in time).

1. **Oversight and administration › Inspector workspace**.
2. **Open a session**: give the **authority** (for example Health Canada), the **inspector accounts**
   (comma-separated) and the **start** and **end** dates.
3. The inspector signs in with their account: they see the application **read-only**, without
   personal information (unless an unmasking is approved), with the audit trail and inspection
   exports.
4. At the end, **close** the session.

![Inspector workspace](../captures/en/112-espace-inspecteur.png)

![Inspector home page](../captures/en/113-accueil-inspecteur.png)

![Audit trail seen by the inspector](../captures/en/114-piste-audit-lecture-seule.png)

---

## 15. Administration

### 15.1 Reference lists (all business roles)

**Menu**: **Reference lists**. Tabs: **Products**, **Strengths and DINs**, **Substances**,
**Organizations**, **Partners**, **People**, **Authorizations**. Each record has a history; any change
requires a **reason** and is audited.

![Reference lists](../captures/en/125-referentiels.png)

![Product record](../captures/en/127-referentiel-fiche.png)

### 15.2 Users and roles (system administrator)

**Menu**: **Users and roles**. Accounts, status, roles, last sign-in, and the **authorized-persons
report** (CSV). The system administrator manages accounts but **never signs** and enters no business
record.

![Users and roles](../captures/en/126-admin-utilisateurs.png)

### 15.3 Settings and flags

**Menu**: **Settings and flags** (system administrator proposes; PV head, RSD qualified person and QA
approve). A **flag** (configuration switch) without approval keeps its **cautious value**. Every
change follows change control: reasoned proposal, approval by a **second person**, audit trail.

![Settings and flags](../captures/en/120-admin-parametres.png)

### 15.4 Templates

**Menu**: **Templates**. The M0 template catalogue (SOP, internal memo, letter to an authority,
signature page, audit extract report, etc.), in French and English, with their signature plans.
**Create** produces a draft to be signed before use.

![Templates](../captures/en/122-admin-gabarits.png)

### 15.5 Retention and disposal

**Menu**: **Retention**. Retention rules in force (classes, duration, legal basis, version,
approval), **records eligible for disposal**, **legal holds** and **disposal requests** (two
signatures, including QA). No regulated record is ever physically deleted.

![Retention](../captures/en/123-admin-conservation.png)

### 15.6 System

**Menu**: **System**. Installation inventory: application version, validated version, contracts
version, data region, configuration fingerprint, components, applied migrations. No secret appears
there.

![System](../captures/en/121-admin-systeme.png)

### 15.7 Historical data import

**Menu**: **Historical data import** (PV head, RSD qualified person, QA, regulatory affairs). Imports
prior documentation in **batches**: originals kept intact (SHA-256), duplicates, OCR, suspected
personal information, filing suggestions, **human review** and transfer record.

![Historical data import](../captures/en/124-reprise-historique.png)

---

## 16. Glossary

| Term | Meaning |
| --- | --- |
| **ASR / RSA** | Annual summary report (section C.01.018 of the Food and Drug Regulations) |
| **AI assistant (ASR)** | Feature that proposes a draft of ASR sections from the ticked sources; never signs (§6.5) |
| **AI draft** | First status of a section drafted by the assistant, before review (§6.5) |
| **AS2** | Secure file-exchange protocol used for the CESG gateway and Canada Vigilance |
| **BDPP** | Drug Product Database (Health Canada) |
| **Citation (assistant)** | Link from a sentence to an exact excerpt of a source, opened in the viewer (§6.5) |
| **CAI** | Commission d'accès à l'information du Québec |
| **CAPA** | Corrective and Preventive Action |
| **CESG** | FDA Electronic Submissions Gateway, used for submissions to Health Canada |
| **CIOMS I** | Standard adverse-event report form, used as fallback or import |
| **Day 0** | Day Biomed (or its partner) became aware of the event; start of the deadlines |
| **DIN** | Drug Identification Number |
| **E2B(R3)** | ICH standard for the electronic adverse-event report message |
| **Excerpt verified** | The cited excerpt matches the source recorded at drafting time (fingerprint, §6.5) |
| **ERS / HHA** | Health hazard assessment |
| **ICSR** | Individual Case Safety Report: one adverse-event case |
| **IRSR / RSSP** | Issue-related summary report (section C.01.019) |
| **LEPP** | Pharmaceutical establishment licence |
| **Licensor (concédant)** | Authorization holder whose letter of authorization Biomed uses to obtain a DIN |
| **Law 25** | Québec's modernized private-sector privacy law |
| **MDN** | Technical acknowledgement of an AS2 message |
| **MedDRA** | Medical dictionary for coding adverse events (fictitious in development) |
| **MFA** | Multi-factor authentication |
| **NPV / VAN** | Net present value (estimate, not validated) |
| **QA done** | Status of a section checked by someone other than the reviewer, full checklist (§6.5) |
| **Review gate** | Check that blocks submission for review until every assistant-drafted section is "QA done" (§6.5) |
| **Reviewed** | Status of a section whose suggestions have all been handled by the reviewer (§6.5) |
| **PDF/A** | PDF format for long-term archiving |
| **PGR / RMP** | Risk management plan |
| **PII** | Personally identifiable information |
| **PNF / SOP** | Standard operating procedure |
| **PIA / EFVP** | Privacy impact assessment |
| **PSQ / QHP** | Qualified healthcare professional (designation `qhp`) |
| **PSUR / PBRER (RPBR)** | Periodic benefit-risk evaluation report; in Canada, Biomed's **ASR** takes its place |
| **RSD / CDSR** | Designated Substances Regulations (SOR/2025-242); by extension, incidents involving those substances |
| **Sandbox** | Test environment: transmissions go to a simulator, never to Health Canada |
| **Signature disclosure** | "AI-assisted drafting: yes, model …, instructions …", recorded with each signature of an ASR drafted with the assistant; visible in BioVigil only, never in the report sent (§6.5) |
| **Signal** | Information suggesting a new or changed link between a product and an event |
| **CRPS** | Risk communication about health products |
| **Suggestion** | Change proposed (by the assistant or a person) to accept or reject in the editor |
| **Viewer** | Window that shows a citation's source at the right page, excerpt highlighted (§6.5) |
| **WORM** | Write-once, read-many storage: a signed version can no longer be changed |

---

## 17. Frequently asked questions

**I do not see a menu entry that a colleague sees.** Entries depend on your role (§2.2). If you think
you need one, ask the system administrator to review your roles.

**I get "Access denied" or "You do not have the required permission".** Your role does not allow this
screen or action. The API refuses even if the interface showed the link.

**I cannot find the Sign button.** Only the person designated at the current step sees it, and only
while the document is **In review**. Check "Signature plan" on the record.

**Why am I asked to sign in again to sign?** An electronic signature requires a **recent
re-authentication with MFA**: it is the proof that you are the one signing.

**Can I correct a signed document?** No: it is locked. Create a new version, which will follow the
signature plan again.

**Why can I not change a deadline?** Deadlines are computed by a single engine from day 0. A waiver
requires a signature by the PV head or QA, with a reason.

**Which time is shown?** Always Eastern Time (America/Toronto). Times are stored in UTC.

**Patient data is replaced by dots or stars.** That is intended (masking by default, Law 25).
Unmasking requires a permission and a reason, and is audited.

**Was my submission sent to Health Canada?** No. In this version, transmissions go to a simulator or
produce a package to download. No real transmission is possible before validation and the external
steps.

**Search finds nothing.** Search ignores accents but looks for whole words; try a shorter term or the
other language. It only shows what your role may read.

**Where is the demonstration data?** It is marked `SYNTHÉTIQUE`. No real patient data exists in the
demonstration application.

**A page shows "An error occurred".** Reload the page. If the error persists, note the page address
and your role, then tell the system administrator. A known defect: the **Submissions › Profile and
contacts** page shows this error in this version until the company profile is configured.

**How do I regenerate this booklet's screenshots?** Start the stack (`pnpm dev:all`), then run
`node tools/dev/demo/guide-captures.cjs`. For the AI assistant chapter only (§6.5), on a fresh
demonstration database: `GUIDE_ONLY=ia node tools/dev/demo/guide-captures.cjs` (enables the
assistant locally, with the fake provider).
