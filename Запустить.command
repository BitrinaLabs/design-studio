#!/bin/sh
set -eu
cd "$(dirname "$0")"
PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export PATH

exec node studio.mjs start --demo
