#!/usr/bin/env bash
# Dedicated video host only. Does not touch the portal, DNS, SSH settings,
# firewall rules, databases, customer accounts or existing billing services.
set -euo pipefail
if [[ $(id -u) != 0 ]]; then echo 'Run as root on the dedicated video host.' >&2; exit 1; fi
if [[ $(. /etc/os-release; echo "$ID:$VERSION_ID") != ubuntu:24.04 ]]; then
  echo 'Expected Ubuntu 24.04; refusing to change another operating system.' >&2; exit 1
fi
NODE_VERSION=v22.23.5
NODE_SHA256=cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8
BASE=/opt/unternehmer-video
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends ca-certificates curl xz-utils build-essential python3 python3-pip
getent passwd unternehmer-video >/dev/null || useradd --system --create-home --home-dir /var/lib/unternehmer-video --shell /usr/sbin/nologin unternehmer-video
install -d -m 755 "$BASE" "$BASE/runtime"
install -d -o unternehmer-video -g unternehmer-video -m 750 "$BASE/app"
if [[ ! -x "$BASE/runtime/$NODE_VERSION/bin/node" ]]; then
  WORK=$(mktemp -d)
  trap 'rm -f -- "$WORK/node.tar.xz"; rmdir -- "$WORK"' EXIT
  curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location \
    "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-linux-x64.tar.xz" -o "$WORK/node.tar.xz"
  echo "$NODE_SHA256  $WORK/node.tar.xz" | sha256sum --check --status
  install -d -m 755 "$BASE/runtime/$NODE_VERSION"
  tar -xJf "$WORK/node.tar.xz" --strip-components=1 -C "$BASE/runtime/$NODE_VERSION"
fi
"$BASE/runtime/$NODE_VERSION/bin/node" --version
runuser -u unternehmer-video -- "$BASE/runtime/$NODE_VERSION/bin/node" -e \
  'console.log(JSON.stringify({user:process.getuid(),runtime:process.version,platform:process.platform,arch:process.arch}))'
echo 'Runtime prepared; no network-facing video service has been started.'
