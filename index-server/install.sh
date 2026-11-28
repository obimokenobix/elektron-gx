#!/usr/bin/env bash
# HyperSearch-Index auf einem frischen Ubuntu/Debian-Server einrichten.
# Aufruf:  curl -fsSL https://raw.githubusercontent.com/obimokenobix/elektron-gx/main/index-server/install.sh | sudo bash -s -- suche.deinedomain.at
set -euo pipefail
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then read -rp "Domain für den Index (z. B. suche.deinedomain.at): " DOMAIN < /dev/tty; fi
if ! command -v docker >/dev/null; then
  echo "→ Docker wird installiert …"
  curl -fsSL https://get.docker.com | sh
fi
apt-get install -y git >/dev/null 2>&1 || true
if [ -d /opt/elektron-gx ]; then git -C /opt/elektron-gx pull --ff-only; else git clone --depth 1 https://github.com/obimokenobix/elektron-gx /opt/elektron-gx; fi
cd /opt/elektron-gx/index-server
echo "DOMAIN=$DOMAIN" > .env
docker compose up -d --build
echo
echo "✓ HyperSearch-Index läuft. In ein paar Minuten erreichbar unter: https://$DOMAIN"
echo "  Diese Adresse in Volt eintragen: GX Control → Design → Eigener Suchindex"
