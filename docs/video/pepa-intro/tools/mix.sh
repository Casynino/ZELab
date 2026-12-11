#!/bin/bash
# The film's sound: ZELab's music bed (the rep guide's) entered at 19.2 s, so its big hit (28.9 s in the track)
# lands at 9.735 s, the moment the parcel drops; the synthesised air (tools/air.py: the jet, the fall's wind, the
# breeze); and a few effects, each on something that happens on screen. Writes assets/audio/pepa-mix.wav (36 s, -14 LUFS).
# Times are film seconds; change a cue here and run it again.  usage: tools/mix.sh
set -euo pipefail
cd "$(dirname "$0")/.."
A=assets/audio; X=$A/sfx
[ -f "$A/air.wav" ] || python3 tools/air.py
# time  file  gain_dB  [skip_into_file]
CUES=(
  "2.72  whoosh-short  -11"     # the logo flies past
  "3.05  whoosh        -13"     # the plane overtakes
  "8.85  click-soft    -15"     # the door opens
  "9.70  whoosh        -10"     # the parcel of light drops
  "11.70 whoosh-short  -12"     # into the cloud
  "14.375 click-soft   -9"      # first wall folds in
  "14.955 click        -11"     # second wall
  "15.535 click-soft   -8"      # the tube closes
  "16.695 tok          -10"     # the lid shuts
  "17.275 click        -11"     # the tuck flap goes in
  "19.015 impact-bass-1 -17"    # it lands on the rock
  "20.175 pop          -15"     # 50 booklets
  "21.335 pop          -16"     # 50 leaves
  "22.795 tok          -15"     # slow burn
  "25.595 whoosh-short -19"     # the code is read
  "25.845 pop          -16"     # scan the code
  "27.75 whoosh        -15"     # the camera swings to the mountain
  "29.00 whoosh-short  -15"     # the plane drops the sister box
  "28.70 riser         -18 7.5" # into the end card
  "30.615 impact-bass-1 -20"    # it lands
  "31.195 whoosh-short -14"     # the logo
)
args=(-y -loglevel error -ss 19.2 -t 36 -i "$A/bed.mp3" -i "$A/air.wav")
fil="[0:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.01,afade=t=out:st=34.6:d=1.4,volume=-1dB[m];"
fil+="[1:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,volume=-9dB[air];"
mix="[m][air]"; i=2
for c in "${CUES[@]}"; do
  read -r t f g s <<<"$c"
  if [ -n "${s:-}" ]; then args+=(-ss "$s" -i "$X/$f.mp3"); else args+=(-i "$X/$f.mp3"); fi
  ms=$(python3 -c "print(int(round($t*1000)))")
  fil+="[$i:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms},volume=${g}dB[s$i];"
  mix+="[s$i]"; i=$((i+1))
done
fil+="${mix}amix=inputs=$i:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:36,aformat=sample_rates=48000[out]"
ffmpeg "${args[@]}" -filter_complex "$fil" -map "[out]" -ar 48000 -c:a pcm_s16le "$A/pepa-mix.wav"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$A/pepa-mix.wav"
