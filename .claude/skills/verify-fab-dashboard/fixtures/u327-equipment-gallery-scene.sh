#!/usr/bin/env bash
# A lab's worth of invented machines for /equipment: every tab filled, and
# 식각 holding seven, among them a landscape photo, a portrait one, a machine
# out of use and one nobody filled in.
#
# Usage, after equipment-scene.sh on a fresh instance (its ids are assumed):
#   FAB_VERIFY_PORT=<port> .claude/skills/verify-fab-dashboard/fixtures/u327-equipment-gallery-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"

"$CF" account-login operator_u305 OperatorPass_123 >/dev/null

# add <group> <name> <institution> <method or null> [extra json members]
add() {
  "$CF" api POST /api/beta/equipment \
    "{\"group\":\"$1\",\"name\":\"$2\",\"institution\":\"$3\",\"info\":\"\",\"spec\":[],\"capabilities\":[],\"method\":$4,\"directUse\":true,\"sampleSizes\":[],\"substrates\":[],\"etchMaterials\":[]${5:-}}" >/dev/null
}

FULL=',"info":"예약 후 사용합니다.\n가스 교체는 담당자에게 문의합니다.","sampleSizes":["piece","4in","6in","8in"],"substrates":["glass","sapphire","silicon"],"etchMaterials":["Si","SiO2"],"spec":[{"item":"식각 방식","value":"ICP-RIE","main":true},{"item":"사용 가스","value":"CF4, CHF3, C4F8, SF6, O2, Ar, He","main":true},{"item":"ICP 파워","value":"최대 3000 W","main":true},{"item":"Bias 파워","value":"최대 300 W","main":true},{"item":"척 온도","value":"10 °C"},{"item":"펌프","value":"터보 분자 펌프"}]'

add etch "Etcher A" "Fab A" null "$FULL"
add etch "Etcher B" "Fab A" null ',"sampleSizes":["piece"],"substrates":["silicon"],"spec":[{"item":"식각 방식","value":"CCP-RIE","main":true}]'
add etch "Etcher C" "Fab B" null ',"sampleSizes":["4in","6in"]'
add etch "Etcher D" "" null
add etch "Etcher E with a name long enough to take a second line" "Fab B" null ',"directUse":false'
add etch "Etcher F" "Fab C" null
add etch "Etcher G" "Fab C" null
add ebeam_litho "Writer A" "Fab A" null
add cvd "LPCVD A" "Fab B" null
add cvd "PECVD A" "Fab A" null
add photolitho "Aligner A" "Fab A" null
add metal_deposition "Evaporator A" "Fab A" '"ebeam"'
add metal_deposition "Sputter A" "Fab B" '"sputter"'
add cmp "Polisher A" "Fab A" null
add dicing "Saw A" "Fab B" null
add custom "Furnace A" "Fab A" null
add measurement "SEM A" "Fab A" null
add measurement "AFM A" "Fab B" null

"$CF" api POST /api/beta/equipment/2/status '{"kind":"unavailable","reason":"RF 매칭 불량"}' >/dev/null

# A drawn stand-in for a machine photo, <width> <height>, with a border that
# shows how much of it a crop took.
photo() {
  python3 - "$1" "$2" "$3" <<'PY'
import struct, sys, zlib
path, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
def pixel(x, y):
    if min(x, y, w - x, h - y) < 24: return b"\xd0\x40\x30"
    if abs(x - w // 2) < w // 5 and abs(y - h // 2) < h // 4: return b"\x35\x45\x5a"
    return bytes((190 - 60 * y // h, 200 - 50 * x // w, 205))
raw = b"".join(b"\0" + b"".join(pixel(x, y) for x in range(w)) for y in range(h))
chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                       + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
PY
}
photo "$DIR/landscape.png" 1200 700
photo "$DIR/portrait.png" 700 1200
for pair in 1:landscape 3:portrait 6:landscape 7:portrait; do
  curl -sf -b "$JAR" -F "file=@$DIR/${pair#*:}.png;type=image/png" \
    "$BASE/api/beta/equipment/${pair%%:*}/photo" >/dev/null
done

"$CF" sql "SELECT e.id, e.group_key, e.name, e.status, p.id IS NOT NULL AS photo
             FROM equipment e LEFT JOIN equipment_photos p ON p.equipment_id = e.id ORDER BY e.id;"
