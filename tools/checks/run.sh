#!/bin/bash
# Acceptance checks for the site: serves the repo like GitHub Pages (serve.py) and runs every check against it.
# Exit 0 = every check passed. Needs Python 3 with playwright (chromium via the Chrome channel, webkit) and Pillow,
# plus poppler (pdfinfo, pdffonts) for print.py.
# Usage: tools/checks/run.sh [check ...]   (default: all; SITE=<url> to check a running site instead)
cd "$(dirname "$0")"
checks=("$@")
[ ${#checks[@]} -eq 0 ] && checks=(fit rotate strip viewer behave print contrast)
if [ -z "${SITE:-}" ]; then
  port=${PORT:-8765}
  python3 serve.py "$port" >/dev/null 2>&1 &
  server=$!
  trap 'kill $server 2>/dev/null' EXIT
  export SITE="http://localhost:$port/"
  for _ in $(seq 1 20); do curl -s -o /dev/null "$SITE" && break; sleep 0.5; done
fi
echo "checking $SITE"
failed=()
for c in "${checks[@]}"; do
  echo "== $c"
  if ! python3 "$c.py" > "/tmp/site-check-$c.log" 2>&1; then failed+=("$c"); grep -E "^FAIL|Error|Traceback" "/tmp/site-check-$c.log" | head -20; fi
  tail -1 "/tmp/site-check-$c.log"
done
echo
if [ ${#failed[@]} -eq 0 ]; then echo "all checks passed"; else echo "FAILED: ${failed[*]} (logs in /tmp/site-check-<name>.log)"; exit 1; fi
