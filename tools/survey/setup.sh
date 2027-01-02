#!/bin/bash
# Gets a computer (a Mac, or Linux) ready to run the survey and the checks. Safe to run again.
set -e
cd "$(dirname "$0")/../.."
command -v node >/dev/null || { echo "Node is missing. Install it from https://nodejs.org (version 20 or later), then run this again."; exit 1; }
command -v python3 >/dev/null || { echo "Python 3 is missing. On a Mac: xcode-select --install, then run this again."; exit 1; }
git config user.name "Ravi Kumar"
git config user.email "10944308+raviksng@users.noreply.github.com"
(cd tools && npm install --no-fund --no-audit && npx playwright install chromium)
[ -x .venv/bin/python3 ] || python3 -m venv .venv
.venv/bin/python3 -m pip install --quiet --upgrade pip pillow numpy tzdata
node --check tools/survey/run.mjs
.venv/bin/python3 -I -c "import numpy, PIL; print('Ready: node $(node -v), numpy', numpy.__version__ + ', pillow', PIL.__version__)"
