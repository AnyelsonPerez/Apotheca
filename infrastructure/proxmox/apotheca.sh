#!/usr/bin/env bash
# Copyright (c) 2021-2026 community-scripts ORG
# Author: AnyelsonPerez
# License: MIT
# Source: https://github.com/AnyelsonPerez/Apotheca

# Standalone Proxmox LXC installer for Apotheca.
# Installs natively in the container (no Docker, no nesting).
set -euo pipefail

# -- Colors --
YW=$(printf "\033[33m")
RD=$(printf "\033[01;31m")
GN=$(printf "\033[1;92m")
CL=$(printf "\033[m")
BGN=$(printf "\033[4;92m")
BL=$(printf "\033[36m")

APP="Apotheca"
REPO="https://github.com/AnyelsonPerez/Apotheca.git"
INSTALL_DIR="/opt/apotheca"
DATA_DIR="/var/lib/apotheca"

# -- Header --
header_info() {
  clear
  printf "\n"
  printf "    ___                    __     __\n"
  printf "   /   |    ____   ____   / /_   / /_   ___   _____  ____ _\n"
  printf "  / /| |   / __ \\ / __ \\ / __/  / __ \\ / _ \\ / ___/ / __  /\n"
  printf " / ___ |  / /_/ // /_/ // /_   / / / //  __// /__  / /_/ /\n"
  printf "/_/  |_| / .___/ \\____/ \\__/  /_/ /_/ \\___/ \\___/  \\__,_/\n"
  printf "        /_/\n"
  printf "      Self-hosted pharmacy management\n\n"
}

# -- Helpers --
msg_info() { echo -e " ${BL}[INFO]${CL} ${1}"; }
msg_ok()   { echo -e " ${GN}[OK]${CL}   ${1}"; }
msg_error(){ echo -e " ${RD}[ERROR]${CL} ${1}"; exit 1; }

# -- Detect defaults --
DEFAULT_CT_ID=$(pvesh get /cluster/nextid 2>/dev/null | tr -d '"' || echo "200")
DEFAULT_GW=$(ip route | awk '/default/ {print $3; exit}')

# Detect the first bridge on the host (vmbr0 usually)
detect_bridge() {
  local br
  br=$(ip -o link show type bridge | awk -F': ' '{print $2}' | head -1)
  echo "${br:-vmbr0}"
}
BRIDGE=$(detect_bridge)

# Detect rootfs storage: first storage with rootdir content
detect_storage() {
  local stor
  stor=$(pvesm status -content rootdir 2>/dev/null | awk 'NR>1{print $1}' | head -1)
  echo "${stor:-local}"
}
STORAGE=$(detect_storage)

# Detect vztmpl storage
detect_template_storage() {
  local stor
  stor=$(pvesm status -content vztmpl 2>/dev/null | awk 'NR>1{print $1}' | head -1)
  echo "${stor:-local}"
}
TEMPLATE_STORAGE=$(detect_template_storage)

header_info
echo -e "${GN}Welcome to the ${APP} LXC installer!${CL}"
echo ""

# -- Interactive prompts --
read -rp "$(echo -e "${BL}Container ID [${DEFAULT_CT_ID}]: ${CL}")" CT_ID
CT_ID="${CT_ID:-$DEFAULT_CT_ID}"
# Validate container ID is numeric to prevent injection
if [[ ! "$CT_ID" =~ ^[0-9]+$ ]]; then
  msg_error "Invalid container ID '$CT_ID'. Must be a number."
fi

read -rp "$(echo -e "${BL}IP address (CIDR, e.g. 10.10.0.220/24) or DHCP: ${CL}")" CT_IP
if [[ -z "$CT_IP" || "${CT_IP,,}" == "dhcp" ]]; then
  CT_IP="dhcp"
  NET_CONFIG="name=eth0,bridge=${BRIDGE},ip=dhcp"
  msg_info "Using DHCP on bridge ${BRIDGE}"
else
  read -rp "$(echo -e "${BL}Gateway [${DEFAULT_GW}]: ${CL}")" CT_GW
  CT_GW="${CT_GW:-$DEFAULT_GW}"
  NET_CONFIG="name=eth0,bridge=${BRIDGE},ip=${CT_IP},gw=${CT_GW}"
fi

read -rp "$(echo -e "${BL}Disk size (GB) [8]: ${CL}")" CT_DISK
CT_DISK="${CT_DISK:-8}"

echo ""
echo -e "${BGN}Summary:${CL}"
echo -e "  CT ID:       ${CT_ID}"
echo -e "  IP:          ${CT_IP}"
echo -e "  Bridge:      ${BRIDGE}"
echo -e "  Disk:        ${CT_DISK} GB"
echo -e "  Storage:     ${STORAGE}"
echo -e "  Install dir: ${INSTALL_DIR}"
echo -e "  Data dir:    ${DATA_DIR}"
echo ""
read -rp "$(echo -e "${YW}Press Enter to continue, Ctrl+C to abort...${CL}")"

# -- 1. Download template --
msg_info "Updating LXC template cache"
pveam update -q 2>/dev/null || true

# Try to find any debian-12 template already downloaded, otherwise download latest
TEMPLATE=$(pveam list "$TEMPLATE_STORAGE" 2>/dev/null | awk '{print $1}' | grep -E 'debian-12-standard' | sort -V | tail -1 | sed "s|.*:vztmpl/||")
if [[ -z "$TEMPLATE" ]]; then
  TEMPLATE=$(pveam available 2>/dev/null | awk '{print $2}' | grep -E 'debian-12-standard' | sort -V | tail -1)
  if [[ -n "$TEMPLATE" ]]; then
    pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"
  else
    TEMPLATE="debian-12-standard_12.7-1_amd64.tar.zst"
    pveam download "$TEMPLATE_STORAGE" "$TEMPLATE" 2>/dev/null || true
  fi
fi
msg_ok "Template ready"

# -- 2. Create container --
msg_info "Creating LXC container ${CT_ID}"
pct create "$CT_ID" "${TEMPLATE_STORAGE}:vztmpl/${TEMPLATE}" \
  --arch amd64 \
  --hostname apotheca \
  --cores 2 \
  --memory 2048 \
  --swap 512 \
  --rootfs "${STORAGE}:${CT_DISK}" \
  --net0 "$NET_CONFIG" \
  --unprivileged 1 \
  --onboot 1 \
  --start 0
msg_ok "Container ${CT_ID} created"

# -- 3. Start --
msg_info "Starting container"
pct start "$CT_ID"
sleep 5
msg_ok "Container started"

# -- 4. Install system dependencies --
msg_info "Installing system dependencies"
pct exec "$CT_ID" -- bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq; apt-get install -y -qq curl git ca-certificates nginx >/dev/null 2>&1'
msg_ok "Dependencies installed"

# -- 4b. Enable auto-login on console (so LXC console doesn't ask for password) --
msg_info "Enabling console auto-login"
pct exec "$CT_ID" -- bash -c '
  # Remove root password so console login works without credentials
  passwd -d root 2>/dev/null || true

  # In LXC the Proxmox noVNC console uses container-getty@ (-> /dev/pts/1)
  # and pct console uses console-getty (-> /dev/console).
  # serial-getty@tty1 is kept as fallback.
  # Configure all three with --autologin root so neither asks for a password.
  mkdir -p /etc/systemd/system/container-getty@.service.d
  printf "[Service]\nEnvironment=TERM=linux\nExecStart=\nExecStart=-/sbin/agetty --autologin root --noissue --keep-baud - 115200,38400,9600 linux\n" > /etc/systemd/system/container-getty@.service.d/override.conf
  mkdir -p /etc/systemd/system/console-getty.service.d
  printf "[Service]\nEnvironment=TERM=linux\nExecStart=\nExecStart=-/sbin/agetty --autologin root --noissue --keep-baud - 115200,38400,9600 linux\n" > /etc/systemd/system/console-getty.service.d/override.conf
  mkdir -p /etc/systemd/system/serial-getty@tty1.service.d
  printf "[Service]\nExecStart=\nExecStart=-/sbin/agetty --autologin root --noclear %%I \$TERM\n" > /etc/systemd/system/serial-getty@tty1.service.d/autologin.conf
  touch /root/.hushlogin
  systemctl daemon-reload
  systemctl restart container-getty@1.service 2>/dev/null || true
  systemctl restart console-getty.service 2>/dev/null || true
' || true
msg_ok "Console auto-login enabled"

# -- 5. Install uv (manages Python 3.12 itself, no deadsnakes needed) --
msg_info "Installing uv"
pct exec "$CT_ID" -- bash -c 'curl -fsSL https://astral.sh/uv/install.sh | sh'
msg_ok "uv installed"

# -- 6. Clone repo --
msg_info "Cloning Apotheca"
pct exec "$CT_ID" -- bash -c "rm -rf ${INSTALL_DIR}; git clone -q ${REPO} ${INSTALL_DIR}"
msg_ok "Repository cloned"

# -- 6b. Install update script early so it survives any later failure --
msg_info "Installing update script"
pct exec "$CT_ID" -- bash -c "cp ${INSTALL_DIR}/infrastructure/proxmox/update.sh ${INSTALL_DIR}/update.sh && chmod +x ${INSTALL_DIR}/update.sh && ln -sf ${INSTALL_DIR}/update.sh /usr/local/bin/apotheca-update && ln -sf ${INSTALL_DIR}/update.sh /usr/local/bin/update"
msg_ok "Update script installed (run: update or apotheca-update)"

# -- 7. Setup API (uv installs Python 3.12 automatically) --
msg_info "Setting up API (uv will install Python 3.12)"
pct exec "$CT_ID" -- bash -c 'export PATH="/root/.local/bin:$PATH"; cd '"${INSTALL_DIR}"'/apps/api; mkdir -p '"${DATA_DIR}"'; uv sync --no-dev; APOTHECA_DATABASE_PATH='"${DATA_DIR}"'/apotheca.db uv run alembic upgrade head' || msg_error "API setup failed. Check the output above."
msg_ok "API ready"

# -- 8. Build web frontend --
msg_info "Building web frontend"
pct exec "$CT_ID" -- bash -c 'export DEBIAN_FRONTEND=noninteractive; if ! command -v node >/dev/null 2>&1; then curl -fsSL https://deb.nodesource.com/setup_22.x | bash -; apt-get install -y -qq nodejs >/dev/null 2>&1; fi; corepack enable; corepack prepare pnpm@latest --activate; cd '"${INSTALL_DIR}"'; pnpm install --frozen-lockfile; pnpm --filter @apotheca/web build; mkdir -p /var/www/apotheca; cp -r apps/web/dist/* /var/www/apotheca/'
msg_ok "Web frontend built"

# -- 8b. Download APK from GitHub Releases --
msg_info "Downloading APK from GitHub Releases"
pct exec "$CT_ID" -- bash -c 'mkdir -p /var/www/apotheca/downloads; curl -fsSL -o /var/www/apotheca/downloads/apotheca.apk https://github.com/AnyelsonPerez/Apotheca/releases/download/latest/apotheca.apk || echo "APK not available yet - build may still be running"'
msg_ok "APK downloaded"

# -- 9. Configure nginx (copy from repo, validate before restart) --
msg_info "Configuring nginx"
pct exec "$CT_ID" -- bash -c "cp ${INSTALL_DIR}/infrastructure/proxmox/nginx-apotheca.conf /etc/nginx/sites-available/apotheca && ln -sf /etc/nginx/sites-available/apotheca /etc/nginx/sites-enabled/apotheca && rm -f /etc/nginx/sites-enabled/default && nginx -t 2>&1 && systemctl restart nginx" || msg_error "nginx config validation failed. Check: pct exec ${CT_ID} -- nginx -t"
msg_ok "nginx configured (listening on port 49200)"

# -- 10. Create JWT secret + systemd service (copy from repo, verify it started) --
msg_info "Creating JWT secret (/etc/apotheca/apotheca.env)"
pct exec "$CT_ID" -- bash -c 'mkdir -p /etc/apotheca; umask 077; [ -s /etc/apotheca/apotheca.env ] || printf "APOTHECA_JWT_SECRET=%s\n" "$(head -c 48 /dev/urandom | base64)" > /etc/apotheca/apotheca.env; chmod 600 /etc/apotheca/apotheca.env'
msg_ok "JWT secret created (0600, never regenerated)"

msg_info "Creating systemd service"
pct exec "$CT_ID" -- bash -c "cp ${INSTALL_DIR}/infrastructure/proxmox/apotheca-api.service /etc/systemd/system/apotheca-api.service && systemctl daemon-reload && systemctl enable -q apotheca-api && systemctl start apotheca-api"
sleep 2
# Verify the service is actually running, not just started
if ! pct exec "$CT_ID" -- bash -c "systemctl is-active --quiet apotheca-api" 2>/dev/null; then
  pct exec "$CT_ID" -- bash -c "journalctl -u apotheca-api -n 20 --no-pager" 2>/dev/null || true
  msg_error "apotheca-api service failed to start. Check: pct exec ${CT_ID} -- journalctl -u apotheca-api -n 50"
fi
msg_ok "API service created and running (uvicorn on 127.0.0.1:8000, proxied via nginx :49200)"

# -- 11. Health check (through nginx on port 49200, the way clients access it) --
msg_info "Waiting for API health check (port 49200/api/health)"
HEALTHY=0
for i in $(seq 1 30); do
  if pct exec "$CT_ID" -- bash -c "curl -sf http://localhost:49200/api/health" 2>/dev/null; then
    HEALTHY=1
    break
  fi
  printf "."
  sleep 2
done
echo ""

if [ "$HEALTHY" -ne 1 ]; then
  echo ""
  pct exec "$CT_ID" -- bash -c "journalctl -u apotheca-api -n 20 --no-pager" 2>/dev/null || true
  msg_error "API health check failed. Check: pct exec ${CT_ID} -- journalctl -u apotheca-api -n 50"
fi
msg_ok "API is healthy and reachable through nginx on port 49200!"

# Verify nginx is actually listening on 49200
if ! pct exec "$CT_ID" -- bash -c "ss -tlnp | grep -q ':49200'" 2>/dev/null; then
  msg_error "nginx is not listening on port 49200. Check: pct exec ${CT_ID} -- nginx -t && systemctl status nginx"
fi

# -- Done --
if [[ "$CT_IP" == "dhcp" ]]; then
  CT_IP=$(pct exec "$CT_ID" -- ip -4 addr show eth0 | grep -oP '(?<=inet\s)\d+(\.\d+){3}')
fi

echo ""
echo -e "${GN}${APP} has been successfully installed!${CL}"
echo ""
echo -e "  ${BL}Web UI:${CL}    http://${CT_IP%%/*}:49200"
echo -e "  ${BL}API Docs:${CL}  http://${CT_IP%%/*}:49200/api/docs"
echo ""
echo -e "  ${BL}Container:${CL}  pct enter ${CT_ID}"
echo -e "  ${BL}App dir:${CL}    ${INSTALL_DIR}"
echo -e "  ${BL}Data dir:${CL}   ${DATA_DIR}"
echo ""
echo -e "  ${BL}Update:${CL}     apotheca-update"
echo -e "                  (or: bash ${INSTALL_DIR}/update.sh)"
echo ""
echo -e "${YW}Next: Open the Web UI and register your first user.${CL}"
echo -e "${YW}Then visit /app to download the Android APK.${CL}"
echo ""
echo -e "${BL}HTTPS:${CL} Configure TLS at your reverse proxy (e.g. HAProxy)"
echo -e "${BL}       ${CL} Point HAProxy backend to http://${CT_IP%%/*}:49200"
echo ""