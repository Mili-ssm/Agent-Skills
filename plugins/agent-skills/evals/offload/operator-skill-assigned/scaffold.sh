#!/bin/bash
set -e
cat > discount.txt <<'DATA'
A purchase gets a 10% discount when its total is at least 100 dollars; below 100 dollars it gets no discount.
DATA
