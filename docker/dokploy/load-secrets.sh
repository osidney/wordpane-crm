#!/bin/sh
set -eu
file="/run/wordpane-secrets/$1.env"
shift
set -a
. "$file"
set +a
exec "$@"
