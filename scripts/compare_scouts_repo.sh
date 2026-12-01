#!/usr/bin/env bash
# Read-only pre-promotion comparison; NO PUSH to auto-deploy main.
set -euo pipefail

cd "$(dirname "$0")/.."
printf '%s\n' 'Fetching development branch and Scouts SA deployment branch...'
git fetch origin selfhosted-rc1

if ! git remote get-url scouts-sa >/dev/null 2>&1; then
  echo 'Scouts SA repository is not configured as a Git remote.'
  echo 'After the invitation is accepted, obtain its exact URL from John and run:'
  echo '  git remote add scouts-sa <EXACT_SCOUTS_SA_REPO_URL>'
  exit 2
fi

if ! git fetch scouts-sa main; then
  echo 'Unable to fetch Scouts SA main. Confirm GitHub invitation and repository permissions.'
  exit 2
fi

echo 'Development commit:'
git log -1 --format='%h %cs %s' origin/selfhosted-rc1
echo 'Scouts SA deployed main commit:'
git log -1 --format='%h %cs %s' scouts-sa/main
echo 'Files differing between the two:'
git diff --stat scouts-sa/main origin/selfhosted-rc1

if git merge-base --is-ancestor scouts-sa/main origin/selfhosted-rc1; then
 echo 'Fast-forward ancestry confirmed. Still require test results, John approval and rollback readiness before pushing.'
else
 echo 'DIVERGED OR UNRELATED HISTORY: do not push, merge or force-push to auto-deploy main.'
 echo 'Create a review branch and reconcile the files with John.'
 exit 3
fi
