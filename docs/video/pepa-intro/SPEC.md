# Pepa — delivered to Kilimanjaro (v3, 20 s cut)

36 s, 1080 × 1920, 30 fps, for ZELab. Nino asked (11 Dec 2026): the intro is only the Pepa logo, animated and shining;
a plane brings the box to the middle of Kilimanjaro, natural places; a real 3D model like Target Express's film; much
more 3D; 30–40 s; the code must not be covered. v3 (same day): Target's latest music; more realistic; the box full 3D
like the /p mockups (open display, booklets inside and beside it); the end says the product is distributed only by ZELab.

## Look
- Two Three.js worlds in one canvas: the world (1 unit = 10 m: Kibo with crater and snow cap, Mawenzi, the forest belt,
  savanna, acacias, a sea of cloud that becomes a belt round the mountain below it, golden-hour sky) and the box's
  world (1 unit = 1 cm: the real 77 × 44 carton from the factory print file, a boulder, grass, acacias, dust).
- The plane: "Boeing 747-8F Blank" by North Tower Ink. (Sketchfab, CC BY 4.0), painted Pepa: white, a peach belly with
  an ink pinstripe that sweeps up onto a white fin, the full-colour Pepa mark behind the forward door and on the fin,
  "Natural unrefined rolling papers" high on the rear fuselage. The model's door and skin pieces carry the paint too.
- The booklets: the real 77 × 44 booklet (80 × 26.2 × 4.15 mm) cut from page 2 of the factory print file
  (assets/box/bk_*.png). 50 stand in two layers of 25, spines up; the lid folds at 63 mm so the hinge half stands and
  the free half shows its printed scene, as the real box displays; two booklets come out and lie in front.
- Finish: both worlds drawn at 1.5× into linear half-float buffers (24-bit depth), composited, depth of field from the
  box's depth (box shots only), a light S-curve, film grain. Terrain has baked sun shadows and sky occlusion. No tone
  mapping, so the print keeps its colours; fog colour is linear because the buffers are.
- Type: Sora. No sparkles, no scrolling bands.

## The 20 s cut (Nino, 11 Dec 2026: "make the video 20 sec"; the end card without the slogan)
The story below is still animated on its 36 s timeline; the film plays an edit of it (EDL in index.html, source beats ->
film beat): 0–9 (cover, overtake), 13–17 (alongside), 21–25 (door, drop, the blank sheet falls), 33–39 (it folds, fills,
shuts), 43–49 (lands, opens), 53–57 (booklets, 50 leaves), 61–64 (the code), 72–end (both boxes, end card from 15.46 s).
Every cut removes whole bars, so the music's grid holds; the bed enters on its bar 21 (36.018 s) so its last hit lands on
the end card's second shine (18.87 s). Left out: the cloud reveal, "50 booklets", the plane bringing the 70 × 36 box.
The end card: the mark, the two boxes' names, Distributed exclusively by ZELab, www.zelab.site (no slogan line).

## Shots of the 36 s story (source seconds; the music is 140 BPM, one beat 0.4288 s, b(n) in index.html)
| s | shot |
|---|---|
| 0–2.57 | Cover: the Pepa mark alone over Kibo above the clouds; a light runs across it, it glows on the beat |
| 2.57–5.15 | The mark flies past the lens; the Pepa 747 overtakes from behind and heads for the summit |
| 5.15–7.29 | Alongside the plane over the snow: the livery |
| 7.29–10.29 | From below: the door glows, on the bar (9.86) a parcel of light drops |
| 10.29–12.0 | The blank sheet falls, die-lines glowing; the cloud hides the moment it takes its print |
| 12.0–18.87 | Printed, it folds on the beats, takes its 50 booklets, shuts, lands on a rock with Kibo behind |
| 18.87–24.4 | It opens as a display; 50 booklets; two come out and lie on the rock (50 leaves) |
| 24.4–27.4 | Its code, outlined and read by a line of light, never covered |
| 27.4–36 | Low hero angle: the plane drops the 70 × 36 box beside it; end card: mark, line, names, distributed exclusively by ZELab, www.zelab.site |

## Sound
Target Express holiday reel's bed (assets/audio/target/bed-140.mp3) from its bar 12 (20.581 s), its last hit on the
end card's second shine (34.30); the reel's jet-flyby, jet-cruise, whoosh-cinematic, impact-bass-2, riser and chime;
tools/air.py (seeded low jet bed, fall wind, breeze); cues in tools/mix.sh; loudnorm −14 LUFS / −1.5 dBTP.
