#!/bin/sh
set -eu
file="/run/wordpane-secrets/$1.env"
shift
set -a
. "$file"
set +a
# Também permite que este Compose inicie uma imagem anterior durante a reversão.
if [ "$1" = wordpanecrm-entrypoint.sh ] && ! command -v "$1" >/dev/null 2>&1; then
  shift
  set -- vocero-entrypoint.sh "$@"
fi
exec "$@"
