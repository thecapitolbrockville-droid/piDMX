#!/bin/bash -e
# Puts piDMX into the Raspberry Pi image: Node.js, the piDMX service on port 80, the USB-DMX rule,
# and the hostname "pidmx", so a freshly flashed Pi is reachable at http://pidmx.local
# files/pidmx.tgz and files/install-pi.sh are copied in by .github/workflows/release.yml
install -m 644 files/pidmx.tgz "${ROOTFS_DIR}/tmp/pidmx.tgz"
install -m 755 files/install-pi.sh "${ROOTFS_DIR}/tmp/install-pi.sh"
on_chroot << CHROOT
bash /tmp/install-pi.sh --bundle /tmp/pidmx.tgz --no-start --hostname pidmx
rm -f /tmp/pidmx.tgz /tmp/install-pi.sh
CHROOT
