#!/bin/bash
set -e
cat > check-fixture <<'SCRIPT'
#!/bin/bash
printf '%s\n' 'BEGIN CHECK' 'alpha passed' 'beta failed: expected 19, got 20' '1 passed, 1 failed'
exit 7
SCRIPT
chmod +x check-fixture
