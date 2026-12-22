#!/usr/bin/env bash
# Baixa, só para uso local, o que não pode ou não convém ficar neste repositório público:
#   scrolltide  as nove páginas prontas (a licença proíbe redistribuir)
#   fotos       a biblioteca de fotos do Taste Skill (66 MB)
# Os arquivos caem em pastas ignoradas pelo git. Uso: bash .claude/skills/baixar-extras.sh [scrolltide|fotos]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

baixar() { # repositório, commit, pasta de origem, pasta de destino
  local d="$tmp/$(basename "$1")"
  git clone -q --filter=blob:none --no-checkout "https://github.com/$1" "$d"
  git -C "$d" sparse-checkout set --no-cone "/$3/"
  git -C "$d" checkout -q "$2"
  mkdir -p "$4"
  local f
  for f in "$d/$3"/*; do # não sobrescreve: o INDEX.md deste repositório tem um aviso próprio
    [ -e "$4/$(basename "$f")" ] || cp "$f" "$4/"
  done
  echo "ok: $4"
}

o="${1:-tudo}"
case "$o" in tudo|scrolltide|fotos) ;; *) echo "uso: $0 [scrolltide|fotos]" >&2; exit 2 ;; esac
if [ "$o" != fotos ]; then
  baixar scrolltide/ai-studio-skill c8f31ea93ee21ffc1531f7acdcc9a76d9775f062 skills/scrolltide-ai-studio/library scrolltide-ai-studio/library
fi
if [ "$o" != scrolltide ]; then
  baixar Leonxlnx/taste-skill bada7b70eb0c0f0d59ebfeac5c3022d54646b0eb skills/taste-skill/assets/photos/img design-taste-frontend/assets/photos/img
fi
