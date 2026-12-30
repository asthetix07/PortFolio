#!/bin/bash
# Run as root from /root/portfolio-upload on the existing Ubuntu sandbox.
set -euo pipefail
cd /root/portfolio-upload
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
app=/opt/portfolio
conf=/etc/portfolio
files=deploy/altare

fail() { echo "$*" >&2; exit 1; }

if [[ ${1:-} != --resume ]]; then
    [[ -s portfolio.tar.gz && -s .env.local ]] || fail 'Upload both the archive and .env.local first.'
    for path in "$app" "$conf" /opt/portfolio-releases /etc/profile.d/portfolio.sh /var/log/portfolio /var/lib/portfolio-nginx; do
        [[ ! -e "$path" ]] || fail "$path exists. Check the previous installation first."
    done
    if getent passwd portfolio >/dev/null || getent group portfolio >/dev/null; then
        fail 'An account or group named portfolio already exists.'
    fi
else
    [[ -f "$app/.env.local" && -f "$app/package-lock.json" && ! -e "$conf" ]] ||
        fail 'Use --resume only after a failed npm install or build, before Supervisor setup.'
fi

for exe in /usr/local/bin/node /usr/sbin/nginx /usr/bin/{supervisord,supervisorctl,flock} npm runuser ss curl python3 git timeout nice; do
    command -v "$exe" >/dev/null || fail "Missing $exe. Check the CineWatch prerequisites."
done
for file in nginx.conf supervisord.conf portfolio.sh setup-pull.sh watch.sh build.sh release.py; do
    [[ -s "$files/$file" ]] || fail "Missing $files/$file. Copy the deploy directory using SCP."
done
python3 -I -c 'from tarfile import data_filter' || fail 'Python with tarfile data filtering is required.'
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' ||
    fail 'Expected the Node 22 or newer installation used for this deployment.'
listeners=$(ss -H -lntp '( sport = :3001 or sport = :26923 )')
[[ -z "$listeners" ]] || fail "Port already in use. Leave existing services alone. $listeners"
[[ -r /etc/cinewatch/nginx.conf ]] || fail 'Check that this is the existing CineWatch sandbox.'
if grep -Eq '^[[:space:]]*listen[[:space:]]+([^[:space:]]*:)?(3001|26923)([;[:space:]]|$)' /etc/cinewatch/nginx.conf; then
    fail 'A requested port is reserved by CineWatch.'
fi

if [[ ${1:-} != --resume ]]; then
    useradd --system --user-group --home-dir "$app" --no-create-home --shell /usr/sbin/nologin portfolio
    install -d -o portfolio -g portfolio -m 750 "$app"
    (
        cd "$app"
        # Read the archive through stdin so the app user needs no access to /root.
        runuser -u portfolio -- python3 -I -c '
import sys, tarfile
from pathlib import Path
required = {"package.json", "package-lock.json", "next.config.mjs", "tsconfig.json"}
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|gz") as archive:
    for item in archive:
        if item.isfile() and (item.name in required or item.name.startswith(("src/", "public/"))):
            archive.extract(item, filter="data")
for name in required | {"src/resources/once-ui.config.ts"}:
    if not Path(name).is_file():
        sys.exit("Missing app file: " + name)
'
    ) < portfolio.tar.gz
    chmod 600 .env.local
    mv .env.local "$app/.env.local"
    chown portfolio:portfolio "$app/.env.local"
fi

(
    cd "$app"
    runuser -u portfolio -- env HOME="$app" npm ci --include=dev --no-audit --no-fund
    runuser -u portfolio -- env HOME="$app" NEXT_TELEMETRY_DISABLED=1 npm run build
    test -s .next/BUILD_ID
)

install -d -m 750 "$conf" /var/log/portfolio
install -d -o www-data -g www-data -m 700 /var/lib/portfolio-nginx
install -m 600 "$files/nginx.conf" "$conf/"
bash "$files/setup-pull.sh"
nginx -t -c "$conf/nginx.conf"
supervisord -c "$conf/supervisord.conf"
sleep 8
supervisorctl -c "$conf/supervisord.conf" status
curl -fsSI --max-time 30 http://127.0.0.1:3001/
curl -fsSI --max-time 30 http://127.0.0.1:26923/
sh -n "$files/portfolio.sh"
install -m 644 "$files/portfolio.sh" /etc/profile.d/portfolio.sh
echo 'Local checks passed. Connect the HTTPS domain to 26923 and test a restart.'
