#!/bin/zsh
# Bildvergleich gegen die abgenommenen Standbilder in test-bilder/: ./scripts/vergleich.sh
# Macht neue Bilder, misst die Ähnlichkeit (SSIM) und meldet jedes Bild unter 0,93.
# Nach einer gewollten Änderung: ./scripts/vergleich.sh --neu legt die Vergleichsbilder neu ab.
set -eu
cd "${0:A:h}/.."
B=build/Zentaker.app/Contents/MacOS/Zentaker
OUT=$(mktemp -d)
for m in morning midday dusk night; do
  $B --sample --size 1280x720 --query "moment=$m&still" --snapshot "$OUT/$m.png" &
done
wait
if [[ "${1:-}" == "--neu" ]]; then
  mkdir -p test-bilder
  for f in $OUT/*.png; do ffmpeg -loglevel error -y -i "$f" -vf scale=640:360 "test-bilder/${f:t:r}.png"; done
  echo "Vergleichsbilder neu abgelegt"; exit 0
fi
fail=0
for f in $OUT/*.png; do
  ref="test-bilder/${f:t:r}.png"
  s=$(ffmpeg -loglevel error -i "$f" -i "$ref" -filter_complex "[0]scale=640:360[a];[a][1]ssim=stats_file=-" -f null - 2>/dev/null | awk -F'All:' '{split($2,a," "); s+=a[1]; n++} END {printf "%.3f", s/n}')
  ok=$(awk -v s="$s" 'BEGIN {print (s >= 0.93) ? "ok" : "ANDERS"}')
  echo "${f:t:r}: $s $ok"
  [[ $ok == ok ]] || fail=1
done
exit $fail
