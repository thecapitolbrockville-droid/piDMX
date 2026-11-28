#!/usr/bin/env bash
# piDMX installer for Raspberry Pi OS (Bookworm, 64-bit recommended).
#   curl -fsSL https://github.com/thecapitolbrockville-droid/piDMX-releases/releases/latest/download/install-pi.sh | sudo bash
#   sudo ./deploy/install-pi.sh                       latest release from the internet
#   sudo ./deploy/install-pi.sh --bundle pidmx-0.3.0.tgz    a bundle you already have
#   sudo ./deploy/install-pi.sh --from-source         build this checkout (needs the full repo)
#   options: --hostname pidmx  --hotspot "MyPassword"  --no-start (used when building the Pi image)
# After this, phones on the same Wi-Fi open http://pidmx.local (or the Pi's IP address).
# piDMX then keeps itself up to date (Setup > Updates), always keeping the previous version.
set -euo pipefail

FEED="${PIDMX_UPDATE_FEED:-https://github.com/thecapitolbrockville-droid/piDMX-releases/releases/latest/download/latest.json}"
HOSTNAME_NEW=""; HOTSPOT_PASS=""; BUNDLE=""; FROM_SOURCE=0; START=1
while [[ $# -gt 0 ]]; do
  case "$1" in
    --hostname) HOSTNAME_NEW="$2"; shift 2;;
    --hotspot) HOTSPOT_PASS="$2"; shift 2;;
    --bundle) BUNDLE="$(realpath "$2")"; shift 2;;
    --from-source) FROM_SOURCE=1; shift;;
    --no-start) START=0; shift;;
    *) echo "Unknown option $1"; exit 1;;
  esac
done
[[ $EUID -eq 0 ]] || { echo "Run with sudo"; exit 1; }
HERE="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || pwd)"

echo "== Node.js 22"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
apt-get install -y avahi-daemon curl tar alsa-utils   # alsa-utils: arecord, for music sync from a USB mic or line-in

echo "== piDMX user"
id pidmx >/dev/null 2>&1 || useradd --system --home /var/lib/pidmx --shell /usr/sbin/nologin pidmx
usermod -aG dialout,audio pidmx
mkdir -p /opt/pidmx/versions /var/lib/pidmx

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
if [[ $FROM_SOURCE -eq 1 ]]; then
  echo "== Building from source"
  SRC="$(cd "$HERE/.." && pwd)"
  (cd "$SRC" && npm ci --no-audit --no-fund && node tools/make-release.mjs)
  BUNDLE="$(ls "$SRC"/build/release/pidmx-*.tgz | head -1)"
elif [[ -z "$BUNDLE" ]]; then
  echo "== Downloading the latest piDMX"
  curl -fsSL "$FEED" -o "$TMP/latest.json"
  URL="$(node -p "require('$TMP/latest.json').bundle.url")"; SUM="$(node -p "require('$TMP/latest.json').bundle.sha256")"
  curl -fsSL "$URL" -o "$TMP/pidmx.tgz"
  echo "$SUM  $TMP/pidmx.tgz" | sha256sum -c -
  BUNDLE="$TMP/pidmx.tgz"
fi

echo "== Installing $(basename "$BUNDLE")"
mkdir -p "$TMP/app" && tar -xzf "$BUNDLE" -C "$TMP/app"
VER="$(tr -d '[:space:]' < "$TMP/app/VERSION")"
rm -rf "/opt/pidmx/versions/$VER" && mv "$TMP/app" "/opt/pidmx/versions/$VER"
install -m 755 "/opt/pidmx/versions/$VER/launcher.mjs" /opt/pidmx/launcher.mjs
PREV="$(node -e "try{const s=require('/opt/pidmx/state.json');if(s.current!=='$VER')console.log(s.current)}catch{}" || true)"
node -e "require('fs').writeFileSync('/opt/pidmx/state.json', JSON.stringify({current:'$VER',previous:'$PREV'||null,pending:null,bad:[],rolledBack:null},null,2))"
chown -R pidmx:pidmx /opt/pidmx /var/lib/pidmx

echo "== USB-DMX rule and service"
mkdir -p /etc/udev/rules.d
install -m 644 "/opt/pidmx/versions/$VER/deploy/99-pidmx-dmx.rules" /etc/udev/rules.d/99-pidmx-dmx.rules 2>/dev/null || cp "$HERE/99-pidmx-dmx.rules" /etc/udev/rules.d/ 2>/dev/null || true
udevadm control --reload-rules 2>/dev/null && udevadm trigger 2>/dev/null || true
install -m 644 "/opt/pidmx/versions/$VER/deploy/pidmx.service" /etc/systemd/system/pidmx.service 2>/dev/null || cp "$HERE/pidmx.service" /etc/systemd/system/
systemctl daemon-reload 2>/dev/null || true
systemctl enable pidmx
[[ $START -eq 1 ]] && systemctl restart pidmx

if [[ -n "$HOSTNAME_NEW" ]]; then
  echo "== Hostname $HOSTNAME_NEW"
  echo "$HOSTNAME_NEW" > /etc/hostname
  sed -i "s/127.0.1.1.*/127.0.1.1\t$HOSTNAME_NEW/" /etc/hosts
  [[ $START -eq 1 ]] && hostnamectl set-hostname "$HOSTNAME_NEW" && systemctl restart avahi-daemon
fi

if [[ -n "$HOTSPOT_PASS" ]]; then
  echo "== Wi-Fi hotspot 'piDMX' (used when no known Wi-Fi is around)"
  nmcli connection delete pidmx-hotspot >/dev/null 2>&1 || true
  nmcli connection add type wifi ifname wlan0 con-name pidmx-hotspot autoconnect yes ssid piDMX \
    802-11-wireless.mode ap 802-11-wireless.band bg ipv4.method shared \
    wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$HOTSPOT_PASS" connection.autoconnect-priority -10
fi

echo
echo "piDMX $VER is installed. Open http://$(cat /etc/hostname).local on the PC (setup) or a phone (play)."
echo "Logs: journalctl -u pidmx -f"
