#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
box=$(docker run -d --rm -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1::5432 postgres:16-alpine)
trap 'docker stop "$box" >/dev/null' EXIT
for _ in {1..60}; do
  if docker exec "$box" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
    CALLS_TEST_PORT=$(docker port "$box" 5432/tcp | cut -d: -f2) pnpm exec vitest run --maxWorkers=1 tests/unit/agent-calls.test.ts tests/unit/voice-pilot.test.ts
    exit 0
  fi
  sleep .5
done
echo "PostgreSQL de teste indisponível." >&2
exit 1
