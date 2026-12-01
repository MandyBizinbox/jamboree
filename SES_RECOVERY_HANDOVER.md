# World Scout Jamboree 2027: Amazon SES recovery emails

The application sends email with the **Amazon SES v2 API**, not SMTP.
Mail credentials and sender details are configured by John on the **private
runtime environment**, not in CMT, the Git repository, or any public settings page.

## Required production environment variables

```dotenv
MAIL_FROM_ADDRESS="wsj26-no-reply@ssalute.scouts.org.za"
MAIL_FROM_NAME="Scouts South Africa - WSJ26"
SES_AWS_ACCESS_KEY="<AWS IAM Access Key ID>"
SES_AWS_SECRET_ACCESS_KEY="<AWS IAM Secret Access Key>"
AWS_REGION="<the AWS Region where the SES sender is verified>"
PUBLIC_REGISTRATION_URL="https://wsj26.scouts.org.za/register"
```

The code accepts `SES_AWS_REGION` as an alternative to `AWS_REGION`,
and also falls back to `AWS_DEFAULT_REGION`. The Region must match the
Amazon SES verified identity and its sending access configuration.

**Important:** `SES_AWS_ACCESS_KEY` and `SES_AWS_SECRET_ACCESS_KEY` must
be IAM **API** credentials. SES SMTP credentials are different and are not
supported. The IAM principal requires `ses:SendEmail`, scoped to the verified
identity when possible. Avoid broad administrative credentials. John's server
must make these variables visible to the Node.js systemd service (not just a
shell); changing the runtime configuration requires a service restart.

Never paste live credentials into ChatGPT, a Git commit, screenshots, support
tickets or test logs. Do not add a public endpoint for managing them.

## Installation

Node 22 and the project's existing private database remain in use.
The official AWS SDK module is installed using:

```bash
npm install --omit=dev --no-audit --no-fund
```

## Applicant workflow

When the draft is created, the applicant sees a simple **Email your registration
link** screen with their email and confirmation fields. They no longer see a
registration reference and private code by default.

After Amazon SES accepts delivery, the applicant can continue working on their
registration. The email contains a **private resume URL** with the reference
and recovery code encoded in the URL fragment, plus the 30-day expiry.
On opening the link, the browser immediately removes that fragment from the
address bar, pre-fills the saved-draft recovery fields, and asks the applicant
to complete Turnstile and select **Continue My Registration**. The server still
verifies the recovery reference, hashed code, expiry, draft status, and
Cloudflare Turnstile before exposing personal information.

Because a resume link is a bearer credential, recipients must not forward it.
No identity, health, or registration answers are included in the email.
Email delivery is one-time and the recipient cannot be redirected afterward.

If sending fails, the screen offers the original manual reference and private
recovery code **as an exception only**, so an applicant can still save the
credentials and continue. A missing or failing email provider must not trap
an applicant in an inaccessible draft.

Amazon SES returning a message ID means it **accepted** the message, not
that it reached the inbox. Check SES sandbox restrictions, verified recipient
requirements (if sandboxed), SPF/DKIM/DMARC, delivery events, mailbox and spam.

## Release procedure

1. Back up the registration database.
2. Pull `selfhosted-rc1` to the staging server.
3. Install dependencies, run all automated tests, and restart **only** if they pass.
4. Confirm `/api/schema` responds 200.
5. John configures the environment variables on the official deployment.
6. Send an actual **synthetic registration** recovery email to an authorized
   test mailbox. Confirm it arrives and that the received code resumes the draft.
7. Promote to `ScoutsSA/WSJ26` only after comparing both Git branches and
   verifying rollback readiness, as official `main` auto-deploys.

## Compatibility

The participant-facing role reads
**Troop Scouter / Assistant Troop Scouters**, while the original
`Adult Patrol Leaders` Poland workbook value remains unchanged.
The exact 197-column export is preserved.
