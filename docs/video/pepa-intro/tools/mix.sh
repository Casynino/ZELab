#!/bin/bash
# The film's sound (20 s cut): the Target Express holiday reel's music bed (140 BPM) entered on its bar 21 (36.018 s), so
# every beat of the film sits on the music's grid and the track's last hit lands on the end card's second shine (18.87 s);
# the real jet, whoosh and impact recordings from the same reel; the synthesised air under them (tools/air.py, made for the
# 36 s story and cut here with the same edit as the picture); and small sounds, each on something that happens on screen.
# Writes assets/audio/pepa-mix.wav (20 s, -14 LUFS). Times are film seconds; change a cue and run it again.
# usage: tools/mix.sh
set -euo pipefail
cd "$(dirname "$0")/.."
A=assets/audio
[ -f "$A/air.wav" ] || python3 tools/air.py
# time  file (under assets/audio)  gain_dB  [skip_into_file]
CUES=(
  "2.30   target/jet-flyby         -3"    # the plane overtakes the camera (loudest at 2.8)
  "2.52   sfx/whoosh-short         -13"   # the logo flies past
  "3.75   target/jet-cruise        -11"   # alongside, the summit beneath
  "3.93   target/whoosh-cinematic  -9"    # the parcel of light drops, loudest on the bar (6.43)
  "5.574  sfx/click-soft           -15"   # the cargo door opens
  "7.15   sfx/whoosh-short         -14"   # the sheet comes out printed
  "7.718  sfx/click-soft           -9"    # first wall folds in
  "8.146  sfx/click                -11"   # second wall
  "8.576  sfx/click-soft           -8"    # the tube closes
  "8.840  sfx/tok                  -18"   # the booklets drop in
  "9.433  sfx/tok                  -10"   # the lid shuts
  "9.84   sfx/click                -11"   # the tuck flap goes in
  "10.290 target/impact-bass-2     -16"   # it lands on the rock
  "11.148 sfx/click-soft           -13"   # the flap comes out
  "12.006 sfx/tok                  -14"   # the lid stands
  "12.30  sfx/click                -13"   # its top half folds forward
  "12.863 sfx/tok                  -18"   # a booklet lands on the rock
  "12.959 sfx/pop                  -16"   # 50 leaves
  "13.721 sfx/tok                  -19"   # the second booklet lands
  "14.15  sfx/whoosh-short         -19"   # the code is read
  "14.25  sfx/pop                  -16"   # scan the code
  "15.30  target/whoosh            -15"   # out to the mountain and both boxes
  "15.44  target/impact-bass-2     -21"   # the sister box has landed
  "15.464 target/chime             2"     # the logo (the chime sounds 0.4 s in)
)
# the air is cut like the picture: [from, to) in the 36 s story's seconds, one piece per shot kept
AIR="0:3.859 5.574:7.289 9.004:10.720 14.150:16.723 18.437:21.010 22.725:24.440 26.156:27.442 30.872:35.436"
af=""; ai=""; k=0
for seg in $AIR; do
  f=${seg%:*}; e=${seg#*:}
  af+="[1:a]atrim=$f:$e,asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.02,afade=t=out:st=$(python3 -c "print(round($e-$f-0.02,3))"):d=0.02[a$k];"
  ai+="[a$k]"; k=$((k+1))
done
args=(-y -loglevel error -ss 36.018 -t 20 -i "$A/target/bed-140.mp3" -i "$A/air.wav")
fil="[0:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.01,afade=t=out:st=19.3:d=0.7,volume=-1dB[m];"
fil+="${af}${ai}concat=n=$k:v=0:a=1,volume=-12dB[air];"
mix="[m][air]"; i=2
for c in "${CUES[@]}"; do
  read -r t f g s <<<"$c"
  if [ -n "${s:-}" ]; then args+=(-ss "$s" -i "$A/$f.mp3"); else args+=(-i "$A/$f.mp3"); fi
  ms=$(python3 -c "print(int(round($t*1000)))")
  fil+="[$i:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms},volume=${g}dB[s$i];"
  mix+="[s$i]"; i=$((i+1))
done
fil+="${mix}amix=inputs=$i:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:20,aformat=sample_rates=48000[out]"
ffmpeg "${args[@]}" -filter_complex "$fil" -map "[out]" -ar 48000 -c:a pcm_s16le "$A/pepa-mix.wav"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$A/pepa-mix.wav"
