#!/usr/bin/env bash
# Rebuilds apps/web/app/fonts/PretendardVariable-hangul.woff2 from upstream.
#
# Hangul only, because Geist draws the Latin and a Pretendard that also carried
# Latin would win the cascade for it. Every one of the 11,172 precomposed
# syllables is in, not the 2,780 Pretendard's own .subset.woff2 keeps: a chip
# name or a memo can hold any syllable, and a missing one falls to the system
# font mid-word.
#
# Pretendard carries no conjoining jamo (U+1100-11FF) at all, so decomposed
# Hangul, as in a filename typed on macOS, still falls back. Measured on the
# upstream font, not caused by this subset.
set -euo pipefail
VERSION="${1:-1.3.9}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

( cd "$WORK" && npm pack "pretendard@${VERSION}" >/dev/null && tar xzf "pretendard-${VERSION}.tgz" )
SRC="$WORK/package/dist/web/variable/woff2/PretendardVariable.woff2"

pyftsubset "$SRC" \
  --unicodes="U+3130-318F,U+AC00-D7A3,U+20A9" \
  --flavor=woff2 \
  --output-file="$REPO/apps/web/app/fonts/PretendardVariable-hangul.woff2"

cp "$WORK/package/dist/LICENSE.txt" "$REPO/apps/web/app/fonts/Pretendard-OFL.txt"

python3 - "$REPO/apps/web/app/fonts/PretendardVariable-hangul.woff2" <<'PY'
import sys
from fontTools.ttLib import TTFont
font = TTFont(sys.argv[1])
cmap = set(font.getBestCmap())
syllables = sum(1 for c in range(0xAC00, 0xD7A4) if c in cmap)
assert syllables == 11172, f"only {syllables} of 11172 syllables survived"
assert [a.axisTag for a in font["fvar"].axes] == ["wght"], "the weight axis is gone"
print(f"ok: {syllables} syllables, wght axis kept")
PY
