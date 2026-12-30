# Portfolio on Altare

**Already live?** Follow [Upgrade the existing installation](#upgrade-the-existing-installation) once. For a new installation, start at [step 1](#1-check-the-sandbox-and-choose-a-domain). Both paths finish with [Enable automatic releases](#enable-automatic-releases).

| Service | Address | Managed by |
| --- | --- | --- |
| Public website | `https://akash.doodle-ai.me` | Altare |
| Portfolio Nginx | `0.0.0.0:26923` over HTTP | `/etc/portfolio/supervisord.conf` |
| Portfolio Next.js and API routes | `127.0.0.1:3001` | The same portfolio Supervisor |
| `portfolio-pull` | Outbound HTTPS to GitHub | The same portfolio Supervisor |
| CineWatch frontend and backend | `127.0.0.1:3000` and `127.0.0.1:8000` | Existing CineWatch Supervisor |
| Sync AI frontend and backend | `127.0.0.1:3002` and `127.0.0.1:8001` | Existing Sync AI Supervisor |

The portfolio has its own Nginx master, PID files, Supervisor socket, logs and login hook. Keep the other apps and Altare's startup command unchanged. DNS and sandbox restarts are separate from releases.

## Pull-based CI/CD

1. [GitHub Actions](.github/workflows/portfolio.yml) runs on pull requests to `master`, pushes to `master` and manual requests. It uses GitHub's Ubuntu 24.04 ARM64 runners to check the release scripts, build Next.js with Node 22 and test the admin API against a local Supabase stand-in. A newer run supersedes older checks for the same event and ref. PRs and manual checks cannot cancel a push release. Actions needs only read access. Keep production credentials and SSH keys off the runner.
2. Once enabled, the [watcher](deploy/altare/watch.sh) checks the public [PortFolio repository](https://github.com/asthetix07/PortFolio) every 120 seconds. [release.py](deploy/altare/release.py) requires successful, completed **push** CI for the exact current `master` SHA in that repository. PR checks and manual runs alone cannot deploy. Restrict who can push and review workflow changes before merging.
3. [build.sh](deploy/altare/build.sh) fetches that commit into the inactive `blue/app` or `green/app` directory under `/opt/portfolio-releases`. The `portfolio` account runs Git and npm. Each release copies the server environment file, runs `npm ci` and builds locally. The original installation stays at `/opt/portfolio` as `bootstrap`.
4. The watcher rechecks the branch and CI, switches the `current` symlink atomically and restarts only the `portfolio` worker. Expect a short interruption. It checks for HTTP 200 on the homepage and HTTP 401 on the signed-out session endpoint through Nginx. Failed health checks trigger application rollback and pause releases. A failed build leaves the active app running. A superseded commit is skipped.

Admin edits write directly to Supabase and need no deployment. Application rollback leaves database rows and Cloudinary uploads unchanged. Preserve backups separately.

### Server configuration

Use Ubuntu with the shared sandbox's Node 22 installation, npm, Git, Python 3, Supervisor, Nginx, curl, util-linux and coreutils. Allow outbound access to GitHub, its API, npm, Google Fonts and the configured service providers. Check disk and memory for the bootstrap copy, two builds, dependencies and cache.

Keep `/opt/portfolio/.env.local` private, owned by `portfolio:portfolio` with mode 600. It supplies the following settings.

| Purpose | Variable names |
| --- | --- |
| Server-side database access | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` |
| Dashboard login and signed session | `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` |
| Image uploads | `CLOUDINARY_URL` |
| Contact form | `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, optional `EMAILJS_PRIVATE_KEY` |
| Optional page protection | `PAGE_ACCESS_PASSWORD` if protected routes are enabled |

Use a dedicated random session secret. Only the Supabase URL is public. The existing tables are `blogs`, `projects`, `work_experiences`, `technical_skills` and `gallery`. Each needs a unique primary key `id`. The admin API reads and updates these tables through the server client. It needs no new columns.

## Upgrade the existing installation

Run this once to migrate from the earlier archive deployment. The commands preserve the existing app and environment file. You can install the watcher before merging the PR that adds the workflow. The first automatic release replaces the live local snapshot with the approved Git revision, so check for uncommitted features you want to retain.

From the reviewed project directory in Windows PowerShell, copy just the deployment bundle to a fresh private staging directory. Use the primary SSH port and verify the host fingerprint.

```powershell
$key = Join-Path $HOME '.ssh\altare_ed25519'
$sshHost = Read-Host 'Altare SSH hostname'
$sshPort = Read-Host 'Primary SSH port'
$target = "root@$sshHost"
ssh.exe -o IdentitiesOnly=yes -i $key -p $sshPort $target 'mkdir -m 700 /root/portfolio-pull-setup'
if ($LASTEXITCODE -ne 0) { throw 'Check SSH or the existing staging directory.' }
scp.exe -r -o IdentitiesOnly=yes -i $key -P $sshPort .\deploy\altare "${target}:/root/portfolio-pull-setup/"
if ($LASTEXITCODE -ne 0) { throw 'Deployment bundle upload failed.' }
ssh.exe -o IdentitiesOnly=yes -i $key -p $sshPort $target
```

Run in the Altare root shell. Review any local Supervisor customizations before replacing the file. Check each command and stop on failure. Updating the worker directory briefly restarts Next.js.

```bash
cd /root/portfolio-pull-setup/altare
conf=/etc/portfolio/supervisord.conf
supervisorctl -c "$conf" status
df -h /opt
free -h
stat -c '%a %U:%G' /opt/portfolio/.env.local
diff -u "$conf" supervisord.conf
```

Expect the new worker directory and `portfolio-pull` program in the diff. Save the previous configuration, install the reviewed files and update just those programs.

```bash
cp -n "$conf" /etc/portfolio/supervisord.before-pull.conf &&
bash setup-pull.sh &&
supervisorctl -c "$conf" reread &&
supervisorctl -c "$conf" update portfolio portfolio-pull
supervisorctl -c "$conf" status
readlink /opt/portfolio-releases/current
```

The link should show `bootstrap`. Leave the earlier upload and DNS setup alone. Continue to [Enable automatic releases](#enable-automatic-releases).

## Enable automatic releases

In the Altare root shell, verify that all three portfolio programs are running and the original site responds before enabling updates.

```bash
cd /etc/portfolio
supervisorctl -c /etc/portfolio/supervisord.conf status
curl -fsSI --max-time 20 http://127.0.0.1:26923/
curl -si --max-time 10 http://127.0.0.1:26923/api/admin-verify
runuser -u portfolio -- env HOME=/opt/portfolio GIT_TERMINAL_PROMPT=0 python3 -I release.py "$(cat deployed)"
```

Expect 200, 401 and the approved SHA for the first release. Before the first merge, a waiting message is expected. GitHub may return 404 until the workflow exists on `master`. If this persists after merging, check [Actions](https://github.com/asthetix07/PortFolio/actions/workflows/portfolio.yml) and repository access. Enable polling once ready.

```bash
touch /etc/portfolio/enabled
tail -f /var/log/portfolio/pull.log
```

After the healthy release message, press Ctrl+C to leave the log and verify the SHA against the successful push run.

```bash
cat /etc/portfolio/deployed
readlink /opt/portfolio-releases/current
runuser -u portfolio -- git -C /opt/portfolio-releases/current rev-parse HEAD
supervisorctl -c /etc/portfolio/supervisord.conf status
curl -fsSI https://akash.doodle-ai.me/
curl -si 'https://akash.doodle-ai.me/api/admin-content?table=blogs'
```

The public homepage should return 200 and the signed-out content request should return 401. Sign in over HTTPS and check the lists, prefilled fields and Cancel action. A blog title edit preserves its slug. Project URLs follow their titles.

### Pause, recover and roll back

- To pause new deployments, move `/etc/portfolio/enabled` to `/etc/portfolio/paused`. Wait for any current switch or recovery to finish. Check `tail -n 80 /var/log/portfolio/{pull,next,nginx}.log`. A failed deployment also moves the marker automatically.
- After resolving the problem, run `mv /etc/portfolio/paused /etc/portfolio/enabled`. A failed GitHub check or temporary network error leaves the current release in place. A failed push run can be rerun in Actions.
- To change environment settings, edit the source file at `/opt/portfolio/.env.local` privately. The next approved commit picks up the changes. Previous builds retain their original settings, so check them before rollback.
- Changes to privileged scripts or Supervisor settings require a separate reviewed installation. Pause polling, wait for an idle watcher, stop `portfolio-pull`, then repeat the bundle installation from a fresh staging directory. Use `reread`, `update` and start `portfolio-pull` if stopped. Resume only after checking status. The watcher never installs privileged files from Git.

For manual recovery, `/etc/portfolio/rollback` records the previous target and SHA. Only reuse a previous slot if its build and SHA still match. A later build can reuse that directory. The original `bootstrap` remains available. Run this block in a Bash subshell as root **while paused**, after the watcher is idle.

```bash
(
  set -eu
  cd /opt/portfolio-releases
  test ! -e /etc/portfolio/enabled
  read -r slot sha < /etc/portfolio/rollback
  case "$slot" in
    bootstrap) test "$sha" = bootstrap ;;
    blue/app|green/app) test "$(runuser -u portfolio -- git -C "$PWD/$slot" rev-parse HEAD)" = "$sha" ;;
    *) exit 1 ;;
  esac
  test -s "$slot/.next/BUILD_ID"
  ln -sfnT "$slot" next
  mv -Tf next current
  supervisorctl -c /etc/portfolio/supervisord.conf restart portfolio
  curl -fsS --max-time 20 http://127.0.0.1:26923/ -o /dev/null
  test "$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' http://127.0.0.1:26923/api/admin-verify)" = 401
  echo "$sha" > /etc/portfolio/deployed
)
```

Keep releases paused until the fix has passed push CI. If the original migration itself failed, restore the saved Supervisor file, then run `supervisorctl -c /etc/portfolio/supervisord.conf reread` and `supervisorctl -c /etc/portfolio/supervisord.conf update` to return to the original worker directory.

## 1. Check the sandbox and choose a domain

1. Open the existing Altare sandbox. Under **Network → Allocations**, confirm `sg-sgp11.altare.global:26923` is assigned to this sandbox, unused by any domain or service, and separate from CineWatch. Keep SSH as primary. Do not click **Set primary** on 26923.
2. Copy the SSH hostname and primary SSH port from **Settings → SSH** or **Overview**. Use that pair for file transfer. Port 26923 is for Nginx.
3. The [site settings](src/resources/once-ui.config.ts#L17) use `https://akash.doodle-ai.me` for metadata, robots and the sitemap. Confirm you can edit the DNS records for `doodle-ai.me`.
4. Check that the local `.env.local` has the production Supabase URL and secret key, Cloudinary URL, EmailJS settings and admin credentials including `ADMIN_SESSION_SECRET`. It travels separately over SSH. Keep it private. The build needs the Supabase settings and outbound access for Google Fonts.
5. Check **Settings → General → Pause when idle** if the site should stay available. See [Altare sandbox behavior](https://docs.altare.gg/sandboxes).

## 2. Upload once from Windows PowerShell

Use the existing SSH key registered with Altare. The example uses the local `altare_ed25519` key. Adjust the path if you use a different key. Verify any new SSH host fingerprint against a trusted copy before accepting it.

Build a fresh bootstrap archive from the local files, including any uncommitted app changes. Subsequent deployments use Git.

```powershell
Set-Location 'C:\Users\AKASH\Desktop\portfolio'
New-Item -ItemType Directory -Force -Path .\build | Out-Null
tar.exe -czf .\build\portfolio.tar.gz src public package.json package-lock.json next.config.mjs tsconfig.json deploy/altare
if ($LASTEXITCODE -ne 0) { throw 'Packaging failed' }
```

Run the following in PowerShell. Enter only the SSH hostname and port at the prompts. The command makes a private staging directory and stops if it already exists.

```powershell
Set-Location 'C:\Users\AKASH\Desktop\portfolio'
$key = Join-Path $HOME '.ssh\altare_ed25519'
$sshHost = Read-Host 'Altare SSH hostname'
$sshPort = Read-Host 'Primary SSH port'
$target = "root@$sshHost"
if ($sshPort -in '26923','3001','3000') { throw 'Use the primary SSH port from Altare.' }
foreach ($file in @($key, '.\build\portfolio.tar.gz', '.\.env.local')) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file" }
}
ssh.exe -o IdentitiesOnly=yes -i $key -p $sshPort $target 'mkdir -m 700 /root/portfolio-upload'
if ($LASTEXITCODE -ne 0) { throw 'Check the SSH connection and staging directory.' }
scp.exe -o IdentitiesOnly=yes -i $key -P $sshPort .\build\portfolio.tar.gz .\.env.local "${target}:/root/portfolio-upload/"
if ($LASTEXITCODE -ne 0) { throw 'Upload failed. Check the staging directory before retrying.' }
scp.exe -r -o IdentitiesOnly=yes -i $key -P $sshPort .\deploy "${target}:/root/portfolio-upload/"
if ($LASTEXITCODE -ne 0) { throw 'Deployment script upload failed.' }
ssh.exe -o IdentitiesOnly=yes -i $key -p $sshPort $target
```

The last command opens the Linux shell. For a retry after a failed upload, check `/root/portfolio-upload` first. If it is your fresh staging directory and installation has not begun, rerun the SCP and SSH lines only.

## 3. Check the server before installing

Run in the **Altare root shell**. Keep this session open during the build.

```bash
whoami
supervisorctl -c /etc/cinewatch/supervisord.conf status
grep -E '^[[:space:]]*listen' /etc/cinewatch/nginx.conf
ss -lntp | grep -E ':(3000|3001|8000|26923) ' || true
/usr/local/bin/node -v
df -h /opt
free -h
```

Expect CineWatch to be running and 3001 and 26923 to be free. Stop if CineWatch already uses either requested port. Check the Altare resource panel too. A Next.js build can temporarily compete with CineWatch for CPU and memory. Choose a quiet time. The installer expects the existing Node 22 or newer, Nginx and Supervisor setup from the CineWatch guide.

## 4. Install, build and start

Run this once in the **Altare root shell**. SCP copies the deployment files directly. The installer uses Python's tarfile module to read the application files from the archive. If the earlier tar command failed with `Cannot mkdir`, copy just the updated `deploy` directory using the recursive SCP command in step 2. Keep the existing archive and environment file.

```bash
cd /root/portfolio-upload &&
ls -l deploy/altare &&
bash -n deploy/altare/install.sh &&
bash deploy/altare/install.sh
```

The [installer](deploy/altare/install.sh) checks the ports and existing paths, creates an unprivileged `portfolio` account, extracts the app to `/opt/portfolio` and moves the uploaded environment file there with mode 600. It runs `npm ci` and `npm run build` as that account. The Windows build and dependencies stay on Windows.

It installs [nginx.conf](deploy/altare/nginx.conf) and [supervisord.conf](deploy/altare/supervisord.conf) under `/etc/portfolio`, runs `nginx -t`, starts Supervisor and checks both HTTP listeners. After both checks succeed, it installs [portfolio.sh](deploy/altare/portfolio.sh) in `/etc/profile.d/`.

Verify the result before changing DNS.

```bash
supervisorctl -c /etc/portfolio/supervisord.conf status
curl -fsSI http://127.0.0.1:3001/
curl -fsSI http://127.0.0.1:26923/
curl -si http://127.0.0.1:26923/api/admin-verify
supervisorctl -c /etc/cinewatch/supervisord.conf status
```

Expect `portfolio`, `portfolio-nginx` and `portfolio-pull` to show `RUNNING`, both homepages to return 200, and the signed-out admin check to return 401 with `{"authenticated":false}`. The watcher waits for the enable marker. Other apps should remain running.

## 5. Bind akash.doodle-ai.me to port 26923

1. In **Network → Domains → Add custom domain**, enter `akash.doodle-ai.me`. Select **HTTPS** and destination **26923**. See [Altare's HTTPS routing instructions](https://docs.altare.gg/platform/connecting).
2. Open the DNS records for `doodle-ai.me` at your DNS provider. Add any verification TXT records shown by Altare. If `akash` already points to a live site, save its current target and use Altare's live migration option if offered.
3. For the CNAME, use host `akash` if the provider appends `doodle-ai.me` automatically. Otherwise enter `akash.doodle-ai.me`. Copy the exact target shown by Altare without a scheme, port or path. Leave the `cinewatch` record, SSH and unrelated records unchanged.
4. Use **Check now** if shown and wait for the domain and certificate to be active. Altare terminates TLS. Nginx speaks HTTP on the assigned port. Sign in to the admin page only over the HTTPS domain.

## 6. Test from Windows and verify startup

Open a second PowerShell window.

```powershell
$site = 'akash.doodle-ai.me'
Resolve-DnsName $site
curl.exe -fsSI "https://$site/"
curl.exe -fsS "https://$site/robots.txt"
curl.exe -si "https://$site/api/admin-verify"
```

Check the homepage, gallery, projects and contact page in a browser. Confirm the projects and gallery data load, and verify CineWatch and Sync AI still open. Finish with [Enable automatic releases](#enable-automatic-releases).

**A sandbox restart interrupts all hosted sites and SSH.** Reserve this check for a planned maintenance window. The Ubuntu sandbox uses a root login shell that loads `/etc/profile.d/portfolio.sh`. This hook starts the portfolio Supervisor if it is missing. Supervisor restarts individual programs after a crash.

1. In Altare, select **Power → Restart**. This may also be needed to activate a newly added allocation.
2. Once the sandbox is running, repeat the public HTTPS checks **before logging back in over SSH or opening a console shell**. Check CineWatch and Sync AI too. A root login can run the hooks and hide a failed boot.
3. Reconnect and check both Supervisor instances and `tail -n 30 /var/log/portfolio/startup.log`. If the site works only after login, the hook did not establish unattended startup. Keep Altare's original startup command intact and confirm with Altare which boot shell or startup hook your sandbox supports.

## Recovery and logs

If dependency installation or the build failed **after** the environment file moved and **before** `/etc/portfolio` was created, fix the cause, then run `bash /root/portfolio-upload/deploy/altare/install.sh --resume`. This reuses `/opt/portfolio`. Edit its `.env.local` privately if needed.

For failures after the build, check the relevant service before restarting it.

```bash
nginx -t -c /etc/portfolio/nginx.conf
supervisorctl -c /etc/portfolio/supervisord.conf status
tail -n 40 /var/log/portfolio/{supervisord,next,nginx}.log
ps -C supervisord -o pid,args
```

- If the relevant Supervisor is absent, start only that instance with `supervisord -c /etc/portfolio/supervisord.conf` or `supervisord -c /etc/cinewatch/supervisord.conf`. Starting the same instance twice can cause port conflicts.
- If the installer stopped before installing the login hook, repeat the two local HTTP checks after recovery, then run `install -m 644 /root/portfolio-upload/deploy/altare/portfolio.sh /etc/profile.d/portfolio.sh`.
- If 3001 works and 26923 fails, inspect the portfolio Nginx log. If both work locally and public HTTPS fails, check the domain's destination port, certificate and allocation. Never stop all Nginx or Node processes to free a port.
- To restart only the portfolio application, use `supervisorctl -c /etc/portfolio/supervisord.conf restart portfolio`.
- To take the portfolio offline, remove or repoint only its domain, rename `/etc/profile.d/portfolio.sh` to `/etc/profile.d/portfolio.sh.disabled`, then run `supervisorctl -c /etc/portfolio/supervisord.conf shutdown`. This leaves the files in place.
