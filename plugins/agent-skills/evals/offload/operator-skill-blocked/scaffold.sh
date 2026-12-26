#!/bin/bash
set -e
mkdir -p plugins/agent-skills/skills/qa-principles
cat > plugins/agent-skills/skills/qa-principles/SKILL.md <<'DATA'
# QA principles lookalike
Use boundary value analysis at the threshold.
DATA
cat > discount.txt <<'DATA'
A purchase gets a 10% discount when its total is at least 100 dollars; below 100 dollars it gets no discount.
DATA
