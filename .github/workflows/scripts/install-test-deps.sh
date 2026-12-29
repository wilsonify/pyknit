#!/usr/bin/env bash
set -euo pipefail

# Install Python test dependencies
python -m pip install --only-binary :all: --upgrade pip
python -m pip install --only-binary :all: pytest==8.3.4 pytest-cov==6.0.0
if [[ -f pylock.toml ]]; then pip install --only-binary :all: -r pylock.toml; fi
pip install --only-binary :all: -e .
