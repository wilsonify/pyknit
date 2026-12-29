#!/usr/bin/env bash
set -euo pipefail

# Install built wheel and test dependencies (not from source)
python -m pip install --only-binary :all: --upgrade pip
pip install --only-binary :all: dist/*.whl
pip install --only-binary :all: pytest playwright==1.49.0
python -m playwright install chromium --with-deps
