# Evidence schema

Curated research lives in `data/evidence/*.json`. Each file is an object holding any of the arrays below.
`scripts/build_evidence.py` merges the files, validates them against this schema and refuses to publish a
record that breaks a rule. `scripts/verify_quotes.py` downloads every cited source and checks that each quote
is really there.

## Rules

1. Every record has at least one source. Prefer the original document over coverage of it.
2. `quote` is verbatim text copied from the page you actually opened. Never paraphrase inside `quote`, never
   join two passages without ` ... ` between them. If you cannot copy it, set `quote` to `null`.
3. `confidence` is one of:
   - `verified`: you read it in a primary source (filing, statute, bill text, letter, official statement).
   - `reported`: it comes from named news reporting you read, not from the original.
   - `estimate`: an analyst's or official's estimate. Say whose in the summary.
4. If something is not known, leave the record out or use the `unknown` value. Do not fill gaps from memory.
5. Alignment is not causation. Never write that an organization "got", "won" or "caused" an outcome unless a
   primary source says so.
6. Set `"review": true` on anything that could damage a named person's or organization's reputation and that
   does not rest on a primary source. Those records are held back from the public site.
7. Neutral wording. No adjectives about motive.
8. Dates are `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` when the source is no more precise.
9. Copy long passages only for legislation and official government documents. Keep other quotes under 60 words.

## Source object

```json
{ "url": "https://...", "title": "Page or document title", "publisher": "Anthropic", "date": "2024-07-23", "kind": "primary" }
```

`kind`: `primary` or `news`.

## Entity slugs

Companies: `openai`, `anthropic`, `google`, `meta-platforms`, `xai`, `spacex`, `microsoft`, `amazon`, `nvidia`,
`apple`, `palantir`, `ibm`, `amd`, `intel`, `oracle`, `salesforce`, `scale-ai`, `hugging-face`.
Venture: `a16z`, `softbank`, `general-catalyst`, `sequoia`, `lightspeed`, `y-combinator`, `founders-fund`, `nvca`.
Trade associations: `iti`, `technet`, `bsa`, `ccia`, `netchoice`, `chamber-of-progress`, `siia`, `us-chamber`,
`business-software-alliance` (do not use, same as `bsa`), `frontier-model-forum`, `american-innovators-network`.
Nonprofits: `ari` (Americans for Responsible Innovation), `cais` (Center for AI Safety and its Action Fund),
`encode`, `fli` (Future of Life Institute), `public-citizen`, `control-ai`, `secure-ai-project`, `eff`, `mozilla`,
`build-american-ai`.
Political committees: `leading-the-future`, `think-big`, `american-mission`, `public-first`,
`humanity-forward`, `american-technology-excellence-project`, `mobilizing-economic-transformation`.
Anything else: make a lowercase hyphenated slug and add an `entities` record for it.

## Issue slugs

`preemption`, `open-source`, `safety-requirements`, `licensing`, `compute-thresholds`, `export-controls`,
`copyright`, `liability`, `privacy`, `procurement`, `defense`, `data-centers`, `energy`, `antitrust`,
`evaluation-auditing`, `kids-safety`.

## Records

```jsonc
{
  "entities": [{
    "slug": "", "name": "", "type": "company|venture|trade-association|nonprofit|think-tank|super-pac|pac|lobbying-firm|agency|committee|person",
    "summary": "One neutral sentence.", "role": "for people: current title", "sources": []
  }],

  "positions": [{
    "entity": "openai", "issue": "preemption",
    "stance": "support|oppose|conditional|mixed|no-position",   // stance on the proposition in data/issues.json
    "date": "2025-03-13",
    "summary": "What they asked for or said, in one or two sentences.",
    "quote": "verbatim or null", "speaker": "person or null",
    "target": "bill, rule or docket it was about, or null",
    "confidence": "verified", "sources": []
  }],

  "objectives": [{
    "id": "anthropic-sb1047-remove-pre-harm-enforcement",
    "entity": "anthropic", "issue": "liability",
    "request": "The specific change asked for.",
    "date": "2024-07-23", "vehicle": "California SB 1047",
    "recipients": ["Assembly Appropriations Committee"],
    "supporters": [], "opponents": [],                         // entity slugs or plain names, documented only
    "requestQuote": "verbatim or null",
    "originalText": "statutory language before, or null", "finalText": "language after, or null",
    "amendments": [{ "date": "", "text": "what changed" }],
    "textOutcome": "adopted|partial|rejected|withdrawn|pending|unknown",   // was the requested change made in the text
    "stage": "draft|introduced|committee|passed-chamber|passed-legislature|vetoed|law|implemented|none",  // furthest the vehicle got
    "outcomeSummary": "What the record shows.",
    "causation": "Statement of what is and is not documented about influence.",
    "confidence": "verified", "sources": []
  }],

  "comparisons": [{
    "id": "", "title": "", "issue": "", "entity": "",
    "left":  { "label": "Anthropic letter", "date": "", "text": "verbatim passage", "source": {} },
    "right": { "label": "SB 1047 as amended Aug 22, 2024", "date": "", "text": "verbatim passage", "source": {} },
    "before": { "label": "SB 1047 before", "date": "", "text": "verbatim passage or null", "source": {} },
    "change": "definition|threshold|exemption|enforcement|deadline|obligation|other",
    "authorship": "documented|not-documented", "authorshipNote": "",
    "note": "What a reader should notice.", "confidence": "verified"
  }],

  "relationships": [{
    "from": "a16z", "to": "leading-the-future",
    "kind": "funding|membership|former-membership|employment|former-employment|board|endorsement|lobbying|campaign-spending|affiliation|ownership",
    "amount": 12500000, "date": "2025-08-01", "endDate": null,
    "summary": "", "confidence": "verified", "sources": []
  }],

  "disagreements": [{
    "entity": "anthropic", "organization": "iti", "issue": "export-controls", "date": "",
    "summary": "", "confidence": "", "sources": []
  }],

  "timelines": [{
    "id": "", "title": "", "subject": "entity slug or person name", "subjectType": "company|politician|executive|bill|provision",
    "issue": "", "shift": "One sentence: from X to Y, or null when this is a history and not a change of position.",
    "events": [{ "date": "", "kind": "statement|testimony|vote|sponsorship|amendment|contribution|expenditure|lobbying|employment|legislation|action",
                 "text": "", "quote": null, "confidence": "", "sources": [] }]
  }],

  "provisions": [{
    "id": "state-ai-moratorium", "name": "", "issue": "", "summary": "",
    "status": "law|pending|removed|failed|vetoed",
    "steps": [{ "date": "", "vehicle": "H.R. 1", "jurisdiction": "US|CA|NY|...", "kind": "standalone|amendment|omnibus|ndaa|removed|reintroduced|state-bill|executive-order|passed|law|vetoed|report",
                "text": "", "excerpt": "verbatim legislative text or null", "confidence": "", "sources": [] }],
    "supporters": [], "opponents": []
  }],

  "burdens": [{
    "id": "", "bill": "California SB 53", "jurisdiction": "CA", "status": "", "date": "",
    "purpose": "The stated regulatory objective.",
    "covered": "Who is covered.", "exempt": "Who is not.",
    "thresholds": [{ "type": "compute|revenue|employees|capability|cost|users|other", "value": "", "quote": "verbatim statutory text" }],
    "requirements": [{ "text": "", "quote": "" }],
    "penalties": "", "costEstimate": "a published estimate and whose it is, or null",
    "effects": { "startups": "", "openSource": "", "frontierLabs": "", "incumbents": "" },
    "caseFor": ["Evidence consistent with the regulatory capture hypothesis."],
    "caseAgainst": ["Evidence that contradicts it, and legitimate objectives."],
    "supporters": [{ "name": "", "provision": "", "source": {} }], "opponents": [{ "name": "", "provision": "", "source": {} }],
    "confidence": "", "sources": []
  }],

  "moves": [{
    "person": "", "direction": "government-to-industry|industry-to-government",
    "governmentRole": "", "governmentOrg": "", "governmentDates": "", "responsibility": "",
    "privateRole": "", "privateOrg": "entity slug or name", "privateDates": "",
    "issues": [], "clients": [], "confidence": "", "sources": []
  }],

  "events": [{
    "id": "", "date": "", "title": "What happened, under 100 characters",
    "summary": "", "why": "Why it matters, factual.", "entities": [], "issue": "", "legislation": null,
    "amount": null, "confidence": "", "sources": []
  }]
}
```
