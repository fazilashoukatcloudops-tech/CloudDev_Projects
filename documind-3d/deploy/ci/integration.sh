#!/usr/bin/env bash
# Integration tests: real PostgreSQL + Redis containers.
# Jenkins container ke andar aur laptop par, dono jagah chalega. Cleanup hamesha hota hai.
set -euo pipefail
cd "$(dirname "$0")/../.."

ID="$(printf '%s' "${BUILD_TAG:-local}" | tr -c 'a-zA-Z0-9_.-' '-' | cut -c1-40)-$$"
NET="ci-$ID"; PG="$NET-pg"; RD="$NET-redis"
IN_CONTAINER=0; [ -f /.dockerenv ] && IN_CONTAINER=1
ME="$(hostname)"; CONNECTED=0

cleanup() {
  set +e
  [ "$CONNECTED" = 1 ] && docker network disconnect -f "$NET" "$ME" >/dev/null 2>&1
  docker rm -f "$PG" "$RD" >/dev/null 2>&1
  docker network rm "$NET" >/dev/null 2>&1
}
trap cleanup EXIT INT TERM

pub() { [ "$IN_CONTAINER" = 0 ] && echo "-p 127.0.0.1::$1" || true; }

docker network create "$NET" >/dev/null

docker run -d --name "$PG" --network "$NET" $(pub 5432) --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=ci -e POSTGRES_PASSWORD=ci -e POSTGRES_DB=ci_test postgres:16-alpine >/dev/null

docker run -d --name "$RD" --network "$NET" $(pub 6379) \
  redis:7-alpine redis-server --maxmemory-policy noeviction >/dev/null

if [ "$IN_CONTAINER" = 1 ]; then
  docker network connect "$NET" "$ME"; CONNECTED=1
  PG_ADDR="$PG:5432"; RD_ADDR="$RD:6379"
else
  PG_ADDR="127.0.0.1:$(docker port "$PG" 5432/tcp | head -1 | sed 's/.*://')"
  RD_ADDR="127.0.0.1:$(docker port "$RD" 6379/tcp | head -1 | sed 's/.*://')"
fi

echo "Services ka intezar..."
for i in $(seq 40); do
  if docker exec "$PG" pg_isready -h 127.0.0.1 -U ci -d ci_test >/dev/null 2>&1 \
     && docker exec "$RD" redis-cli ping >/dev/null 2>&1; then break; fi
  [ "$i" = 40 ] && { echo "Services ready nahi hui" >&2; exit 1; }
  sleep 1
done

export TEST_DATABASE_URL="postgresql://ci:ci@${PG_ADDR}/ci_test?schema=public"
export TEST_REDIS_URL="redis://${RD_ADDR}"

cd apps/api
echo "Migrations apply (asli deploy jaisi)"
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
mkdir -p reports
npx vitest run src/tests/integration \
  --reporter=default --reporter=junit --outputFile.junit=reports/integration.xml