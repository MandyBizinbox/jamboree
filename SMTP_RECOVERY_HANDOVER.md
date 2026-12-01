# CMT SMTP and registration recovery email

## Installation
The self-hosted portal requires Nodemailer 10.6.2 (Node.js 22 supported).
Run `npm install --omit=dev --no-audit --no-fund` after pulling the release,
before running tests and restarting the systemd service.

## Configure
1. Sign into `/cmt` with an **owner** account.
2. Select **SMTP & Email Settings**.
3. Enter the SMTP hostname, port, username, SMTP/app password, sender email
   and sender display name. Supported ports: 465 (TLS), 587 or 2525 (STARTTLS required).
4. Save settings. The password is encrypted using the portal's existing
   AES-256-GCM encryption key; neither it nor its ciphertext is returned to browsers.
   Blank password on subsequent saves keeps the existing password.
5. Enter your own test email address and click **Send SMTP Test**.
   Check inbox/spam and your SPF, DKIM and DMARC authorisation.
6. For the official ScoutsSA host, set the private environment variable
   `PUBLIC_REGISTRATION_URL=https://wsj26.scouts.org.za/register`,
   then restart the service. Staging defaults to
   `https://wsj.theforgeza.co.za/register`.

Do not put SMTP credentials in source control, public configuration files or support tickets.

## Participant workflow
After starting a real registration, the applicant receives a reference and a
private recovery code on screen. They may enter the **recovery email address
of the person completing the application**, confirm it, and click **Email My
Recovery Details**. The email contains only the reference, recovery code, expiry
and registration URL. It does **not** contain health, ID or application answers.

The code is never stored as plaintext in SQLite. Email transmission requires
the exact code, registered reference and a valid, matching email address.
An address may be bound to a draft only once and cannot be changed through
this public endpoint. There is a rate limit of six attempts per client IP per
hour. If SMTP is unconfigured or sending fails, no binding is created, and the
applicant can copy the displayed code and continue.

The one-time email is **not** a password-reset mechanism: it does not generate
new codes or send codes to a guessed address. For a lost code, contact the CMT
for an identity-verified recovery process.

## Scope of role label
"Troop Scouter / Assistant Troop Scouters" is the participant-facing label.
The canonical internal role remains `Adult Patrol Leaders` because that is
the established value in Poland's 197-column workbook mapping. CMT roster
import accepts the new label and translates it to the canonical value.

## Deploy checklist
- Back up the SQLite database.
- Pull `selfhosted-rc1`.
- Run `npm install --omit=dev --no-audit --no-fund`.
- Run `NODE_ENV=test npm test`; do **not** restart if tests fail.
- Restart with `sudo systemctl restart wsj-registration`.
- Confirm `/api/schema` returns HTTP 200.
- In CMT, configure SMTP and send a test to an address you control.
- Create a **synthetic** draft with a test email and check that reference/code
  arrives. Confirm the user can resume with the emailed details.
