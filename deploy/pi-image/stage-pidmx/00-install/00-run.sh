#!/bin/bash -e
# Puts piDMX into the Raspberry Pi image: Node.js, the piDMX service on port 80, the USB-DMX rule,
# and the hostname "pidmx", so a freshly flashed Pi is reachable at http://pidmx.local
# files/pidmx.tgz and files/install-pi.sh are copied in by .github/workflows/release.yml
# Not /tmp: on Raspberry Pi OS 13 (trixie) pi-gen gives the chroot its own empty /tmp.
SETUP=/root/pidmx-setup
install -d "${ROOTFS_DIR}${SETUP}"
install -m 644 files/pidmx.tgz "${ROOTFS_DIR}${SETUP}/pidmx.tgz"
install -m 755 files/install-pi.sh "${ROOTFS_DIR}${SETUP}/install-pi.sh"
on_chroot << CHROOT
bash ${SETUP}/install-pi.sh --bundle ${SETUP}/pidmx.tgz --no-start --hostname pidmx
rm -rf ${SETUP}
CHROOT
