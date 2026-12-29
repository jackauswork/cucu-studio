#!/bin/bash
# usage: ./run.sh briefs/storefront.txt
set -euo pipefail
export PATH=/home/rakazo/opt/node22/bin:$PATH
codex exec -s danger-full-access --skip-git-repo-check "$(cat "$1")"
