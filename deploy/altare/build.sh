#!/bin/bash
# Installed by root and executed only as portfolio.
set -euo pipefail
umask 077
cd /opt/portfolio-releases
slot=$1
sha=$2
[[ $(id -un) == portfolio && $slot =~ ^(blue|green)$ && $sha =~ ^[0-9a-f]{40}$ ]]
[[ -L current && ! -L $slot && $(readlink -f current) != "$PWD/$slot/app" ]]
cd "$slot"
[[ ! -L app ]]
if [[ -d app ]]; then
    [[ -f .portfolio-slot ]]
    python3 -I -c 'import shutil; shutil.rmtree("app")'
fi
touch .portfolio-slot
mkdir app
cd app
git init -q
git remote add origin https://github.com/asthetix07/PortFolio.git
timeout 150 git fetch --no-tags --depth=1 origin refs/heads/master
# A newer push won the race. Let the next poll check it.
[[ $(git rev-parse FETCH_HEAD) == "$sha" ]] || exit 75
git checkout -q --detach "$sha"
[[ ! -e .env.local && ! -L .env.local ]]
install -m 600 /opt/portfolio/.env.local .env.local
npm ci --include=dev --no-audit --no-fund
npm run build
test -s .next/BUILD_ID
