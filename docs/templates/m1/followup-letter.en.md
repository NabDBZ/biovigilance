# Follow-up letter template (EN)

Rendered by `apps/api/src/m1-icsr/followup/letters.ts` (`renderFollowUpLetter`). No PII in the text:
only the file reference (`{{caseNumber}}`), the request number (`{{attemptNo}}`) and the catalogue
questions (`FOLLOW_UP_QUESTIONS`) are inserted.

Templates: `standard` (Request for additional information), `pregnancy` (Follow-up of an exposure
during pregnancy), `death` (Request for information on an adverse event with a fatal outcome).

> File reference: {{caseNumber}} (request no. {{attemptNo}})
>
> Dear Sir or Madam, we are following up on your report of an adverse event related to a Biomed
> product. To complete the file, we would be grateful if you could answer the following questions:
> {{questions}}
>
> Your answers are handled confidentially in accordance with Quebec Law 25 and PIPEDA.
