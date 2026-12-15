#!/bin/bash
# Overlap local test stack: Postgres + GoTrue (sign-in) + PostgREST (data API) + a gateway on :54321, with every
# database update applied. Writes .env.local for the app. Re-running it restarts whatever stopped.
# Usage: scripts/local-stack/up.sh <folder for the database> [--fresh]
set -euo pipefail
DIR=${1:?folder for the database}; FRESH=${2:-}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
PG=/usr/lib/postgresql/16/bin; PORT=54329; DB=supa
SECRET=${JWT_SECRET:-super-secret-jwt-token-with-at-least-32-characters-long}
mkdir -p "$DIR"; chown postgres "$DIR"; chmod 755 "$DIR"; d=$DIR; while [ "$d" != "/" ]; do chmod o+x "$d" 2>/dev/null || true; d=$(dirname "$d"); done

if [ "$FRESH" = "--fresh" ]; then su postgres -c "$PG/pg_ctl -D $DIR/data stop -m fast" >/dev/null 2>&1 || true; rm -rf "$DIR/data"; fi
if [ ! -d "$DIR/data" ]; then
  mkdir -p "$DIR/data"; chown postgres "$DIR/data"
  su postgres -c "$PG/initdb -D $DIR/data -A trust -U postgres" >/dev/null
  NEW=1
fi
chown -R postgres "$DIR/data"
pg_isready -q -h 127.0.0.1 -p $PORT || { rm -f "$DIR/data/postmaster.pid"; su postgres -c "$PG/pg_ctl -D $DIR/data -o '-k $DIR -p $PORT -c listen_addresses=127.0.0.1' -l $DIR/pg.log start" >/dev/null; }
for i in $(seq 1 30); do pg_isready -q -h 127.0.0.1 -p $PORT && break; sleep 0.5; done
export PGPASSWORD=postgres
if [ "${NEW:-}" = 1 ]; then
  psql -h 127.0.0.1 -p $PORT -U postgres -qc "create database $DB"
  psql -h 127.0.0.1 -p $PORT -U postgres -d $DB -q -v ON_ERROR_STOP=1 -f "$ROOT/scripts/local-stack/bootstrap.sql"
fi

# JWTs for the app (anon and service role), signed with the same secret.
jwt() { node -e "const c=require('crypto');const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');const h=b({alg:'HS256',typ:'JWT'}),p=b({iss:'supabase',role:'$1',iat:1700000000,exp:2000000000});console.log(h+'.'+p+'.'+c.createHmac('sha256','$SECRET').update(h+'.'+p).digest('base64url'))"; }
ANON=$(jwt anon); SERVICE=$(jwt service_role)

docker info >/dev/null 2>&1 || { (nohup dockerd >"$DIR/dockerd.log" 2>&1 &); for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done; }
docker rm -f overlap-auth overlap-rest >/dev/null 2>&1 || true
docker run -d --name overlap-auth --network host \
  -e GOTRUE_API_HOST=127.0.0.1 -e PORT=54333 -e API_EXTERNAL_URL=http://localhost:54321/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:postgres@127.0.0.1:$PORT/$DB?search_path=auth" \
  -e GOTRUE_SITE_URL=http://localhost:3100 -e GOTRUE_URI_ALLOW_LIST="http://localhost:3100/**" \
  -e GOTRUE_JWT_SECRET="$SECRET" -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
  -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_DISABLE_SIGNUP=false -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true \
  -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
  -e GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 supabase/gotrue:v2.177.0 >/dev/null
for i in $(seq 1 60); do psql -h 127.0.0.1 -p $PORT -U postgres -d $DB -Atc "select to_regclass('auth.users') is not null and to_regproc('auth.uid') is not null" 2>/dev/null | grep -q t && break; sleep 1; done

# Every database update, once each (a record of which ran is kept in public._local_migrations).
psql -h 127.0.0.1 -p $PORT -U postgres -d $DB -qc "create table if not exists public._local_migrations (name text primary key, at timestamptz default now()); revoke all on public._local_migrations from anon, authenticated;"
for f in "$ROOT"/supabase/migrations/*.sql; do
  n=$(basename "$f")
  if ! psql -h 127.0.0.1 -p $PORT -U postgres -d $DB -Atc "select 1 from public._local_migrations where name='$n'" | grep -q 1; then
    psql -h 127.0.0.1 -p $PORT -U postgres -d $DB -q -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep -v "NOTICE\|^$" || true
    psql -h 127.0.0.1 -p $PORT -U postgres -d $DB -qc "insert into public._local_migrations (name) values ('$n')"
  fi
done

docker run -d --name overlap-rest --network host \
  -e "PGRST_DB_URI=postgres://authenticator:postgres@127.0.0.1:$PORT/$DB" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET="$SECRET" -e PGRST_SERVER_PORT=54332 -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions postgrest/postgrest:v12.2.12 >/dev/null

pkill -f "local-stack/gateway.mjs" >/dev/null 2>&1 || true
(nohup node "$ROOT/scripts/local-stack/gateway.mjs" >"$DIR/gateway.log" 2>&1 &)
for i in $(seq 1 40); do curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:54321/auth/v1/health 2>/dev/null | grep -q 200 && break; sleep 1; done

cat > "$ROOT/.env.local" <<ENV
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON
SUPABASE_SERVICE_ROLE_KEY=$SERVICE
SITE_URL=http://localhost:3100
CRON_SECRET=local-cron-secret
ENV
echo "Local stack ready: gateway http://localhost:54321, database 127.0.0.1:$PORT/$DB. .env.local written."
