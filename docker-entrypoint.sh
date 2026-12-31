#!/bin/sh
set -e

TARGET_UID="${PUID:-1001}"
TARGET_GID="${PGID:-1001}"

export DATABASE_URL="${DATABASE_URL:-file:/app/data/dailytracker.db}"
DB_PATH=$(echo "$DATABASE_URL" | sed -e 's|^file://||' -e 's|^file:||' -e 's|\?.*$||')
DB_DIR=$(dirname "$DB_PATH")

if [ -n "$DB_DIR" ] && [ ! -d "$DB_DIR" ]; then
    mkdir -p "$DB_DIR" 2>/dev/null || true
fi

if [ "$(id -u)" = "0" ]; then
    if [ "$TARGET_UID" != "1001" ] || [ "$TARGET_GID" != "1001" ]; then
        groupmod -o -g "$TARGET_GID" nodejs 2>/dev/null || true
        usermod -o -u "$TARGET_UID" -g "$TARGET_GID" nextjs 2>/dev/null || true
    fi
    if [ -n "$DB_DIR" ] && [ -d "$DB_DIR" ]; then
        chown -R "$TARGET_UID:$TARGET_GID" "$DB_DIR" 2>/dev/null || true
        chmod -R u+rwX,g+rwX "$DB_DIR" 2>/dev/null || true
    fi
fi

run_as_target() {
    if [ "$(id -u)" = "0" ] && command -v gosu >/dev/null 2>&1; then
        gosu "$TARGET_UID:$TARGET_GID" "$@"
    else
        "$@"
    fi
}

SCHEMA_PATH="/app/prisma/schema.prisma"
if [ ! -f "$SCHEMA_PATH" ]; then
    SCHEMA_PATH="./prisma/schema.prisma"
fi

echo "[DAILY-TRACKER-INIT] Ensuring SQLite schema at $DB_PATH..."
run_as_target prisma db push --schema="$SCHEMA_PATH" --skip-generate || true

if [ "$(id -u)" = "0" ] && command -v gosu >/dev/null 2>&1; then
    exec gosu "$TARGET_UID:$TARGET_GID" "$@"
fi
exec "$@"
