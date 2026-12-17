#!/bin/zsh
# Measures the contrast behind every line of the list and the finished tasks, for every world and hour, with the
# sample garden in an invisible window (1905x1043). Pictures and a table go to the folder given (default /tmp/ink).
#   ./scripts/ink-contrast.sh [folder] [worlds] [moments]
set -euo pipefail
cd "${0:A:h}/.."
OUT=${1:-/tmp/ink}; WORLDS=(${=${2:-see meer berg}}); MOMENTS=(${=${3:-morning midday evening dusk night}})
APP=${APP:-build/Zentaker.app/Contents/MacOS/Zentaker}
mkdir -p $OUT
TOOL=$OUT/ink-contrast
[[ -x $TOOL && $TOOL -nt scripts/ink-contrast.swift ]] || swiftc -O scripts/ink-contrast.swift -o $TOOL
# PART=list (default): the task rows of today's list on the left; PART=quote: the impulse on the right.
PART=${PART:-list}
if [[ $PART == quote ]]; then SEL='.impulse, .impulse *'; RANGE=(0.45 1); else SEL='.words ul.tasks:not(.finished) .line, .words ul.tasks:not(.finished) .line *'; RANGE=(0 0.55); fi
MASK="const s=document.createElement('style');s.textContent='.mark{visibility:hidden!important} .words h1,.words .date{visibility:hidden!important} $SEL{color:#ff00ff!important;-webkit-text-fill-color:#ff00ff!important;text-shadow:none!important;opacity:1!important;stroke:#ff00ff!important;animation:none!important;transition:none!important} ';document.head.append(s)"
BACK="const s=document.createElement('style');s.textContent='.mark{visibility:hidden!important} $SEL{color:transparent!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important;stroke:transparent!important} ';document.head.append(s)"
shoot() {
  local js=(); [[ -n "${4:-}" ]] && js=(--js-delay 8 --js "$4")
  timeout 60 $APP --sample --size 1905x1043 --query "world=$1&moment=$2&still" "${js[@]}" --snapshot $3 --delay 11 2>/dev/null || true
}
for w in $WORLDS; do for m in $MOMENTS; do
  shoot $w $m $OUT/$w-$m.png &
  shoot $w $m $OUT/$w-$m-mask.png "$MASK" &
  shoot $w $m $OUT/$w-$m-back.png "$BACK" &
  wait
done; done
print "Welt Tageszeit schlechteste-Zeile" > $OUT/tabelle.txt
for w in $WORLDS; do for m in $MOMENTS; do
  $TOOL $OUT/$w-$m.png $OUT/$w-$m-mask.png $OUT/$w-$m-back.png $RANGE > $OUT/$w-$m.txt
  print "$w $m $(tail -1 $OUT/$w-$m.txt)" >> $OUT/tabelle.txt
done; done
cat $OUT/tabelle.txt
