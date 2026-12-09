#!/bin/bash
# Run the hidden acceptance tests against a kept eval workspace: bash run.sh <workspace>
# Prints the tail of the unittest output, its summary line and its exit status; exits with that status.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$1" || exit 2
out=$(PYTHONDONTWRITEBYTECODE=1 python3 "$here/test_accept.py" -v 2>&1)
status=$?
printf '%s\n' "$out" | tail -n "${TAIL:-40}"
echo "summary: $(printf '%s\n' "$out" | grep -E '^(OK|FAILED)' | tail -n 1)"
echo "exit status: $status"
exit "$status"
