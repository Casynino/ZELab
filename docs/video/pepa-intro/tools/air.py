#!/usr/bin/env python3
"""The film's air, under the real jet recordings (mix.sh): a low jet bed while the plane is on screen, the wind of
the fall, a light breeze on the ground and the plane passing far off at the end. Seeded noise, so every run writes the same
file. Film seconds; writes assets/audio/air.wav (36 s, 24 kHz mono, peak -3 dBFS). usage: python3 tools/air.py"""
import math, os, random, struct, wave

SR, DUR = 24000, 36.0
N = int(SR * DUR)
rnd = random.Random(20261211)

def env(points):
    """piecewise-linear envelope over film time"""
    def f(t):
        if t <= points[0][0]: return points[0][1]
        for (t0, v0), (t1, v1) in zip(points, points[1:]):
            if t < t1: return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
        return points[-1][1]
    return f

# the jet near (roar + whine) and far (rumble); the wind of the fall; the breeze on the ground
near = env([(0, 0.0), (2.3, 0.02), (2.85, 0.3), (3.15, 0.5), (3.7, 0.22), (5.0, 0.12), (5.1, 0.25), (7.25, 0.25),
            (7.3, 0.3), (9.85, 0.3), (10.3, 0.1), (11.0, 0.0), (28.3, 0.0), (29.1, 0.1), (30.2, 0.03), (31.3, 0.0)])
far = env([(0, 0.18), (2.4, 0.22), (3.1, 0.55), (5.0, 0.4), (10.3, 0.42), (11.2, 0.05), (12, 0.0), (28.0, 0.0),
           (29.0, 0.25), (30.8, 0.08), (33.0, 0.0)])
wind = env([(0, 0.0), (10.0, 0.0), (10.4, 0.35), (11.6, 0.9), (12.0, 1.0), (12.6, 0.6), (15.0, 0.4), (17.6, 0.18),
            (18.8, 0.06), (19.2, 0.05), (36, 0.05)])

def a(fc): return 1.0 - math.exp(-2 * math.pi * fc / SR)
aR1, aR2 = a(110), a(110)
aB_lo, aB_hi = a(260), a(1100)
aW_lo, aW_hi = a(2100), a(3600)
aN_lo, aN_hi = a(320), a(1300)

r1 = r2 = bl = bh = wl = wh = nl = nh = 0.0
out = [0.0] * N
for i in range(N):
    t = i / SR
    x = rnd.random() * 2 - 1
    # rumble: twice low-passed
    r1 += aR1 * (x - r1); r2 += aR2 * (r1 - r2)
    # roar: a band of noise
    bl += aB_lo * (x - bl); bh += aB_hi * (x - bh); roar = bh - bl
    # whine: high band, rises as the plane comes close
    wl += aW_lo * (x - wl); wh += aW_hi * (x - wh); whine = wh - wl
    # wind: a band with slow gusts
    nl += aN_lo * (x - nl); nh += aN_hi * (x - nh)
    gust = 0.65 + 0.35 * math.sin(2 * math.pi * 0.43 * t + 0.7) * math.sin(2 * math.pi * 0.17 * t + 2.1)
    nv = near(t)
    out[i] = far(t) * r2 * 9.0 + nv * roar * 2.2 + nv * nv * whine * 1.4 + wind(t) * gust * (nh - nl) * 2.6

peak = max(abs(v) for v in out) or 1.0
g = 10 ** (-3 / 20) / peak
# 20 ms fades at the ends
fade = int(0.02 * SR)
for i in range(fade):
    out[i] *= i / fade; out[N - 1 - i] *= i / fade
here = os.path.dirname(os.path.abspath(__file__))
path = os.path.join(here, "..", "assets", "audio", "air.wav")
with wave.open(path, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, v * g)) * 32767)) for v in out))
print("wrote", os.path.normpath(path), f"{DUR:.1f} s")
