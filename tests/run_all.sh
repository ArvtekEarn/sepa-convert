#!/bin/sh
# Full check: unit tests, XSD validation of generated files (both versions, edge cases, 5000 lines), build, SEO check,
# headless Chromium e2e. Needs node 20, python3 with lxml and playwright (chromium).
set -e
cd "$(dirname "$0")/.."
node --test tests/ >/dev/null && echo "unit ok"
out=$(mktemp -d)
node tests/make_xml.mjs "$out" >/dev/null
python3 -I tests/xsd_check.py "$out"/*.xml
python3 build.py >/dev/null
python3 tests/seo_check.py
python3 tests/e2e.py
