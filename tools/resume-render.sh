#!/bin/bash
# Render the resume after an edit of static/resume.html: static/resume.pdf (A4, its own @page) with headless
# Microsoft Edge, then each PDF page as a 300 dpi WebP for the full-screen viewer (static/images/resume-page-N.webp).
# Needs the site served over http (the icon font comes from a CDN: a file:// print starts before it arrives), Edge,
# poppler (pdftoppm, pdfinfo) and ImageMagick. Headless Edge writes the PDF but never exits: waited for, then killed.
# Usage: tools/resume-render.sh [base URL]   (default http://localhost:8765: tools/checks/serve.py 8765)
set -eu
base=${1:-http://localhost:8765}
cd "$(dirname "$0")/.."
out=static/resume.pdf tmp=$(mktemp -d)
"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" --headless=new --user-data-dir="$tmp/profile" \
  --no-pdf-header-footer --virtual-time-budget=15000 --run-all-compositor-stages-before-draw \
  --print-to-pdf="$tmp/resume.pdf" "$base/static/resume.html" >/dev/null 2>&1 &
pid=$!
for _ in $(seq 1 60); do [ -s "$tmp/resume.pdf" ] && { sleep 2; break; }; sleep 1; done
kill "$pid" 2>/dev/null || true
pkill -f "user-data-dir=$tmp/profile" 2>/dev/null || true
[ -s "$tmp/resume.pdf" ] || { echo "no PDF written" >&2; exit 1; }
cp "$tmp/resume.pdf" "$out"
pdfinfo "$out" | grep -E "Pages|Page size"
rm -f static/images/resume-page-*.webp
pdftoppm -r 300 -png "$out" "$tmp/page"
n=0
for f in "$tmp"/page-*.png; do
  n=$((n + 1))
  magick "$f" -quality 82 -define webp:method=6 "static/images/resume-page-$n.webp"
  echo "static/images/resume-page-$n.webp $(magick identify -format %wx%h "static/images/resume-page-$n.webp")"
done
rm -rf "$tmp"
