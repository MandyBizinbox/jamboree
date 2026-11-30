# 26th World Scout Jamboree | Scouts SA production handover

Date: 30 November 2026. This document contains no production secrets.

## Production ownership and deployment

Scouts South Africa IT (John Roux) manages production hosting at `https://wsj26.scouts.org.za`.
The Scouts SA GitHub repository deploys its **main** branch automatically. Do not
directly deploy or restart the previous ForgeWorks VPS copy after cutover.

Source development is on `MandyBizinbox/jamboree`, branch `selfhosted-rc1`.
The source repository may remain public as long as **no real personal data, secrets,
production .env files, database or backups** are committed.

### One-time Git remote configuration

After accepting the Scouts SA repository invitation, confirm its exact URL
from GitHub (do not guess the organization or repository name):

```bash
git remote -v
git remote add scouts-sa <EXACT_SCOUTS_SA_GITHUB_REPOSITORY_URL>
git fetch scouts-sa
git fetch origin selfhosted-rc1
```

Before syncing anything to deployment main:

```bash
git log --oneline -5 origin/selfhosted-rc1
git log --oneline -5 scouts-sa/main
git diff --stat scouts-sa/main origin/selfhosted-rc1
git merge-base --is-ancestor scouts-sa/main origin/selfhosted-rc1
```

If the final check succeeds (exit 0), the update is a fast forward only.
After passing the acceptance tests, a normal push may be appropriate:

```bash
git push scouts-sa origin/selfhosted-rc1:main
```

If ancestry differs, stop and reconcile in a separate working branch/PR with
John. **Never force-push to the production auto-deploy branch.** Confirm the
Scouts SA repository's deployment behavior and backup restore procedure first.

## Production controls

The app reads secrets from its private environment; never commit them.

- `NODE_ENV=production`; `PORT=3017`; `HOST=127.0.0.1`
- `DATA_DIR` must be writable by the app and outside the public directory
- `APP_ENCRYPTION_KEY` must remain stable across deploys to decrypt records
- `SESSION_SECRET`, admin password and Turnstile **secret key** are confidential
- `REGISTRATION_OPEN_AT=2026-12-02T00:00:00+02:00`
- `REGISTRATION_CLOSE_AT=2026-12-10T00:00:00+02:00` (exclusive)
- `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` must match a widget authorized for `wsj26.scouts.org.za`
- `EXPORT_VERIFIED=no` until Poland's 197-column import has been accepted

The application is designed to fail closed on public actions without Turnstile
when NODE_ENV=production. Ensure the widget domain matches the new Scouts SA
hostname, not only the old forge subdomain.

## Secrets exposed in chat: rotate before public launch

John shared several passwords and tokens through chat, including production
administrator and HTTP Basic Auth credentials. Do not repeat those values.
Rotate at least:
1. CMT bootstrap/admin password **in the database**, not only the .env file.
2. Cloudflare Turnstile secret at the issuing account, then update production env.
3. Temporary Basic Auth credentials if the gateway remains enabled.
4. Review-site credentials if its report is still accessible.
5. Any other accidentally shared secrets, checking whether encryption and session keys
   were actually exposed; rotate those only with a planned encrypted-data migration.

Changing `CMT_ADMIN_PASSWORD` in .env alone does not reset an existing CMT
user, because the database stores a one-way password hash.

## Quality gates before removing Basic Auth

- Critical and high issues from John's security review triaged and fixed.
  The chat export provides a review-site URL, **not the findings**.
- Backups verified via restore test, not merely scheduled.
- Public youth registration completed by guardian and valid troop chosen.
- Duplicate participant identity blocked on new registration and update.
- Two distinct paths: start new and resume existing draft.
- Turnstile token verified server-side for public submissions.
- Rate limiting tested behind the reverse proxy with correct client IP handling.
- Registration window tested at boundaries in SAST.
- CMT expected-roster import, matching and outstanding list tested.
- Health/medical access and POPIA/GDPR disclosure reviewed by CMT.
- Complete dry run with synthetic participant data and Poland export preview.
- Check admin login and password-reset procedure on Scouts SA production.
- Remove temporary HTTP Basic Auth only after final signoff from John/CMT.

## Access and change ownership

John: production server, production env, backups, auto-deploy pipeline and
temporary HTTP Basic Auth.
Mandy/registration development: feature work, code regression tests, CMT
workflow and coordinated promotion to Scouts SA main.
CMT: official troop list, expected participant roster, participant consent
wording, privacy authorizations, and acceptance of Poland export.

The deadline is Wednesday 2 December 2026. The public intake closes
Wednesday 9 December 2026 at 23:59 SAST.
