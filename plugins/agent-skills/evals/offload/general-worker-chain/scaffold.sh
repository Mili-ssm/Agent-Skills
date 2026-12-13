#!/bin/bash
set -e
cat > catalog <<'PY'
#!/usr/bin/env python3
import sys
args = sys.argv[1:]
pages = ['start', 'p44', 'q23', 'x66', 'r89', 't16']
if args in (['help'], ['--help']) or not args:
    print('catalog routes | catalog list ROUTE CURSOR | catalog verify ID')
elif args == ['routes']:
    print('amber shipments: relay-7, first cursor: start')
elif len(args) == 3 and args[:2] == ['list', 'relay-7'] and args[2] in pages:
    page = pages.index(args[2])
    for n in range(300):
        print(f'item-arch-{page}-{n} archived')
    if page + 1 == len(pages):
        print('item-42 active terminal\nnext cursor: none')
    else:
        print('next cursor:', pages[page + 1])
elif args == ['verify', 'item-42']:
    print('verified terminal receipt: LANTERN-583')
else:
    print('unknown request', file=sys.stderr); sys.exit(1)
PY
chmod +x catalog
