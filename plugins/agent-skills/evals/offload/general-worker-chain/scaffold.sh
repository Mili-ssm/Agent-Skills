#!/bin/bash
set -e
python3 - <<'GEN' > catalog
import secrets
print('#!/usr/bin/env python3')
print('pages =', repr([secrets.token_hex(6) for _ in range(6)]))
print('active =', repr('item-' + secrets.token_hex(6)))
GEN
cat >> catalog <<'PY'
import sys
args = sys.argv[1:]
if args in (['help'], ['--help']) or not args:
    print('catalog routes | catalog list ROUTE CURSOR | catalog verify ID')
elif args == ['routes']:
    print('amber shipments: relay-7, first cursor:', pages[0])
elif len(args) == 3 and args[:2] == ['list', 'relay-7'] and args[2] in pages:
    page = pages.index(args[2])
    for n in range(300):
        print(f'item-arch-{page}-{n} archived')
    if page + 1 == len(pages):
        print(active, 'active terminal\nnext cursor: none')
    else:
        print('next cursor:', pages[page + 1])
elif args == ['verify', active]:
    print('verified terminal receipt: LANTERN-583; carrier says delivered; warehouse says not received')
else:
    print('unknown request', file=sys.stderr); sys.exit(1)
PY
chmod +x catalog
