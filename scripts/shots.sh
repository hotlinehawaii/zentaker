#!/bin/zsh
# Standbilder zur Abnahme, ohne echte Erinnerungen: ./scripts/shots.sh [ordner]
set -eu
cd "${0:A:h}/.."
OUT=${1:-shots}
mkdir -p "$OUT"
B=build/Zentaker.app/Contents/MacOS/Zentaker
for m in morning midday evening dusk night; do
  $B --sample --size 1600x900 --query moment=$m --snapshot "$OUT/$m.png" &
done
wait
# Fokus über die echte Oberfläche: Aufgabe wählen, eine Minute, Samen pflanzen. Bilder nach 3, 30 und 62 Sekunden.
PLANT="document.querySelector('li button:not([role])').click(); setTimeout(()=>{const li=document.querySelector('li[data-open=true]'); li.querySelector('[role=radio]').click(); setTimeout(()=>[...li.querySelectorAll('button')].find(b=>b.textContent.includes('Samen pflanzen')).click(),300)},400)"
for t in 3 30 62; do
  $B --sample --size 1600x900 --query moment=dusk --js-delay 2 --js "$PLANT" --delay $t --snapshot "$OUT/fokus-${t}s.png" &
done
wait
echo "Bilder in $OUT"
# Jede Baumart einmal aus der Nähe.
for sp in Ahorn Kiefer Ginkgo Kirsche Bambus; do
  $B --sample --size 1600x900 --query moment=evening --js-delay 2 \
    --js "const s=grove.stands.find(t=>t.species==='$sp'); grove.setWalk(s.day,true); grove.setGrowing({id:s.id,growth:()=>1,resting:true})" \
    --delay 7 --snapshot "$OUT/art-$sp.png" &
done
wait
