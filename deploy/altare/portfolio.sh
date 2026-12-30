# Sourced by the sandbox's root login shell. Keep the SSH shell usable on failure.
if [ "$(id -u)" = 0 ] && [ -f /etc/portfolio/supervisord.conf ]; then
    /usr/bin/flock -n -o /run/portfolio-boot.lock /bin/sh -c '
        conf=/etc/portfolio/supervisord.conf
        if ! /usr/bin/supervisorctl -c "$conf" pid 2>/dev/null |
             grep -Eq "^[1-9][0-9]*$"; then
            echo "$(date -Is) Starting portfolio Supervisor"
            /usr/bin/supervisord -c "$conf"
        fi
    ' </dev/null >>/var/log/portfolio/startup.log 2>&1 || true
fi
