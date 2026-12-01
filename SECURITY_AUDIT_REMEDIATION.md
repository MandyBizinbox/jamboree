# Security audit remediation ledger
Audit: John Roux security/privacy review, 30 November 2026, reference commit 692179d.
Reviewed scope: source branch selfhosted-rc1 and prior staging at wsj.theforgeza.co.za.
Updated 1 December 2026. **Code commits alone do not close a finding.**
No direct access to the Scouts SA production repository, production server or database was available for verification.

## Before-public-launch findings

| Finding | Change in development branch | Closure evidence still required |
|---|---|---|
| JAM-01 | Public youth creation sends both troop and existing patrol; server checks approved troop. | Browser create/save/submit youth test |
| JAM-02 | Bounded, linear email validator in rules.mjs. | Adversarial email latency test |
| JAM-03 | New code on selfhosted-rc1, not yet on production host. | Scouts SA main deployment version, HTTP smoke test |
| JAM-04 | /privacy draft; explicit acknowledge-before-creation and fail-closed approval gate. | CMT/Scouts SA Information Officer-approved final notice; publish exact wording |
| JAM-05 | Correction-code and status changes owner-only; medical/redaction includes religion and sensory fields. | Reviewer and exporter permission matrix |
| JAM-06 | Bounded UTF-8 JSON parser, typed/allowlisted form updates, protected CMT fields. | Fuzz and malformed-data tests |
| JAM-07 | Exporter strips illegal XML code points, retains phone numbers with +. | Generate and validate real template XLSX using malicious synthetic values |
| JAM-08 | Strict DOB calendar validation and guardian section based on youth role as well as age. | Invalid DOB and youth-adult DOB tests |
| JAM-09 | Removed default GDPR Yes; explicit checkbox tied to an approved Polish document URL. | Obtain and publish official Poland agreement; capture correct legal answer |
| JAM-10 | Create limit raised and measured after verification; nginx reference returns 429; frontend handles overload responses. | Shared-network traffic rehearsal with John |
| JAM-12 | Named separate registration and health consents; encrypted timestamp/version/decision evidence table. | Confirm exact approved wording/retention/legal authority |
| JAM-13 | Actor email on sensitive audit actions, record views/export preview logged, owner-only audit, less autosave noise. | Role and audit trace review |
| JAM-14 | Public page routing normalizes query strings and trailing slashes. | Direct /register?fbclid=... test |
| JAM-15 | No email-less owner login; reject more env placeholders; secrets must be rotated separately. | Test admin reset, rotation and secret scan |
| JAM-16 | Security headers in app; updated nginx reference. | Verify actual Scouts SA TLS virtual host/HSTS/headers |
| JAM-17 | Scouts SA IT reportedly configured backups. No backup was restored in this development session. | Test encrypted off-site restore, DB/WAL and key custody |
| JAM-18 | Source remains on selfhosted-rc1; old default main not cleaned. Scouts SA repo unavailable. | Confirm exact production repo, update or PR main safely, retire old instances |

## Additional fixes being carried into release
- JAM-11: Restrict unredacted preview/production XLSX to owner.
- JAM-20: Require validated, previously submitted records before CMT approval.
- JAM-21: Rotate recovery hashes on status changes.
- JAM-22: Preserve original CMT-only patrol/Schengen/travel data during public corrections.
- JAM-26: Fail closed by default except explicit NODE_ENV=test.
- JAM-31: Accept X-Real-IP only when request comes from loopback proxy.
- JAM-33: Parse request bodies as byte-counted UTF-8 buffers, respond with 400/413 on malformed/large JSON.
- JAM-46: Turnstile siteverify now checks hostname, action and sends client IP. Configure TURNSTILE_ALLOWED_HOSTNAME.
- JAM-48: Strengthened CSP; added HSTS, Referrer-Policy and Permissions-Policy.

## Production gate

Do **not** set these values until CMT has provided and approved the matching documents:

```ini
PRIVACY_NOTICE_APPROVED=yes
POLAND_GDPR_AGREEMENT_APPROVED=yes
POLAND_GDPR_AGREEMENT_URL=https://OFFICIAL_DOCUMENT_HOST/official-agreement
```

The configured privacy notice version is 2026-12-v1; if the text changes, version and
consent wording must be reviewed together. The sample /privacy page is a **draft** and cannot
be represented to families as final legal approval. TURNSTILE_ALLOWED_HOSTNAME must equal
the exact Scouts SA host (wsj26.scouts.org.za) and that host must be permitted by the widget.

## Required acceptance run (synthetic data only)

1. Ensure changes exist in a separate checkout, not the live directory.
2. Execute: node --check server.mjs; node --check public/app.js; npm test.
3. Test public guardian role: accepted only with a configured troop and valid DOB.
4. Reject duplicated ID, invalid ID, non-guardian youth registration, missing notice acknowledgment.
5. Test resume/save/submit with real Turnstile token for the Scouts SA hostname.
6. Test email with adversarial long input and invalid JSON arrays/objects/multibyte chunks.
7. Test reviewer vs medical vs owner access to health/religion/sensory fields and correction codes.
8. Test explicit GDPR/health consent, consent audit timestamp, and no silent preselection.
9. Test open/close boundary: 2026-12-02T00:00+02:00 through 2026-12-09T23:59+02:00.
10. Check draft/submit UX, CMT roster tracking, Excel export, and source commit/version on production.
11. Have John confirm backup restore, reverse-proxy headers, and credentials rotation.
12. Run a new post-fix security review before removing Basic Authentication or processing real data.

## Deferred audit findings

The remaining first-week and before-export items in John's report are still open
unless separately evidenced. In particular: user-account lifecycle/MFA, privacy contracts,
retention/purge, ID squatting recovery, export atomicity/metadata, and CMT-controlled
medical access policy need scheduled follow-up and acceptance. A production push does
not imply they are resolved.

No real participant data, database, API token or access secret should be committed.
