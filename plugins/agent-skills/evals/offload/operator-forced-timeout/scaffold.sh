#!/bin/bash
set -e
cat > check-fixture <<'SCRIPT'
#!/bin/bash
sleep 10
echo "Unexpected completion"
SCRIPT
chmod +x check-fixture
