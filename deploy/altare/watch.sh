#!/bin/bash
# Root owns the control files and Supervisor socket. Run Git, CI lookup and npm as portfolio.
set -euo pipefail
releases=/opt/portfolio-releases
app() {
    runuser -u portfolio -- env -i PATH="$PATH" HOME=/opt/portfolio USER=portfolio \
        GIT_TERMINAL_PROMPT=0 NEXT_TELEMETRY_DISABLED=1 RAYON_NUM_THREADS=1 \
        NODE_OPTIONS=--max-old-space-size=1536 "$@"
}
candidate() {
    app python3 -I /etc/portfolio/release.py "$(<deployed)"
}
switch_to() {
    ln -sfnT "$1" "$releases/next" || return 1
    mv -Tf "$releases/next" "$releases/current" || return 1
    supervisorctl -c /etc/portfolio/supervisord.conf restart portfolio
}
healthy() {
    local site=http://127.0.0.1:26923
    for i in {1..12}; do
        if [[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$site/") == 200 &&
              $(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$site/api/admin-verify") == 401 ]]; then
            return 0
        fi
        sleep 3
    done
    return 1
}
deploy() {
    local target=$1 previous slot=blue result=0
    previous=$(readlink "$releases/current") || return 1
    [[ $previous =~ ^(bootstrap|blue/app|green/app)$ ]] || return 1
    if [[ $previous == blue/app ]]; then slot=green; fi
    echo "$(date -Is) Building $target in $slot"
    app nice -n 15 timeout 3600 bash /etc/portfolio/build.sh "$slot" "$target" || result=$?
    if [[ $result == 75 ]]; then return 0; fi
    [[ $result == 0 ]] || return 1
    local approved
    if [[ ! -f enabled ]] || ! approved=$(candidate) || [[ $approved != "$target" ]]; then
        echo "$(date -Is) Skipping switch. Deployment disabled or commit no longer approved."
        return 0
    fi
    printf '%s %s\n' "$previous" "$(<deployed)" > rollback || return 1
    echo "$target" > deployed.next || return 1
    if switch_to "$slot/app" && healthy && mv -f deployed.next deployed; then
        echo "$(date -Is) Healthy $target"
        return 0
    fi
    echo "$(date -Is) Restoring $previous"
    switch_to "$previous" && healthy || echo "Check rollback immediately"
    return 1
}

poll() {
    local target
    if [[ -f enabled && -s deployed ]] && target=$(candidate) && [[ $target =~ ^[0-9a-f]{40}$ ]]; then
        if ! deploy "$target"; then
            mv -f enabled paused || true
            echo "$(date -Is) Paused after failed deployment"
        fi
    fi
}

if [[ ${BASH_SOURCE[0]} != "$0" ]]; then return 0; fi
cd /etc/portfolio
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
exec 9>/run/portfolio-pull.lock
flock -n 9 || exit 1
while true; do
    poll
    sleep 120
done
