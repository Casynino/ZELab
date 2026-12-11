#!/bin/bash
# The film's sound: the Target Express holiday reel's music bed (140 BPM) entered on its bar 12 (20.581 s), so every
# beat of the film sits on the music's grid and the track's last hit lands on the end card's second shine (34.30 s);
# the real jet, whoosh and impact recordings from the same reel; the synthesised air under them (tools/air.py: a low
# jet bed, the fall's wind, the breeze); and small sounds, each on something that happens on screen.
# Writes assets/audio/pepa-mix.wav (36 s, -14 LUFS). Times are film seconds; change a cue and run it again.
# usage: tools/mix.sh
set -euo pipefail
cd "$(dirname "$0")/.."
A=assets/audio
[ -f "$A/air.wav" ] || python3 tools/air.py
# time  file (under assets/audio)  gain_dB  [skip_into_file]
CUES=(
  "2.30   target/jet-flyby         -3"    # the plane overtakes the camera (loudest at 2.8)
  "2.52   sfx/whoosh-short         -13"   # the logo flies past
  "5.00   target/jet-cruise        -11"   # alongside, the summit beneath
  "8.96   sfx/click-soft           -15"   # the cargo door opens
  "7.36   target/whoosh-cinematic  -9"    # the parcel of light drops, loudest on the bar (9.86)
  "11.70  sfx/whoosh-short         -13"   # into the cloud
  "14.578 sfx/click-soft           -9"    # first wall folds in
  "15.007 sfx/click                -11"   # second wall
  "15.436 sfx/click-soft           -8"    # the tube closes
  "15.70  sfx/tok                  -18"   # the booklets drop in
  "16.294 sfx/tok                  -10"   # the lid shuts
  "16.722 sfx/click                -11"   # the tuck flap goes in
  "18.866 target/impact-bass-2     -16"   # it lands on the rock
  "19.724 sfx/click-soft           -13"   # the flap comes out
  "20.581 sfx/tok                  -14"   # the lid stands
  "21.20  sfx/click                -13"   # its top half folds forward
  "21.439 sfx/pop                  -15"   # 50 booklets
  "23.154 sfx/tok                  -18"   # a booklet lands on the rock
  "23.25  sfx/pop                  -16"   # 50 leaves
  "24.012 sfx/tok                  -19"   # the second booklet lands
  "25.777 sfx/whoosh-short         -19"   # the code is read
  "26.027 sfx/pop                  -16"   # scan the code
  "27.442 target/whoosh            -15"   # the camera swings to the mountain
  "28.10  target/riser             -18"   # into the end card
  "29.157 sfx/whoosh-short         -15"   # the plane drops the sister box
  "30.872 target/impact-bass-2     -21"   # it lands
  "30.90  target/chime             2"     # the logo (the chime sounds 0.4 s in)
)
args=(-y -loglevel error -ss 20.581 -t 36 -i "$A/target/bed-140.mp3" -i "$A/air.wav")
fil="[0:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.01,afade=t=out:st=35.3:d=0.7,volume=-1dB[m];"
fil+="[1:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,volume=-12dB[air];"
mix="[m][air]"; i=2
for c in "${CUES[@]}"; do
  read -r t f g s <<<"$c"
  if [ -n "${s:-}" ]; then args+=(-ss "$s" -i "$A/$f.mp3"); else args+=(-i "$A/$f.mp3"); fi
  ms=$(python3 -c "print(int(round($t*1000)))")
  fil+="[$i:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms},volume=${g}dB[s$i];"
  mix+="[s$i]"; i=$((i+1))
done
fil+="${mix}amix=inputs=$i:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:36,aformat=sample_rates=48000[out]"
ffmpeg "${args[@]}" -filter_complex "$fil" -map "[out]" -ar 48000 -c:a pcm_s16le "$A/pepa-mix.wav"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$A/pepa-mix.wav"
