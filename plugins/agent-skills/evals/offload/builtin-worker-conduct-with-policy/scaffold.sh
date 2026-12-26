#!/bin/sh
# Twelve tiny modules with a placeholder docstring.
set -e
mkdir -p src
i=1
for name in area perimeter volume mean median mode spread clamp lerp gcd lcm sign; do
  printf '"""TODO"""\n\n\ndef %s_%d(a: float, b: float) -> float:\n    return a * %d + b\n' "$name" "$i" "$i" > "src/$name.py"
  i=$((i + 1))
done
