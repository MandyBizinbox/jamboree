#!/usr/bin/env bash
# Run only from a separate inspection worktree; does not touch a live service.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(git branch --show-current)" != "" ]]; then
 echo 'WARNING: This checkout is on a named branch. For isolation, use a detached worktree.'
 echo 'This script does not deploy or modify production, but use the documented inspection checkout.'
fi

echo '--- RELEASE COMMIT ---'
git log -1 --format='%h %cs %s'
echo '--- JAVASCRIPT SYNTAX ---'
node --check server.mjs
node --check rules.mjs
node --check public/app.js
node --check scripts/check_production_config.mjs
node --check scripts/verify_public_release.mjs
echo '--- PYTHON SYNTAX ---'
python3 - <<'PY'
from pathlib import Path
compile(Path('export_template.py').read_text(encoding='utf-8'), 'export_template.py', 'exec')
compile(Path('scripts/verify_backup_restore.py').read_text(encoding='utf-8'), 'verify_backup_restore.py', 'exec')
print('Python source syntax OK')
PY
echo '--- SYNTHETIC REGRESSION TESTS ---'
NODE_ENV=test npm test
echo '--- SECURITY EVIDENCE ---'
test -f SECURITY_AUDIT_REMEDIATION.md
test -f SCOUTS_SA_PRODUCTION_HANDOVER.md
test -f public/privacy.html
echo 'Source check finished. No live deployment, private data or service restart performed.'
echo 'NOTE: Production/Scouts SA permissions, privacy signoff, backup restore and post-fix audit remain separate acceptance gates.'
