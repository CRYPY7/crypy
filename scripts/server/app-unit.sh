#!/usr/bin/env bash
# CRYPY — write the systemd units: the website on a given port (crypy@3000 or crypy@3001) and, since S4, the background
# worker as its own service (crypy-worker, port 3100 on this machine only; nginx never sends visitors to it). Used by
# setup.sh and update.sh; safe to run again. Two ports let an update start the new website beside the old one (no gap
# for visitors). Each instance reads its build folder from .crypy-instance-<port>.env, the worker from
# .crypy-worker.env (CRYPY_DIST_DIR=.next-a or .next-b). The website and the worker each take a share of the
# providers' per-second limits (CRYPY_RATE_SHARE 0.7 and 0.3); daily budgets are shared through the database.
set -euo pipefail
APP_DIR="/opt/crypy/app"
APP_USER="crypy"
[ "$(id -u)" -eq 0 ] || { echo "Run as root."; exit 1; }

unit="$(cat <<UNIT
[Unit]
Description=CRYPY web app on port %i
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=${APP_USER}
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=CRYPY_INSTANCE_PORT=%i
Environment=CRYPY_ROLE=web
Environment=CRYPY_RATE_SHARE=0.7
EnvironmentFile=-${APP_DIR}/.crypy-instance-%i.env
ExecStart=/usr/bin/node ${APP_DIR}/node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port %i
Restart=always
RestartSec=5
# Pages stream for a while: give a stopping instance time to finish them.
TimeoutStopSec=30
# Hardening: the app can only write to its own folder.
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=${APP_DIR}
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
)"
worker="$(cat <<UNIT
[Unit]
Description=CRYPY background worker (alerts, scans of saved lists, payments, health checks)
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=${APP_USER}
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=CRYPY_ROLE=worker
Environment=CRYPY_RATE_SHARE=0.3
# Site health 2026-12-09 (memory 5–9% free on the 2 GB server): the worker serves no pages, so its JavaScript heap is
# kept to 384 MB (Node's own default on 2 GB is about 512 MB); garbage is then collected sooner instead of piling up.
# (update.sh rewrites .crypy-worker.env on every update, so change the number here.)
Environment=NODE_OPTIONS=--max-old-space-size=384
EnvironmentFile=-${APP_DIR}/.crypy-worker.env
ExecStart=/usr/bin/node ${APP_DIR}/node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100
Restart=always
RestartSec=5
TimeoutStopSec=30
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=${APP_DIR}
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
)"
changed=0
write_unit() {
  if [ ! -f "$1" ] || [ "$(cat "$1")" != "$2" ]; then
    printf '%s\n' "$2" > "$1"
    changed=1
  fi
}
write_unit /etc/systemd/system/crypy@.service "$unit"
write_unit /etc/systemd/system/crypy-worker.service "$worker"
if [ "$changed" = 1 ]; then systemctl daemon-reload; fi
