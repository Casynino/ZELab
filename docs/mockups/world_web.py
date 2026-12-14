"""The sign-in scene as data the page draws by itself (client/src/scene/engine.js).

Nino, 14 Dec 2026: "when I just open the site it should be playing, no need to
load; it should be part of the thing, moving all the time, not act like a video".
So the film is gone. This takes the same world (world.py) apart: every box that
stands still, every moving thing once in its own frame, the pools of light, and
the textures on one sheet. The page builds it again in WebGL and moves it.

    python3 docs/mockups/world_web.py      ->  client/src/scene/world.json
"""
import base64, io, json, math, os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import world as w
from PIL import Image

OUT = os.path.normpath(os.path.join(HERE, "..", "..", "client", "src", "scene", "world.json"))
FACES = ("top", "right", "left", "front", "back")

# ── the textures, at the size they are seen on a sharp computer screen ──────
TEX, SIZE = [], []
def tex(im, size):
    TEX.append(im); SIZE.append(size); return im
for im, size in ((w.LORRY_SIDE, (200, 121)), (w.WALL_TEX, (320, 104)), (w.CONT_RED, (128, 58)), (w.CONT_WHITE, (128, 58)),
                 (w.SIGN_TEX, (288, 69)), (w.ARCADE_F, (384, 35)), (w.ARCADE_S, (256, 34)), (w.SHOPS_F, (320, 64)),
                 (w.SHOPS_S, (216, 64)), (w.ROOF_TEX, (256, 181)), (w.FLAG, (48, 29)), (w.BUS_SIDE, (160, 76)), (w.PLANE_SIDE, (384, 48))):
    tex(im, size)
for im in w.UMBRELLAS: tex(im, (56, 56))
DISC = tex(w.disc(0), (48, 48))
for brand in w.CARTONS:
    tex(brand["front"], (72, 56)); tex(brand["left"], (48, 48)); tex(brand["top"], (56, 48))
ALIAS = {}
for brand in w.CARTONS:                           # the far sides carry the same print
    ALIAS[id(brand["back"])] = brand["front"]; ALIAS[id(brand["right"])] = brand["left"]


def tex_id(im):
    im = ALIAS.get(id(im), im)
    for i, t in enumerate(TEX):
        if t is im: return i
    if im.size == w.FLAG.size: return TEX.index(w.FLAG)                  # its mirrored back
    if im.size == DISC.size: return TEX.index(DISC)
    raise SystemExit(f"a texture that is not on the sheet: {im.size}")


# ── recording: every box the world is made of ───────────────────────────────
MATS, BOXES = [], []

class Rec:
    """Stands in for the quads box_quads would return; world.py sets .shade on some of them."""
    def __init__(self, box): object.__setattr__(self, "box", box)
    def __setattr__(self, k, v):
        if k == "shade": self.box["shade"] = v

def box_quads(W, H, D, tex, pos=(0, 0, 0), yaw=0, layer=0, y0=0, sheen=0.10, skip=()):
    faces = []
    for k in FACES:
        t = tex.get(k)
        if t is None or t is w.CLEAR: faces.append(None)
        elif isinstance(t, Image.Image): faces.append(-1 - tex_id(t))
        else: faces.append((t[0] << 16) | (t[1] << 8) | t[2])
    b = dict(g=[W, H, D, pos[0], pos[1] + y0, pos[2], yaw], faces=faces, shade=None, sheen=sheen > 0, layer=layer)
    BOXES.append(b)
    return [Rec(b)]

def underside(W, D, colour, pos, yaw, y, shade=0.5):
    BOXES.append(dict(g=[W, 0, D, pos[0], y, pos[2], yaw], faces=[None] * 5 + [(colour[0] << 16) | (colour[1] << 8) | colour[2]],
                      shade=shade, sheen=False, layer=0))
    return []

w.r3d.box_quads, w.underside = box_quads, underside

def take():
    out = BOXES[:]; BOXES.clear(); return out

def pack(boxes, tag=lambda i, b: 0):
    out = []
    for i, b in enumerate(boxes):
        m = b["faces"] + [None] * (6 - len(b["faces"])) + [b["shade"] or 0, int(b["sheen"])]
        if m not in MATS: MATS.append(m)
        W, H, D, x, y, z, yaw = b["g"]
        row = [round(W), round(H), round(D), round(x), round(y), round(z), round((yaw + 180) % 360 - 180, 1), MATS.index(m), tag(i, b)]
        row = [int(v) if float(v).is_integer() else v for v in row]
        while row[-1] == 0 and len(row) > 8: row.pop()
        out.append(row)
    return out

# ── the moving things, each once, in its own frame, nose along +X ───────────
O = (0, 0, 0)
real = {k: getattr(w, k) for k in ("lorry", "bus", "bike", "person", "worker", "forklift", "ship", "crane", "plane", "wheel", "part")}
WHEELS = []
def wheel(*a, **k):                               # tag 4: turns about its own middle
    q = real["wheel"](*a, **k); WHEELS.append(id(BOXES[-1])); return q
w.wheel = wheel
def mesh(fn, *a, tag=None, **k):
    fn(*a, **k); b = take()
    return pack(b, tag or (lambda i, x: 4 if id(x) in WHEELS else 0))

LEGS = lambda i, b: {0: 1, 1: 2}.get(i, 0)        # 1 and 2: the two legs, out of step
MESH = {
    "lorry": mesh(real["lorry"], O, 0, 0),
    "bus": mesh(real["bus"], O, 0, 0),
    "bike": mesh(real["bike"], O, 0, 0, 0),
    "person": [mesh(real["person"], O, 0, s, phase=0, tag=LEGS) for s in w.SHIRTS],
    "worker": [mesh(real["worker"], O, 0, 0, shirt=s, box=w.CARTONS[i % 3], tag=LEGS) for i, s in enumerate(w.SHIRTS)],
    "ship": [mesh(real["ship"], O, 0), mesh(real["ship"], O, 0, k=0.95, d=-1)],
    "plane": mesh(real["plane"], O, 0),
}
real["forklift"](O, 0, 0); fl = take()
LIFTED = [i for i, b in enumerate(fl) if (round(b["g"][0]), round(b["g"][2])) in ((66, 86), (96, 96))]
assert len(LIFTED) == 3
MESH["forklift"] = pack(fl, lambda i, b: 3 if i in LIFTED else 0)           # 3: goes up with the forks
real["crane"](O, 0); cr = take()
MESH["trolley"], MESH["cable"], MESH["load"] = ([r] for r in pack(cr[-3:]))

# ── the still world: the same world() with every moving thing taken out ─────
w.lorry = lambda pos, *a, **k: real["lorry"](pos, *a, **k) if pos == w.BAY_LORRY else []
w.bus = lambda pos, yaw, spin, **k: real["bus"](pos, yaw, spin, **k) if spin == 0 else []
w.person = lambda pos, yaw, shirt, phase=None: real["person"](pos, yaw, shirt) if phase is None else []
w.worker = lambda pos, yaw, phase, **k: real["worker"](pos, yaw, phase, **k) if phase == 0.25 else []
w.bike = w.forklift = w.ship = w.plane = lambda *a, **k: []
def still_crane(pos, reach):
    real["crane"](pos, reach); del BOXES[-3:]; return []
w.crane = still_crane
w.road_quads = lambda: []                         # the page lays the road itself, along the same curve
_, _, la, _, _ = w.world(0.0); still = take()
_, _, lb, _, _ = w.world(0.37); take()

flats = [b for b in still if b["layer"] < 0 and not (round(b["g"][0]) == 1504)]      # 1504: the ground tiles
solid = [b for b in still if b["layer"] >= 0]
lights, water = [], []
for a, b in zip(la, lb):
    (p, rx, rz, c, al) = a
    row = [round(p[0]), round(p[2]), round(rx), round(rz), (c[0] << 16) | (c[1] << 8) | c[2], al]
    if c == (150, 170, 220): row[1] = round(p[2] - math.sin(p[0] / 400) * 40); water.append(row[:4])
    elif a == b: lights.append(row)

data = dict(
    flats=pack(flats), solid=pack(solid), mesh=MESH, lights=lights, water=water,
    road=[[round(x), round(z)] for (x, z) in [(-2800, 720), (-1800, 640), (-900, 580), (-200, 600), (700, 560), (1400, 260), (1950, -400), (2450, -1200), (2800, -2200), (3050, -3400), (3250, -4800), (3400, -6200)]],
)

# ── the sheet: shelves, each print with its own edge repeated around it ─────
PAD, AW, AH = 4, 1024, 512
order = sorted(range(len(TEX)), key=lambda i: -SIZE[i][1])
sheet = Image.new("RGBA", (AW, AH), (0, 0, 0, 0))
x = y = shelf = 0
place = [None] * len(TEX)
for i in order:
    tw, th = SIZE[i]
    if x + tw + 2 * PAD > AW: x, y, shelf = 0, y + shelf, 0
    shelf = max(shelf, th + 2 * PAD)
    assert y + shelf <= AH, "the sheet is full"
    im = TEX[i].convert("RGBA").resize((tw, th), Image.LANCZOS)
    big = im.resize((tw + 2 * PAD, th + 2 * PAD), Image.NEAREST, box=(0, 0, tw, th))
    for (sx, sy, sw, sh, dx, dy) in ((0, 0, tw, 1, PAD, 0), (0, th - 1, tw, 1, PAD, th + PAD), (0, 0, 1, th, 0, PAD), (tw - 1, 0, 1, th, tw + PAD, PAD)):
        strip = im.crop((sx, sy, sx + sw, sy + sh)).resize((tw if sw > 1 else PAD, th if sh > 1 else PAD))
        big.paste(strip, (dx, dy))
    big.paste(im, (PAD, PAD))
    sheet.paste(big, (x, y))
    avg = im.resize((1, 1), Image.BOX).getpixel((0, 0))
    place[i] = [x + PAD, y + PAD, tw, th, (avg[0] << 16) | (avg[1] << 8) | avg[2]]
    x += tw + 2 * PAD
buf = io.BytesIO(); sheet.save(buf, "WEBP", quality=58, method=6, alpha_quality=40)
data["mats"] = MATS
data["tex"] = place
data["disc"] = TEX.index(DISC)
data["sheet"] = "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()
text = json.dumps(data, separators=(",", ":"))
open(OUT, "w").write(text)
if "--look" in sys.argv: sheet.save(sys.argv[-1])
import gzip
print(f"{len(solid)} boxes, {len(flats)} flats, {len(MATS)} materials, sheet {len(buf.getvalue())} B, file {len(text)} B, gzip {len(gzip.compress(text.encode(), 9))} B")
