#!/usr/bin/env bash
# piDMX one-command installer for Raspberry Pi OS (Bookworm, 64-bit recommended).
#   sudo ./deploy/install-pi.sh                 install or update, keep the hostname
#   sudo ./deploy/install-pi.sh --hostname pidmx --hotspot "MyPassword"
# After this, phones on the same Wi-Fi open http://pidmx.local (or the Pi's IP address).
set -euo pipefail

HOSTNAME_NEW=""; HOTSPOT_PASS=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --hostname) HOSTNAME_NEW="$2"; shift 2;;
    --hotspot) HOTSPOT_PASS="$2"; shift 2;;
    *) echo "Unknown option $1"; exit 1;;
  esac
done
[[ $EUID -eq 0 ]] || { echo "Run with sudo"; exit 1; }
SRC="$(cd "$(dirname "$0")/.." && pwd)"

echo "== Node.js"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
apt-get install -y avahi-daemon rsync alsa-utils   # alsa-utils: arecord, for music sync from a USB mic or line-in

echo "== piDMX user and files"
id pidmx >/dev/null 2>&1 || useradd --system --home /var/lib/pidmx --shell /usr/sbin/nologin pidmx
usermod -aG dialout,audio pidmx
mkdir -p /opt/pidmx /var/lib/pidmx
rsync -a --delete --exclude node_modules --exclude .git "$SRC/" /opt/pidmx/
cd /opt/pidmx
npm ci --no-audit --no-fund
npm run build
chown -R pidmx:pidmx /var/lib/pidmx

echo "== USB-DMX rule"
install -m 644 deploy/99-pidmx-dmx.rules /etc/udev/rules.d/99-pidmx-dmx.rules
udevadm control --reload-rules && udevadm trigger || true

echo "== Service"
install -m 644 deploy/pidmx.service /etc/systemd/system/pidmx.service
systemctl daemon-reload
systemctl enable --now pidmx
systemctl restart pidmx

if [[ -n "$HOSTNAME_NEW" ]]; then
  echo "== Hostname $HOSTNAME_NEW"
  hostnamectl set-hostname "$HOSTNAME_NEW"
  sed -i "s/127.0.1.1.*/127.0.1.1\t$HOSTNAME_NEW/" /etc/hosts
  systemctl restart avahi-daemon
fi

if [[ -n "$HOTSPOT_PASS" ]]; then
  echo "== Wi-Fi hotspot 'piDMX' (used when no known Wi-Fi is around)"
  nmcli connection delete pidmx-hotspot >/dev/null 2>&1 || true
  nmcli connection add type wifi ifname wlan0 con-name pidmx-hotspot autoconnect yes ssid piDMX \
    802-11-wireless.mode ap 802-11-wireless.band bg ipv4.method shared \
    wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$HOTSPOT_PASS" connection.autoconnect-priority -10
fi

echo
echo "piDMX is running. Open http://$(hostname).local on the PC (setup) or a phone (play)."
echo "Logs: journalctl -u pidmx -f"
