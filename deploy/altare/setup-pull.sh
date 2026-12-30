#!/bin/bash
# Run as root from the reviewed deploy/altare bundle on a new or existing host.
set -euo pipefail
cd "$(dirname "$0")"
conf=/etc/portfolio
releases=/opt/portfolio-releases
[[ $EUID == 0 && -s /opt/portfolio/.env.local && -s /opt/portfolio/.next/BUILD_ID ]]
for exe in git python3 curl runuser timeout nice flock supervisorctl; do command -v "$exe" >/dev/null; done
for script in build.sh watch.sh; do bash -n "$script"; done
[[ -f release.py && -f supervisord.conf && -d $conf && ! -L $releases ]]
if [[ -e "$conf/enabled" ]]; then
    echo 'Pause the watcher before changing its configuration.' >&2
    exit 1
fi
install -d -o root -g portfolio -m 750 "$conf" "$releases"
if [[ ! -L $releases/current ]]; then
    [[ ! -e $releases/current && ! -e $conf/deployed ]]
    install -d -o portfolio -g portfolio -m 750 "$releases/blue" "$releases/green"
    ln -s /opt/portfolio "$releases/bootstrap"
    ln -s bootstrap "$releases/current"
    echo bootstrap > "$conf/deployed"
fi
[[ -s $conf/deployed && -s $releases/current/.next/BUILD_ID ]]
install -o root -g portfolio -m 640 release.py build.sh "$conf/"
install -o root -g root -m 600 watch.sh supervisord.conf "$conf/"
echo 'Portfolio pull scripts installed. Check Supervisor before enabling releases.'
