#!/bin/bash
# The film's sound: ZELab's music bed (the rep guide's) entered at 28.88 s, so its big hit lands on the first frame,
# with a few effects, each on something that happens on screen. Writes assets/audio/pepa-mix.wav (24 s, -14 LUFS).
# Times are film seconds; change a cue here and run it again.  usage: tools/mix.sh
set -euo pipefail
cd "$(dirname "$0")/.."
A=assets/audio; X=$A/sfx
# time  file  gain_dB  [skip_into_file]
CUES=(
  "2.30  whoosh-short  -11"     # the cut to the flat sheet
  "5.855 pop           -17"     # 126 mm
  "6.17  tok           -15"     # 81 mm
  "6.49  tok           -16"     # 55 mm
  "6.90  whoosh        -15"     # the print head starts
  "10.46 click-soft    -9"      # first wall folds in
  "11.04 click         -11"     # second wall
  "11.62 click-soft    -8"      # the tube closes
  "12.79 tok           -10"     # the lid shuts
  "13.37 click         -11"     # the tuck flap goes in
  "13.94 impact-bass-1 -9"      # it lands
  "14.565 pop          -15"     # 50 booklets
  "15.715 pop          -16"     # 50 leaves
  "16.40 tok           -15"     # slow burn
  "16.90 whoosh-short  -19"     # the code is read
  "17.13 pop           -16"     # scan the code
  "16.115 riser        -17 7.5" # into the end card
  "17.95 whoosh        -13"     # the swing to the front
  "19.28 whoosh-short  -18"     # the sister box is printed
)
args=(-y -loglevel error -ss 28.88 -t 24 -i "$A/bed.mp3")
fil="[0:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.01,afade=t=out:st=22.3:d=1.7,volume=-1dB[m];"
mix="[m]"; i=1
for c in "${CUES[@]}"; do
  read -r t f g s <<<"$c"
  if [ -n "${s:-}" ]; then args+=(-ss "$s" -i "$X/$f.mp3"); else args+=(-i "$X/$f.mp3"); fi
  ms=$(python3 -c "print(int(round($t*1000)))")
  fil+="[$i:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms},volume=${g}dB[s$i];"
  mix+="[s$i]"; i=$((i+1))
done
fil+="${mix}amix=inputs=$i:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:24,aformat=sample_rates=48000[out]"
ffmpeg "${args[@]}" -filter_complex "$fil" -map "[out]" -ar 48000 -c:a pcm_s16le "$A/pepa-mix.wav"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$A/pepa-mix.wav"
