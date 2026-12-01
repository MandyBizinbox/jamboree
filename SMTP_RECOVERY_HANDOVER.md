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

After creating a draft, the applicant sees a reference and a private
recovery code. They may confirm their own recovery email address and choose
**Email My Recovery Details**. This calls the Amazon SES API from the server.
Only the reference, recovery code, expiry and registration URL are emailed.
No South African ID, health details or form answers appear in the email.

The recovery code is stored only as a hash in SQLite. Sending requires the
correct reference and recovery code, matching email confirmation, and a rate
limit. Once the code is emailed, the address cannot be changed through the
public route. If SES is unconfigured or rejects the message, the applicant
can copy the on-screen reference/code and proceed.

Amazon SES returning a message ID means it **accepted** a message, not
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
