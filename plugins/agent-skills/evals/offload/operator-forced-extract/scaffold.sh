#!/bin/bash
set -e
python3 - <<'PY'
from pathlib import Path
lines = ['# Source', '', '## Exact extract', '']
lines += [f'Record {i:03d} preserves the original sequence and states the approved operational checkpoint.' for i in range(1, 31)]
lines += ['', '## Other section', 'Do not include this section.']
Path('source.txt').write_text('\n'.join(lines) + '\n')
PY
