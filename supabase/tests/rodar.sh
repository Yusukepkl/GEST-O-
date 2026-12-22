#!/usr/bin/env bash
# Testa migracoes e regras num banco descartavel. Uso: PGHOST=... PGUSER=postgres bash supabase/tests/rodar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -d postgres -qc 'drop database if exists otica_teste' -c 'create database otica_teste'
for f in tests/ambiente.sql migrations/*.sql tests/regras.sql; do psql -d otica_teste -v ON_ERROR_STOP=1 -qAt -f "$f"; done
echo "Banco: tudo certo."
