/*
  THE SIGN-IN SCENE, DRAWN BY THE PAGE.

  Nino, 14 Dec 2026: "when I just open the site it should be playing — no need to download, no need to load.
  It should be part of the thing, moving all the time, not act like a video."

  It was a film (docs/mockups/world.py): the picture had to arrive, then the film had to arrive, and on a weak
  line it never did. This is the same world — the Lab, the port, Kariakoo, the road, the plane, through the same
  camera — as shapes (world.json, made by docs/mockups/world_web.py) that WebGL draws live, sharp at any size.
  vite.config.js puts this file and its data INSIDE index.html, so the scene is moving at the first paint,
  before the app's own code has arrived.

  It answers on window.__scene:
    start()      show it and move (the page needs #scene-hold with #scene in it)
    stop()       hide it and give the graphics memory back (signed in: nothing runs behind the app)
    drawn        a promise: the scene is on its canvas with its prints (or cannot be drawn)
    failed       true when this device cannot draw it (Login then shows the still picture)
*/
export default function engine(WORLD) {
  var LOOP = 24000; // ms: the time the lorries take along the whole road, as in the film
  var RAD = Math.PI / 180, TAU = Math.PI * 2;
  var SHORE = 900, LANE = SHORE + 760, PORT = [520, 790], MARKET = [1100, -700];
  // The two ways of holding a screen, each with its own camera (world.py CAMS). `top`: how far down the
  // picture starts, and `pinTop`: a tall screen keeps the sky at the top, a wide one keeps the middle.
  var CAMS = {
    portrait: { w: 840, h: 1680, at: [400, 0, -250], dist: 5300, az: -46, el: 16, fov: 50, top: 0.02, pinTop: true },
    landscape: { w: 1600, h: 900, at: [720, 0, -500], dist: 5600, az: -40, el: 16, fov: 38, top: 0.06, pinTop: false },
  };

  // ── small vector sums ──
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  var SUN = norm([0.45, 0.8, -0.6]);

  function camera(c) {
    var a = c.az * RAD, e = c.el * RAD;
    var eye = [c.at[0] + c.dist * Math.sin(a) * Math.cos(e), c.dist * Math.sin(e), c.at[2] + c.dist * Math.cos(a) * Math.cos(e)];
    var fwd = norm([c.at[0] - eye[0], c.at[1] - eye[1], c.at[2] - eye[2]]);
    var right = norm(cross(fwd, [0, 1, 0]));
    return { eye: eye, fwd: fwd, right: right, up: cross(right, fwd), f: c.h / 2 / Math.tan((c.fov * RAD) / 2),
      horizon: 0.5 - Math.tan(c.el * RAD) / (2 * Math.tan((c.fov * RAD) / 2)) };
  }

  // ── the road: the same curve world.py drives along, with its own length table ──
  var road = (function () {
    var P = [WORLD.road[0]].concat(WORLD.road, [WORLD.road[WORLD.road.length - 1]]), pts = [], n = Math.floor(400 / (P.length - 3));
    function c(a, b, d, e, t) { return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); }
    for (var i = 1; i < P.length - 2; i++) {
      for (var k = 0; k < n; k++) pts.push([c(P[i - 1][0], P[i][0], P[i + 1][0], P[i + 2][0], k / n), c(P[i - 1][1], P[i][1], P[i + 1][1], P[i + 2][1], k / n)]);
    }
    pts.push(P[P.length - 1]);
    var cum = [0];
    for (i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    var length = cum[cum.length - 1];
    function heading(j) { var a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)]; return Math.atan2(-(b[1] - a[1]), b[0] - a[0]); }
    return { pts: pts, length: length, at: function (s) {
      var d = Math.max(0, Math.min(0.9999, s)) * length, lo = 0, hi = cum.length - 2;
      while (lo < hi) { var m = (lo + hi + 1) >> 1; if (cum[m] <= d) lo = m; else hi = m - 1; }
      var u = (d - cum[lo]) / (cum[lo + 1] - cum[lo] || 1), a = pts[lo], b = pts[lo + 1], h = heading(lo), turn = heading(lo + 1) - h;
      // The heading is eased between the curve's points, so a lorry turns instead of clicking round.
      return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, yaw: h + turn * u };
    } };
  })();

  // ── shapes: a box row [W,H,D,x,y,z,yaw,material,tag] into its faces ──
  // A face: 4 corners (top-left first, as seen from outside), its normal, the colour or the print on it.
  var SHEET_W = 1024, SHEET_H = 512;
  var UVS = [0, 0, 1, 0, 1, 1, 0, 1], SHEEN = [0, 0.02, 0.07, 0.03];
  function faces(row) {
    var w = row[0] / 2, H = row[1], d = row[2] / 2, yaw = row[6] * RAD, cs = Math.cos(yaw), sn = Math.sin(yaw), mat = WORLD.mats[row[7]], out = [];
    var F = [
      [[-w, H, -d], [w, H, -d], [w, H, d], [-w, H, d]],
      [[w, H, d], [w, H, -d], [w, 0, -d], [w, 0, d]],
      [[-w, H, -d], [-w, H, d], [-w, 0, d], [-w, 0, -d]],
      [[-w, H, d], [w, H, d], [w, 0, d], [-w, 0, d]],
      [[w, H, -d], [-w, H, -d], [-w, 0, -d], [w, 0, -d]],
      [[-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d]],
    ];
    for (var i = 0; i < 6; i++) {
      var m = mat[i];
      if (m === null) continue;
      var c = F[i].map(function (p) { return [p[0] * cs + p[2] * sn + row[3], p[1] + row[4], -p[0] * sn + p[2] * cs + row[5]]; });
      var e1 = [c[3][0] - c[0][0], c[3][1] - c[0][1], c[3][2] - c[0][2]], e2 = [c[1][0] - c[0][0], c[1][1] - c[0][1], c[1][2] - c[0][2]];
      var t = m < 0 ? WORLD.tex[-1 - m] : null, rgb = t ? t[4] : m;
      out.push({ c: c, n: norm(cross(e1, e2)), rgb: [rgb >> 16, (rgb >> 8) & 255, rgb & 255], tex: t, shade: mat[6], sheen: mat[7],
        tag: row[8] || 0, hub: [row[3], row[4] + H / 2], turns: t === WORLD.tex[WORLD.disc] });
    }
    return out;
  }
  function shape(rows) { return rows.reduce(function (all, r) { return all.concat(faces(r)); }, []); }

  // ── a list of corners for the graphics card: place, print, colour, kind ──
  // kind 0 plain, 1 print, 2 a pool of light. 28 bytes a corner, 4 corners a face.
  function Batch(size) {
    this.buf = new ArrayBuffer(size * 112); this.f = new Float32Array(this.buf); this.b = new Uint8Array(this.buf); this.n = 0; this.max = size;
  }
  Batch.prototype.face = function (c, uv, r, g, b, a, kind, shade, sheen) {
    if (this.n >= this.max) return;
    for (var i = 0; i < 4; i++) {
      var o = (this.n * 4 + i) * 7, y = o * 4 + 20;
      this.f[o] = c[i][0]; this.f[o + 1] = c[i][1]; this.f[o + 2] = c[i][2]; this.f[o + 3] = uv[i * 2]; this.f[o + 4] = uv[i * 2 + 1];
      this.b[y] = r; this.b[y + 1] = g; this.b[y + 2] = b; this.b[y + 3] = a;
      this.b[y + 4] = kind; this.b[y + 5] = Math.min(255, shade * 200); this.b[y + 6] = sheen ? SHEEN[i] * 255 : 0;
    }
    this.n++;
  };
  function lit(n, set) { return set || 0.66 + 0.38 * Math.max(0, dot(n, SUN)); }
  function sheetUV(t) {
    var a = t[0] / SHEET_W, b = t[1] / SHEET_H, w = t[2] / SHEET_W, h = t[3] / SHEET_H;
    return UVS.map(function (v, i) { return i % 2 ? b + v * h : a + v * w; });
  }
  WORLD.tex.forEach(function (t) { t.uv = sheetUV(t); });
  function away(q, c, n, eye) { return dot(n, [eye[0] - c[0][0], eye[1] - c[0][1], eye[2] - c[0][2]]) <= 0; }
  function put(batch, q, c, n, eye) {
    if (away(q, c, n, eye)) return;
    batch.face(c, q.tex ? q.tex.uv : UVS, q.rgb[0], q.rgb[1], q.rgb[2], 255, q.tex ? 1 : 0, lit(n, q.shade), q.sheen);
  }

  /** A moving thing, set down at (x, y, z) with its nose toward `yaw`. `m`: wheels, legs, forks. */
  function place(batch, mesh, x, y, z, yaw, eye, m) {
    var cs = Math.cos(yaw), sn = Math.sin(yaw), spin = (m && m.spin) || 0, wc = Math.cos(spin), ws = Math.sin(spin);
    for (var i = 0; i < mesh.length; i++) {
      var q = mesh[i], n = [q.n[0] * cs + q.n[2] * sn, q.n[1], -q.n[0] * sn + q.n[2] * cs];
      var dx = q.tag === 1 ? m.leg : q.tag === 2 ? -m.leg : 0, dy = q.tag === 3 ? m.lift : 0, c = [];
      for (var k = 0; k < 4; k++) {
        var p = q.c[k], px = p[0] + dx, py = p[1] + dy;
        if (q.turns) { // the disc on a wheel rolls forward about its hub
          var hx = p[0] - q.hub[0], hy = p[1] - q.hub[1];
          px = q.hub[0] + hx * wc + hy * ws; py = q.hub[1] - hx * ws + hy * wc;
        }
        c.push([px * cs + p[2] * sn + x, py + y, -px * sn + p[2] * cs + z]);
      }
      put(batch, q, c, n, eye);
    }
  }
  function ahead(x, z, yaw, dx, dz) { return [x + dx * Math.cos(yaw) + dz * Math.sin(yaw), z - dx * Math.sin(yaw) + dz * Math.cos(yaw)]; }
  function light(batch, cam, x, z, rx, rz, rgb, alpha) {
    var k = 1.45, c = [[x - rx * k, 0, z - rz * k], [x + rx * k, 0, z - rz * k], [x + rx * k, 0, z + rz * k], [x - rx * k, 0, z + rz * k]];
    for (var i = 0; i < 4; i++) { // one corner behind the camera would stretch it over the whole screen
      if (dot([c[i][0] - cam.eye[0], -cam.eye[1], c[i][2] - cam.eye[2]], cam.fwd) < 60) return;
    }
    batch.face(c, [-k, -k, k, -k, k, k, -k, k], rgb >> 16, (rgb >> 8) & 255, rgb & 255, alpha * 255, 2, 1, 0);
  }

  var MESH = {}; // built once
  Object.keys(WORLD.mesh).forEach(function (k) {
    var m = WORLD.mesh[k];
    MESH[k] = Array.isArray(m[0][0]) ? m.map(shape) : shape(m);
  });
  var SOLID = shape(WORLD.solid), FLAT = shape(WORLD.flats);

  // ── everything that moves, at time t (0..1, round and round). The numbers are world.py's. ──
  function movers(b, t, cam) {
    var eye = cam.eye, s, r, p, i, v, w;
    function walk(mesh, x0, dx, z, ph, beat, amp, half) {
      var a = (t + ph) * half * Math.PI;
      // Turning round takes a moment at each end instead of a snap.
      var back = Math.sin(a) < 0 === dx > 0 ? 0 : Math.PI, turn = Math.abs(Math.sin(a));
      if (turn < 0.1) back = Math.PI / 2 + (back - Math.PI / 2) * (turn / 0.1);
      place(b, mesh, x0 + (Math.cos(a) + 1) / 2 * dx, 0, z, back, eye, { leg: Math.sin((t + ph) * beat * TAU) * amp });
    }
    // the road: three lorries, two daladalas, three boda
    for (i = 0; i < 3; i++) { s = (t + i * 0.33) % 1; r = road.at(s); place(b, MESH.lorry, r.x, 0, r.z, r.yaw, eye, { spin: s * road.length / 30 }); }
    for (i = 0; i < 2; i++) { s = (t + (i ? 0.92 : 0.45)) % 1; r = road.at(s); p = ahead(r.x, r.z, r.yaw, 0, -70); place(b, MESH.bus, p[0], 0, p[1], r.yaw, eye, { spin: s * road.length / 26 }); }
    for (i = 0; i < 3; i++) { s = (t + [0.17, 0.5, 0.83][i]) % 1; r = road.at(s); p = ahead(r.x, r.z, r.yaw, 0, i === 1 ? -95 : 95); place(b, MESH.bike, p[0], 0, p[1], r.yaw, eye, { spin: s * road.length / 22 }); }
    // the forklift, from the stacks to the lorry's side and back, and the two who carry
    v = (Math.cos(t * 2 * TAU) + 1) / 2;
    place(b, MESH.forklift, -180 + v * 410, 0, 330, Math.sin(t * 2 * TAU) > 0 ? Math.PI : 0, eye, { lift: (1 - v) * 60 });
    walk(MESH.worker[0], 40, 300, 470, 0, 8, 14, 4);
    walk(MESH.worker[0], 520, -240, 420, 0.5, 8, 14, 4);
    // the market's crowd, people crossing the apron, dockers on the quay
    w = MARKET;
    walk(MESH.person[3], w[0] - 380, 520, w[1] + 220, 0, 7, 12, 2);
    walk(MESH.person[4], w[0] + 420, -500, w[1] + 220, 0.4, 7, 12, 2);
    walk(MESH.person[5], w[0] - 120, 300, w[1] + 220, 0.7, 7, 12, 2);
    walk(MESH.person[1], -700, 1100, 560, 0.15, 7, 12, 2);
    walk(MESH.person[2], 500, -1100, 600, 0.65, 7, 12, 2);
    walk(MESH.worker[4], -300, 900, SHORE - 40, 0.3, 8, 14, 2);
    walk(MESH.worker[5], 1200, -700, SHORE - 40, 0.8, 8, 14, 2);
    // the crane: the trolley runs out over the water and the container hangs under it
    v = (Math.cos(t * TAU) + 1) / 2;
    var tz = PORT[1] - 60 + v * 640, hang = 130 + 110 * Math.sin(v * Math.PI);
    place(b, MESH.trolley, PORT[0], 0, tz - CR.trolley, 0, eye);
    place(b, MESH.load, PORT[0], hang - CR.loadY, tz - CR.load, 0, eye);
    cable(b, PORT[0], hang + 58, 386, tz, eye);
    // the ships, one arriving and one leaving farther out
    place(b, MESH.ship[0], 5400 - t * 8600, Math.sin(t * 2 * TAU) * 7, LANE, 0, eye);
    v = (t + 0.5) % 1;
    place(b, MESH.ship[1], -3400 + v * 8600, Math.sin(v * 2 * TAU + 1) * 7, LANE + 700, 0, eye);
  }
  // Where the crane's moving parts were recorded (reach 0): taken off again when they are placed.
  var CR = { trolley: WORLD.mesh.trolley[0][5], load: WORLD.mesh.load[0][5], loadY: WORLD.mesh.load[0][4] };
  MESH.trolley = shape([WORLD.mesh.trolley[0].slice(0, 3).concat([0], WORLD.mesh.trolley[0].slice(4))]);
  MESH.load = shape([WORLD.mesh.load[0].slice(0, 3).concat([0], WORLD.mesh.load[0].slice(4))]);
  function cable(b, x, y0, y1, z, eye) {
    shape([[6, y1 - y0, 6, x, y0, z, 0, WORLD.mesh.cable[0][7]]]).forEach(function (q) { put(b, q, q.c, q.n, eye); });
  }

  function lights(b, t, cam) {
    var i, r, p, l;
    for (i = 0; i < WORLD.lights.length; i++) { l = WORLD.lights[i]; light(b, cam, l[0], l[1], l[2], l[3], l[4], l[5]); }
    var sx = 5400 - t * 8600, s2 = -3400 + ((t + 0.5) % 1) * 8600, W = 0xffffff;
    light(b, cam, sx + 760, LANE, 720, 60, W, 0.12); light(b, cam, sx - 330, LANE, 70, 60, W, 0.35);
    light(b, cam, s2 - 700, LANE + 700, 650, 50, W, 0.1); light(b, cam, s2 + 300, LANE + 700, 60, 50, W, 0.3);
    for (i = 0; i < WORLD.water.length; i++) { l = WORLD.water[i]; light(b, cam, l[0], l[1] + Math.sin(t * TAU + l[0] / 400) * 40, l[2], l[3], 0x96aadc, 0.07); }
    for (i = 0; i < 3; i++) { r = road.at((t + i * 0.33) % 1); p = ahead(r.x, r.z, r.yaw, 420, 0); light(b, cam, p[0], p[1], 260, 120, 0xffecc8, 0.26); }
  }

  /** The ground, the fields, the shore and the road: laid in order, flat, no depth between them. */
  function ground(b, eye) {
    function slab(x0, x1, z0, z1, rgb) { b.face([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], UVS, rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255, 0, lit([0, 1, 0]), 0); }
    slab(-30000, 40000, -40000, SHORE, 0x3c302c);
    slab(-30000, 40000, SHORE, 9000, 0x1e2236);
    FLAT.forEach(function (q) { put(b, q, q.c, q.n, eye); });
    function strip(half, rgb, dashes) {
      var P = road.pts, up = lit([0, 1, 0]);
      function edge(i, side) {
        var a = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
        return [P[i][0] - (c[1] - a[1]) / l * half * side, 0, P[i][1] + (c[0] - a[0]) / l * half * side];
      }
      for (var i = 0; i < P.length - 1; i++) {
        if (dashes && i % 8 > 1) continue;
        b.face([edge(i, -1), edge(i + 1, -1), edge(i + 1, 1), edge(i, 1)], UVS, rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255, 0, up, 0);
      }
    }
    strip(150, 0x160f0e); strip(130, 0x463e3c); strip(5, 0xd6ccc2, true);
  }

  // ── the graphics card ──
  var VS = 'precision highp float;attribute vec3 p;attribute vec2 u;attribute vec4 c;attribute vec4 k;uniform vec3 eye,R,U,F;uniform vec4 m;varying vec2 vu;varying vec4 vc;varying vec3 vk;' +
    'void main(){vec3 d=p-eye;float X=dot(d,R),Y=dot(d,U),Z=dot(d,F);gl_Position=vec4(m.x*X+m.z*Z,m.y*Y+m.w*Z,(Z*40150.-12000000.)/39850.,Z);vu=u;vc=c;vk=k.xyz*vec3(255.,1.275,1.);}';
  // Phones round "medium" numbers coarsely enough to smear the prints; the fine ones wherever there are any.
  var FINE = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  var FS = FINE + 'varying vec2 vu;varying vec4 vc;varying vec3 vk;uniform sampler2D s;uniform float on;' +
    'void main(){if(vk.x>1.5){float a=vc.a*(1.-smoothstep(.4,1.45,length(vu)));gl_FragColor=vec4(vc.rgb*a,a);return;}' +
    'vec4 t=vec4(vc.rgb,1.);if(vk.x>.5&&on>.5){t=texture2D(s,vu,-.6);if(t.a<.5)discard;t.rgb/=t.a;}gl_FragColor=vec4(mix(t.rgb*vk.y,vec3(1.,.98,.94),vk.z),1.);}';
  // The sky behind (way 0) and the evening haze over the far plain (way 1): both only change from top to bottom.
  var SKY_VS = 'attribute vec3 p;void main(){gl_Position=vec4(p.xy,0.,1.);}';
  var SKY_FS = FINE + 'uniform vec4 h;void main(){float y=(h.x-gl_FragCoord.y-h.y)/h.z;' +
    'if(h.w<.5){float k=pow(max(0.,1.-abs(y)/.55),2.2);gl_FragColor=vec4((vec3(7.,6.,6.)+vec3(96.,24.,18.)*k)/255.,1.);}' +
    'else{float a=y<0.?0.:.925*pow(max(0.,1.-y/.3),1.4);gl_FragColor=vec4(vec3(100.,30.,24.)/255.*a,a);}}';

  var gl, canvas, prog, sky, buf = {}, cams = {}, texOn = 0, running = false, raf = 0, began = 0, sheet = null;
  var moving = new Batch(2600), glow = new Batch(80), fly = new Batch(60), scale = 0, scaleWas = 0, before = 0, settled = false, slow = 0, frames = 0, last = 0;
  var seen, api = { start: start, stop: stop, failed: false, frames: 0, drawn: new Promise(function (done) { seen = done; }) };
  window.__scene = api;

  function program(v, f, names) {
    var p = gl.createProgram(), out = { p: p };
    [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (x) { var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); gl.attachShader(p, s); });
    ['p', 'u', 'c', 'k'].forEach(function (a, i) { gl.bindAttribLocation(p, i, a); });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'scene');
    names.forEach(function (n) { out[n] = gl.getUniformLocation(p, n); });
    return out;
  }
  function upload(batch, way) {
    if (!batch.vbo) batch.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, batch.f.subarray(0, batch.n * 28), way);
  }
  function draw(batch) {
    if (!batch.n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.vbo);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 28, 20); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 28, 24);
    gl.drawElements(gl.TRIANGLES, batch.n * 6, gl.UNSIGNED_SHORT, 0);
  }
  function wash(way, v) { // sky or haze, over the whole screen
    gl.useProgram(sky.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf.screen);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    for (var i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
    gl.uniform4f(sky.h, canvas.height, v.oy + v.s * v.c.h * v.cam.horizon, v.s * v.c.h, way);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (i = 1; i < 4; i++) gl.enableVertexAttribArray(i);
    gl.useProgram(prog.p);
  }

  function setUp() {
    gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('no webgl');
    prog = program(VS, FS, ['eye', 'R', 'U', 'F', 'm', 's', 'on']); sky = program(SKY_VS, SKY_FS, ['h']);
    var idx = new Uint16Array(2600 * 6);
    for (var i = 0; i < 2600; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    buf.screen = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf.screen);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
    for (i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    moving.vbo = glow.vbo = fly.vbo = null; cams = {}; texOn = 0;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL); gl.clearColor(0.03, 0.024, 0.024, 1);
    if (sheet) print();
    else {
      // The prints are in this file too; opening them takes a few thousandths of a second. Until then each
      // printed face carries its own average colour.
      var im = new Image();
      im.onload = function () { sheet = im; print(); if (running) draws(performance.now()); };
      im.onerror = seen;
      im.src = WORLD.sheet;
    }
  }
  function print() {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    texOn = 1;
  }

  /** The size of the canvas, and where the camera's own frame sits on it: filled edge to edge, never stretched. */
  function fit() {
    var box = canvas.parentNode, w = box.clientWidth || innerWidth, h;
    // The installed app on an iPhone gives the page a height that stops short of the bottom of the glass (a bare
    // strip under the picture, 14 Dec 2026), so there the glass itself is asked.
    if (navigator.standalone === true) {
      h = Math.max(innerHeight, innerWidth > innerHeight ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height));
      box.style.height = h + 'px';
    } else h = box.clientHeight || innerHeight;
    if (!scale) scale = Math.min(2, window.devicePixelRatio || 1);
    var k = Math.min(scale, Math.sqrt(5e6 / (w * h))), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    var name = h > w ? 'portrait' : 'landscape', c = CAMS[name];
    if (!cams[name]) {
      var cam = camera(c), g = new Batch(1600), o = new Batch(2600);
      ground(g, cam.eye); SOLID.forEach(function (q) { put(o, q, q.c, q.n, cam.eye); });
      upload(g, gl.STATIC_DRAW); upload(o, gl.STATIC_DRAW);
      cams[name] = { c: c, cam: cam, ground: g, solid: o };
    }
    return { name: name, cw: cw, ch: ch };
  }
  function look(now) {
    var size = fit(), v = cams[size.name], c = v.c, still = reduced();
    // The slow drift in and back the film had (38 s each way). Someone who asked their device for less motion gets
    // the lorries and the people but not the moving camera: plenty of office PCs have that switch on, and there the
    // whole picture stood still (Nino, 14 Dec 2026: "on a PC it is like a stuck picture").
    var q = still ? 0 : (1 - Math.cos((now - began) / 38000 * Math.PI)) / 2, zoom = 1 + 0.06 * q;
    var bw = size.cw * 1.06, bh = size.ch * (1.03 - c.top), s = Math.max(bw / c.w, bh / c.h) * zoom;
    v.s = s;
    v.ox = size.cw / 2 - (s * c.w) / 2 - 0.012 * q * size.cw;
    v.oy = (c.pinTop ? c.top * size.ch : c.top * size.ch + (bh - s * c.h) / 2) + (c.pinTop ? -0.03 * q : 0.01 * q) * size.ch;
    v.m = [2 * s * v.cam.f / size.cw, 2 * s * v.cam.f / size.ch, 2 * (v.ox + s * c.w / 2) / size.cw - 1, 1 - 2 * (v.oy + s * c.h / 2) / size.ch];
    return v;
  }

  function frame(now) {
    var v = look(now), cam = v.cam, t = ((now - began) / LOOP) % 1;
    moving.n = glow.n = fly.n = 0;
    movers(moving, t, cam); lights(glow, t, cam);
    // The cargo plane: in from the far right, low over the plain, growing as it comes.
    place(fly, MESH.plane, 9000 - 12000 * t, 450, -4500 + 7100 * t, Math.atan2(-7100, -12000), cam.eye);
    upload(moving, gl.DYNAMIC_DRAW); upload(glow, gl.DYNAMIC_DRAW); upload(fly, gl.DYNAMIC_DRAW);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    wash(0, v);
    gl.uniform3fv(prog.eye, cam.eye); gl.uniform3fv(prog.R, cam.right); gl.uniform3fv(prog.U, cam.up); gl.uniform3fv(prog.F, cam.fwd);
    gl.uniform4fv(prog.m, v.m); gl.uniform1f(prog.on, texOn);
    draw(v.ground);
    gl.enable(gl.DEPTH_TEST); draw(v.solid); draw(moving);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); draw(glow); wash(1, v);
    gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); draw(fly);
    api.frames++;
    if (texOn) seen();
  }
  function tick(now) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    // A machine that cannot keep up gets fewer dots, not a slower scene. But an iPhone saving battery runs every
    // page at half pace whatever it draws: if fewer dots did not help, they are put back and left alone.
    if (last && now - last < 250) { frames++; slow += now - last; }
    last = now;
    if (frames >= 45 && !settled) {
      var pace = slow / frames;
      frames = slow = 0;
      if (before && pace > before * 0.85) { scale = scaleWas; settled = true; }
      else if (pace > 40 && scale > 0.75) { before = pace; scaleWas = scale; scale = Math.max(0.75, scale * 0.7); }
      else if (before) before = 0;
    }
    draws(now);
  }
  function draws(now) { try { frame(now); } catch (e) { fail(e); } }
  function fail(e) { api.failed = true; running = false; seen(); cancelAnimationFrame(raf); if (window.console) console.warn('scene', e); if (api.onfail) api.onfail(); }
  var rm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reduced() { return !!(rm && rm.matches); }

  function start() {
    if (running || api.failed) return;
    canvas = document.getElementById('scene');
    if (!canvas) return;
    document.documentElement.classList.add('scene');
    try {
      if (!gl) {
        canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); cancelAnimationFrame(raf); });
        canvas.addEventListener('webglcontextrestored', function () { try { setUp(); if (running) { last = 0; raf = requestAnimationFrame(tick); } } catch (e) { fail(e); } });
        setUp();
      }
    } catch (e) { fail(e); return; }
    running = true; last = 0;
    // Opened partway through, with the lorry at the bay, one on the road and the plane already in the sky.
    if (!began) began = performance.now() - LOOP * 0.36;
    draws(performance.now());
    if (running) raf = requestAnimationFrame(tick);
  }
  function stop() {
    running = false; cancelAnimationFrame(raf);
    document.documentElement.classList.remove('scene');
    if (canvas && gl) { canvas.width = canvas.height = 1; } // the picture's memory goes back to the phone
  }
}
