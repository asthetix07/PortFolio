#!/bin/bash
# Exercise release decisions with a temporary state directory and no live services.
set -euo pipefail
source "$(dirname "$0")/../deploy/altare/watch.sh"
tmp=$(mktemp -d)
trap 'rm -f "$tmp"/{deployed,deployed.next,enabled,paused,rollback}; rmdir "$tmp"' EXIT
cd "$tmp"
sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
active=bootstrap
build_result=0
approved_sha=$sha
unhealthy_slot=none
switches=""
candidate() { echo "$approved_sha"; }
readlink() { echo "$active"; }
app() {
    [[ $* == *"build.sh $expected $sha" ]] || exit 2
    approved_sha=$after_build
    return "$build_result"
}
switch_to() { active=$1; switches+=" $1"; }
healthy() { [[ $active != "$unhealthy_slot" ]]; }

echo bootstrap > deployed
touch enabled
expected=blue
after_build=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
poll
[[ -f enabled && $switches == "" && $(<deployed) == bootstrap ]]

approved_sha=$sha
after_build=$sha
poll
[[ $switches == " blue/app" && $(<deployed) == "$sha" && $(<rollback) == "bootstrap bootstrap" ]]

expected=green
sha=cccccccccccccccccccccccccccccccccccccccc
approved_sha=$sha
after_build=$sha
unhealthy_slot=green/app
poll
[[ $switches == " blue/app green/app blue/app" && ! -f enabled && -f paused ]]
[[ $(<deployed) == aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ]]

mv paused enabled
build_result=1
switches=""
poll
[[ -f paused && ! -f enabled && $switches == "" ]]
echo 'Release switch, superseded commit, rollback and build failure checks passed.'
