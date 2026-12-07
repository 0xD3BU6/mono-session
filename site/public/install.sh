#!/usr/bin/env bash
# Mono Session installer for Debian/Ubuntu (amd64).
#
#   curl -fsSL https://mono-session.astaroth.wtf/install.sh | bash
#
# Why a script instead of "apt install ./file.deb": apt reads packages as the
# unprivileged `_apt` user, which cannot see into private home folders (the
# default on Ubuntu 24.04+). Installing from ~/Downloads then prints
# "Download is performed unsandboxed as root ... Permission denied".
# This script puts the package somewhere `_apt` can read, so apt installs it
# normally and pulls in its dependencies (webkit2gtk, gtk3).
set -euo pipefail

BASE_URL="${MONO_SESSION_BASE_URL:-__SITE_URL__}"
VERSION="__VERSION__"
FILE="__FILE__"
SHA256="__SHA256__"

say() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Linux" ] || die "Mono Session is Linux-only for now."
command -v apt-get >/dev/null || die "This installer needs apt (Debian or Ubuntu)."
arch="$(dpkg --print-architecture)"
[ "$arch" = "amd64" ] || die "Only amd64 builds exist right now (you have $arch)."
glibc="$(ldd --version 2>/dev/null | head -1 | grep -oE '[0-9]+\.[0-9]+$' || true)"
if [ -n "$glibc" ] && [ "$(printf '%s\n2.39\n' "$glibc" | sort -V | head -1)" != "2.39" ]; then
  die "Needs glibc 2.39+ (Ubuntu 24.04+, Debian 13+). You have $glibc."
fi
case "$BASE_URL" in __*__) die "Set MONO_SESSION_BASE_URL to the site address.";; esac
command -v curl >/dev/null || die "curl is required."

# A world-readable temp dir: _apt can read the package from here.
dir="$(mktemp -d /tmp/mono-session.XXXXXX)"
trap 'rm -rf "$dir"' EXIT
chmod 755 "$dir"

say "Downloading Mono Session $VERSION"
curl -fL --progress-bar "${BASE_URL%/}/downloads/$FILE" -o "$dir/$FILE"
chmod 644 "$dir/$FILE"

say "Verifying checksum"
echo "$SHA256  $dir/$FILE" | sha256sum -c --quiet - || die "Checksum mismatch. The download is corrupted or was tampered with."

say "Installing (you may be asked for your password)"
if [ "${MONO_SESSION_DRY_RUN:-}" = "1" ]; then
  echo "dry run: sudo apt-get install -y $dir/$FILE"
else
  sudo apt-get install -y "$dir/$FILE"
fi

say "Done. Open Mono Session from your app menu, or run: mono-session"
