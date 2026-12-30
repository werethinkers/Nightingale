#!/bin/bash
# Saves AI keys in .env.local, which git ignores. Nothing shows while you paste. Press Enter to skip one.
set -euo pipefail
cd "$(dirname "$0")/.."; F=.env.local; touch "$F"; chmod 600 "$F"
one() { local name=$1 label=$2 start=$3 v tmp; printf '%s\n  paste the key, or press Enter to skip: ' "$label"; IFS= read -rs v; echo; v=$(printf '%s' "$v" | tr -d '[:space:]"'"'")
  [ -z "$v" ] && { echo "  skipped"; return; }; case $v in *=*|*'#'*) echo "  that doesn't look like a key, nothing saved"; return;; esac
  if [ -n "$start" ]; then case $v in "$start"*) ;; *) echo "  this should start with $start, nothing saved"; return;; esac; fi
  tmp=$(mktemp "$F.XXXX"); chmod 600 "$tmp"; grep -v "^$name=" "$F" > "$tmp" || true; [ -s "$tmp" ] && [ -n "$(tail -c1 "$tmp")" ] && echo >> "$tmp"; printf '%s=%s\n' "$name" "$v" >> "$tmp"; mv "$tmp" "$F"; echo "  saved"; }
one GEMINI_API_KEY "1. Google Gemini, also used for Nano Banana pictures" ""
one OPENAI_API_KEY "2. OpenAI" "sk-"
one ANTHROPIC_API_KEY "3. Claude" "sk-ant-"
for n in GEMINI OPENAI ANTHROPIC; do grep -q "^${n}_API_KEY=." "$F" && echo "$n: on" || echo "$n: off"; done
