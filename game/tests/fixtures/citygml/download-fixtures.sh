#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
FIXTURE_DIR="$SCRIPT_DIR/upstream"
FZK_DIR="$FIXTURE_DIR/fzk-haus"
BRIDGE_DIR="$FIXTURE_DIR/modellbahnbruecke"

mkdir -p "$FZK_DIR" "$BRIDGE_DIR"
curl --fail --location --retry 3 --retry-delay 2 --max-time 180 \
  "https://www.citygmlwiki.org/images/6/64/01-FZK-Haus-LoD2-Tex-no-Storey-CG30-V01.zip" \
  --output "$FZK_DIR/fzk-haus-citygml30.zip"
unzip -q -o "$FZK_DIR/fzk-haus-citygml30.zip" -d "$FZK_DIR/extracted"

FZK_GML="$(find "$FZK_DIR/extracted" -type f -iname '*.gml' -print -quit)"
if [[ -z "$FZK_GML" ]]; then
  printf '%s\n' "KIT FZK Haus archive did not contain a .gml file" >&2
  exit 1
fi

curl --fail --location --retry 3 --retry-delay 2 --max-time 180 \
  "https://www.citygmlwiki.org/images/2/2c/Modellbahnbruecke-LoD1-V01.gml" \
  --output "$BRIDGE_DIR/Modellbahnbruecke-LoD1-V01.gml"

{
  sha256sum "$FZK_DIR/fzk-haus-citygml30.zip"
  sha256sum "$FZK_GML"
  sha256sum "$BRIDGE_DIR/Modellbahnbruecke-LoD1-V01.gml"
} > "$SCRIPT_DIR/fixture-sha256.txt"

printf 'FZK_GML=%s\n' "${FZK_GML#"$SCRIPT_DIR/"}"
printf 'BRIDGE_GML=%s\n' "${BRIDGE_DIR#"$SCRIPT_DIR/"}"
