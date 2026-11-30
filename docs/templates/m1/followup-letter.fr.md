# Gabarit de lettre de suivi (FR)

Rendu par `apps/api/src/m1-icsr/followup/letters.ts` (`renderFollowUpLetter`). Aucune PII dans le
texte : seuls la référence du dossier (`{{caseNumber}}`), le numéro de la demande (`{{attemptNo}}`) et
les questions du catalogue (`FOLLOW_UP_QUESTIONS`) sont insérés.

Gabarits : `standard` (Demande de renseignements complémentaires), `pregnancy` (Suivi d'une
exposition pendant la grossesse), `death` (Demande de renseignements sur un effet indésirable
d'issue fatale).

> Référence du dossier : {{caseNumber}} (demande n° {{attemptNo}})
>
> Madame, Monsieur, nous donnons suite à votre déclaration d'un effet indésirable lié à un produit de
> Biomed. Afin de compléter le dossier, nous vous serions reconnaissants de répondre aux questions
> suivantes : {{questions}}
>
> Vos réponses sont traitées de façon confidentielle, conformément à la Loi 25 et à la LPRPDE.
