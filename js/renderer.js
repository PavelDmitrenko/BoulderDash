/* Boulder Dash: Crystal Caverns — procedural HD canvas renderer.
 * No external images: every sprite, rock and particle is drawn in code. */
(function (root) {
  'use strict';

  const Level = root.BD.Level;
  const { TILE, TILE_SIZE: TS, COLS, ROWS, OBJ } = Level;
  const W = COLS * TS;
  const H = ROWS * TS;
  const TAU = Math.PI * 2;
  const BG_SCALE = 1.5;
  const DEEP_BLEED = 130;

  // ------------------------------------------------------------------ utils

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(x, y) {
    let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function cellRng(x, y, salt = 0) {
    return mulberry32(hash2(x * 31 + salt, y * 17 - salt));
  }

  const rgba = (r, g, b, a) => 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + a + ')';

  function roundRectPath(x, y, w, h, r) {
    const p = new Path2D();
    const rr = Math.min(r, w / 2, h / 2);
    p.moveTo(x + rr, y);
    p.lineTo(x + w - rr, y);
    p.quadraticCurveTo(x + w, y, x + w, y + rr);
    p.lineTo(x + w, y + h - rr);
    p.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    p.lineTo(x + rr, y + h);
    p.quadraticCurveTo(x, y + h, x, y + h - rr);
    p.lineTo(x, y + rr);
    p.quadraticCurveTo(x, y, x + rr, y);
    p.closePath();
    return p;
  }

  function polyPath(pts) {
    const p = new Path2D();
    pts.forEach((pt, i) => (i ? p.lineTo(pt[0], pt[1]) : p.moveTo(pt[0], pt[1])));
    p.closePath();
    return p;
  }

  function smoothClosedPath(pts) {
    const p = new Path2D();
    const n = pts.length;
    const mx = (a, b) => (a[0] + b[0]) / 2;
    const my = (a, b) => (a[1] + b[1]) / 2;
    p.moveTo(mx(pts[n - 1], pts[0]), my(pts[n - 1], pts[0]));
    for (let i = 0; i < n; i++) {
      const cur = pts[i];
      const nxt = pts[(i + 1) % n];
      p.quadraticCurveTo(cur[0], cur[1], mx(cur, nxt), my(cur, nxt));
    }
    p.closePath();
    return p;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function makeSpriteCanvas() {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    return { canvas: c, ctx };
  }

  function glowSprite(r, g, b) {
    const c = makeCanvas(128, 128);
    const x = c.getContext('2d');
    const grad = x.createRadialGradient(64, 64, 0, 64, 64, 62);
    grad.addColorStop(0, rgba(r, g, b, 0.95));
    grad.addColorStop(0.22, rgba(r, g, b, 0.6));
    grad.addColorStop(0.55, rgba(r, g, b, 0.18));
    grad.addColorStop(1, rgba(r, g, b, 0));
    x.fillStyle = grad;
    x.fillRect(0, 0, 128, 128);
    return c;
  }

  function drawSparkle(ctx, x, y, size, alpha, color = '#effcff') {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.quadraticCurveTo(x + size * 0.12, y - size * 0.12, x + size, y);
    ctx.quadraticCurveTo(x + size * 0.12, y + size * 0.12, x, y + size);
    ctx.quadraticCurveTo(x - size * 0.12, y + size * 0.12, x - size, y);
    ctx.quadraticCurveTo(x - size * 0.12, y - size * 0.12, x, y - size);
    ctx.fill();
    ctx.restore();
  }

  // ------------------------------------------------------------ sprite: dirt

  function createDirtSprite(seed) {
    const rng = mulberry32(seed * 9973 + 41);
    const { canvas, ctx } = makeSpriteCanvas();

    const pts = [];
    const N = 20;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const wob = Math.sin(a * 3 + seed * 1.7) * 1.5 + Math.sin(a * 5 + seed) * 0.8;
      const rad = 29.6 + (rng() * 4 - 2) + wob;
      pts.push([32 + Math.cos(a) * rad * 0.97, 32.4 + Math.sin(a) * rad * 0.92]);
    }
    const shape = smoothClosedPath(pts);

    // soft shadow beneath the clod
    ctx.save();
    ctx.translate(0.8, 2.2);
    ctx.fillStyle = 'rgba(2,5,12,0.55)';
    ctx.fill(shape);
    ctx.restore();

    const base = ctx.createLinearGradient(8, 5, 56, 58);
    base.addColorStop(0, '#8c5b3c');
    base.addColorStop(0.42, '#66412c');
    base.addColorStop(1, '#3a231c');
    ctx.fillStyle = base;
    ctx.fill(shape);

    ctx.save();
    ctx.clip(shape);

    // large tonal lights and shadows
    let rg = ctx.createRadialGradient(46, 48, 3, 46, 48, 44);
    rg.addColorStop(0, 'rgba(16,8,9,0.52)');
    rg.addColorStop(1, 'rgba(16,8,9,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 64, 64);

    rg = ctx.createRadialGradient(18, 11, 2, 18, 11, 31);
    rg.addColorStop(0, 'rgba(255,208,150,0.3)');
    rg.addColorStop(1, 'rgba(255,208,150,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 64, 64);

    // soil clumps
    const clumpCols = ['#3b241c', '#71492f', '#7e5437', '#4a2c21', '#5b3829', '#301c18', '#8a5c3c'];
    for (let i = 0; i < 10; i++) {
      const x = 9 + rng() * 46;
      const y = 9 + rng() * 46;
      const r = 3 + rng() * 5.5;
      const rot = rng() * Math.PI;
      ctx.globalAlpha = 0.5 + rng() * 0.36;
      ctx.fillStyle = clumpCols[(rng() * clumpCols.length) | 0];
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.28, r * 0.88, rot, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = 'rgba(255,206,150,0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.28, r * 0.88, rot, Math.PI * 1.02, Math.PI * 1.62);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // roots / fibres
    for (let i = 0; i < 2; i++) {
      ctx.strokeStyle = 'rgba(36,18,14,0.6)';
      ctx.lineWidth = 1.15;
      ctx.lineCap = 'round';
      const x = 11 + rng() * 42;
      const y = 12 + rng() * 34;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + rng() * 10 - 5, y + 5, x + rng() * 14 - 7, y + 10, x + rng() * 10 - 5, y + 15);
      ctx.stroke();
    }

    // pebbles
    const pebs = 2 + ((rng() * 3) | 0);
    for (let i = 0; i < pebs; i++) {
      const x = 11 + rng() * 42;
      const y = 12 + rng() * 40;
      const rx = 2.2 + rng() * 2.5;
      const ry = rx * (0.65 + rng() * 0.2);
      const rot = rng() * 0.9 - 0.45;
      ctx.fillStyle = 'rgba(6,9,18,0.4)';
      ctx.beginPath();
      ctx.ellipse(x + 0.8, y + 1.4, rx, ry, rot, 0, TAU);
      ctx.fill();
      const pg = ctx.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
      pg.addColorStop(0, '#c0c7d8');
      pg.addColorStop(0.5, '#808a9f');
      pg.addColorStop(1, '#434d65');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,14,26,0.7)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // a few bioluminescent spores make the soil feel alive
    if (seed % 3 === 1) {
      const x = 17 + rng() * 26;
      const y = 18 + rng() * 24;
      const grd = ctx.createRadialGradient(x, y, 0, x, y, 9);
      grd.addColorStop(0, 'rgba(110,240,215,0.75)');
      grd.addColorStop(1, 'rgba(110,240,215,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(x - 10, y - 10, 20, 20);
      ctx.fillStyle = '#d5fff4';
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(120,240,215,0.8)';
      ctx.beginPath();
      ctx.arc(x + 5.5, y + 3, 1, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    // soft inner rim-light on the upper-left, clipped to the clod
    ctx.save();
    ctx.clip(shape);
    ctx.strokeStyle = 'rgba(255,208,156,0.32)';
    ctx.lineWidth = 2.2;
    ctx.translate(1.4, 1.6);
    ctx.stroke(shape);
    ctx.restore();

    ctx.strokeStyle = 'rgba(15,8,9,0.85)';
    ctx.lineWidth = 1.7;
    ctx.stroke(shape);

    return canvas;
  }

  // --------------------------------------------------------- sprite: boulder

  function createBoulderSprite(seed) {
    const rng = mulberry32(seed * 7717 + 13);
    const { canvas, ctx } = makeSpriteCanvas();

    // ground shadow
    ctx.save();
    ctx.translate(32.5, 53.5);
    const sh = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
    sh.addColorStop(0, 'rgba(0,2,8,0.65)');
    sh.addColorStop(0.65, 'rgba(0,2,8,0.3)');
    sh.addColorStop(1, 'rgba(0,2,8,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 8, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    const basePts =
      seed === 0
        ? [
            [31.5, 5.5],
            [43, 7.2],
            [53, 13.6],
            [58.4, 23],
            [59, 35],
            [54.4, 45.2],
            [45.5, 52.8],
            [34, 56.8],
            [21.5, 55],
            [11, 48.8],
            [4.8, 38.6],
            [4.6, 26.5],
            [9.8, 15.2],
            [19.5, 7.8]
          ]
        : [
            [33, 5.4],
            [45.5, 8.6],
            [54.6, 16.8],
            [58.6, 28],
            [57, 40],
            [50.2, 49.6],
            [39.8, 55.8],
            [27, 56.4],
            [15.2, 52.2],
            [7, 43.4],
            [4.2, 31],
            [7.8, 18.8],
            [16.8, 10.2],
            [25.2, 6.6]
          ];
    const pts = basePts.map(([x, y]) => [x + (rng() * 2 - 1) * 1.0, y + (rng() * 2 - 1) * 1.0]);
    const shape = smoothClosedPath(pts);

    const g = ctx.createLinearGradient(10, 5, 52, 59);
    g.addColorStop(0, '#bccde8');
    g.addColorStop(0.28, '#879cc1');
    g.addColorStop(0.6, '#50648a');
    g.addColorStop(1, '#24314f');
    ctx.fillStyle = g;
    ctx.fill(shape);

    ctx.save();
    ctx.clip(shape);

    // upper-left light pool
    let rg = ctx.createRadialGradient(21, 15, 1, 21, 15, 34);
    rg.addColorStop(0, 'rgba(238,249,255,0.68)');
    rg.addColorStop(0.45, 'rgba(198,224,255,0.16)');
    rg.addColorStop(1, 'rgba(198,224,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 64, 64);

    // lower-right depth
    rg = ctx.createRadialGradient(49, 49, 1, 49, 49, 38);
    rg.addColorStop(0, 'rgba(4,8,22,0.78)');
    rg.addColorStop(1, 'rgba(4,8,22,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 64, 64);

    // chiselled planes
    ctx.fillStyle = 'rgba(228,243,255,0.17)';
    ctx.fill(polyPath([[31, 7], [43, 9], [50, 15], [37, 21], [22, 18], [14, 22], [10, 15], [20, 9]]));
    ctx.fillStyle = 'rgba(5,11,27,0.3)';
    ctx.fill(polyPath([[37, 21], [52, 16], [57, 27], [54, 42], [44, 49], [34, 55], [30, 38]]));
    ctx.fillStyle = 'rgba(14,25,48,0.2)';
    ctx.fill(polyPath([[22, 18], [37, 21], [30, 38], [14, 41], [7, 29], [10, 20]]));
    ctx.fillStyle = 'rgba(6,12,28,0.24)';
    ctx.fill(polyPath([[7, 30], [14, 41], [11, 49], [5, 38]]));

    // plane edges
    ctx.strokeStyle = 'rgba(8,15,32,0.4)';
    ctx.lineWidth = 1.15;
    ctx.lineJoin = 'round';
    for (const line of [
      [[22, 18], [37, 21], [52, 16]],
      [[37, 21], [30, 38], [34, 55]],
      [[30, 38], [14, 41], [7, 30]],
      [[37, 21], [43, 31], [30, 38]]
    ]) {
      ctx.beginPath();
      line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }

    // cracks with a chiselled highlight
    const cracks = [
      [[24, 12], [28, 21], [24, 28], [29, 35], [27, 44]],
      [[28, 21], [35, 24]],
      [[47, 34], [43, 40], [45, 46]]
    ];
    ctx.lineCap = 'round';
    for (const crack of cracks) {
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      crack.forEach(([x, y], i) => (i ? ctx.lineTo(x - 0.7, y - 0.7) : ctx.moveTo(x - 0.7, y - 0.7)));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(7,11,26,0.72)';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      crack.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }

    // moss or tiny crystal flecks make each boulder a little different
    if (seed === 0) {
      for (const [x, y, rx, ry, rot] of [
        [15, 43, 8, 4.6, -0.35],
        [21, 48.5, 6.5, 3.2, 0.2],
        [11, 37, 4.4, 2.4, -0.6]
      ]) {
        const mg = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, rx);
        mg.addColorStop(0, 'rgba(110,231,183,0.8)');
        mg.addColorStop(0.55, 'rgba(45,130,112,0.72)');
        mg.addColorStop(1, 'rgba(24,72,72,0.15)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(190,255,230,0.55)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(12 + rng() * 12, 39 + rng() * 10, 0.8 + rng() * 0.6, 0, TAU);
        ctx.fill();
      }
    } else {
      // small crystal veins
      for (const [x, y, s, rot] of [
        [43, 40, 4.2, 0.25],
        [47, 44, 2.8, -0.2],
        [39, 45, 2.2, 0.5]
      ]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        const cg = ctx.createLinearGradient(0, -s, 0, s);
        cg.addColorStop(0, 'rgba(214,251,255,0.95)');
        cg.addColorStop(1, 'rgba(34,190,225,0.8)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.55, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // tiny pitted speckles
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(6,12,26,0.3)' : 'rgba(225,242,255,0.2)';
      ctx.beginPath();
      ctx.arc(9 + rng() * 44, 11 + rng() * 38, 0.5 + rng() * 0.7, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    // glossy rim-light arc
    ctx.strokeStyle = 'rgba(236,249,255,0.62)';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (seed === 0) {
      ctx.moveTo(11.5, 23);
      ctx.quadraticCurveTo(16.5, 11, 29.5, 8);
    } else {
      ctx.moveTo(13.5, 21.5);
      ctx.quadraticCurveTo(21, 10.5, 34, 8.2);
    }
    ctx.stroke();

    ctx.strokeStyle = '#070d1c';
    ctx.lineWidth = 2.2;
    ctx.stroke(shape);

    // crumbs
    for (const [x, y, r] of [
      [9, 56, 2.2],
      [53, 55.5, 1.7],
      [13, 58, 1.2]
    ]) {
      ctx.fillStyle = seed === 0 ? '#5d7195' : '#526589';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.8, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(6,11,24,0.8)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    return canvas;
  }

  // --------------------------------------------------------- sprite: crystal

  const CRYSTAL_PALETTES = [
    {
      light: '#e6fbff',
      bright: '#6fe9fb',
      mid: '#22d3ee',
      deep: '#0891b2',
      dark: '#0e7490',
      darkest: '#155e75',
      rim: '#06374c'
    },
    {
      light: '#e3fff7',
      bright: '#86f5e0',
      mid: '#2dd4bf',
      deep: '#0d9488',
      dark: '#0f766e',
      darkest: '#115e59',
      rim: '#043b39'
    },
    {
      light: '#e6f0ff',
      bright: '#9dcaff',
      mid: '#60a5fa',
      deep: '#3b82f6',
      dark: '#2563eb',
      darkest: '#1e40af',
      rim: '#0a2559'
    }
  ];

  function createCrystalSprite(variant) {
    const pal = CRYSTAL_PALETTES[variant % CRYSTAL_PALETTES.length];
    const { canvas, ctx } = makeSpriteCanvas();

    // ground shadow
    const sh = ctx.createRadialGradient(32, 55, 1, 32, 55, 22);
    sh.addColorStop(0, 'rgba(0,3,10,0.62)');
    sh.addColorStop(1, 'rgba(0,3,10,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(32, 55, 22, 6, 0, 0, TAU);
    ctx.fill();

    // small companion shard
    const shard = [
      [21.5, 31],
      [17.8, 41],
      [19.6, 50.5],
      [25.6, 47.5],
      [27.4, 36.5],
      [24.8, 30.6]
    ];
    const sg = ctx.createLinearGradient(18, 31, 27, 51);
    sg.addColorStop(0, pal.bright);
    sg.addColorStop(0.5, pal.mid);
    sg.addColorStop(1, pal.dark);
    ctx.fillStyle = sg;
    ctx.fill(polyPath(shard));
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 1.5;
    ctx.stroke(polyPath(shard));
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(21.5, 33);
    ctx.lineTo(20, 43);
    ctx.stroke();

    // main gem facets
    const T = [34, 5];
    const UL = [23, 23];
    const UR = [44.5, 19];
    const L = [20.5, 42];
    const R = [49.5, 34.5];
    const B = [34, 57.5];
    const C1 = [33, 26.5];
    const C2 = [34, 38.5];

    const facet = (pts, c0, c1, x0, y0, x1, y1) => {
      const grd = ctx.createLinearGradient(x0, y0, x1, y1);
      grd.addColorStop(0, c0);
      grd.addColorStop(1, c1);
      const path = polyPath(pts);
      ctx.fillStyle = grd;
      ctx.fill(path);
    };

    // base fill to avoid hairline gaps between facets
    ctx.fillStyle = pal.mid;
    ctx.fill(polyPath([T, UR, R, B, L, UL]));

    facet([T, UL, C1], pal.light, pal.bright, 28, 8, 24, 28);
    facet([T, C1, UR], '#ffffff', pal.bright, 34, 6, 42, 22);
    facet([UL, L, C2, C1], pal.bright, pal.mid, 25, 24, 24, 42);
    facet([C1, C2, R, UR], pal.mid, pal.deep, 34, 27, 48, 34);
    facet([L, B, C2], pal.deep, pal.dark, 21, 42, 34, 52);
    facet([C2, B, R], pal.dark, pal.darkest, 34, 40, 48, 38);

    // facet outlines
    ctx.strokeStyle = rgba(4, 52, 72, 0.55);
    ctx.lineWidth = 1.15;
    ctx.lineJoin = 'round';
    for (const seg of [
      [T, C1],
      [UL, C1],
      [UR, C1],
      [C1, C2],
      [L, C2],
      [R, C2],
      [C2, B]
    ]) {
      ctx.beginPath();
      ctx.moveTo(seg[0][0], seg[0][1]);
      ctx.lineTo(seg[1][0], seg[1][1]);
      ctx.stroke();
    }

    // bright inner ridge
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 1.35;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(33.4, 8.5);
    ctx.lineTo(32.6, 24);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.moveTo(25.5, 23.5);
    ctx.lineTo(31, 26);
    ctx.stroke();

    // specular glints
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.save();
    ctx.translate(29.8, 17.5);
    ctx.rotate(-0.5);
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.2, 5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    drawSparkle(ctx, 42.5, 16.5, 4.2, 0.95, '#ffffff');

    // rim
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 1.9;
    ctx.stroke(polyPath([T, UR, R, B, L, UL]));

    return canvas;
  }

  // ----------------------------------------------------------- sprite: relic

  function createRelicSprite() {
    const { canvas, ctx } = makeSpriteCanvas();

    const sh = ctx.createRadialGradient(33, 55, 1, 33, 55, 25);
    sh.addColorStop(0, 'rgba(20,8,0,0.6)');
    sh.addColorStop(1, 'rgba(20,8,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(33, 55, 25, 6.5, 0, 0, TAU);
    ctx.fill();

    // side shards
    for (const [pts, c0, c1] of [
      [
        [[19, 37], [14.5, 45], [17.5, 52], [22.5, 47.5], [23.6, 40.5]],
        '#fde68a',
        '#b45309'
      ],
      [
        [[48, 36], [52, 43], [49.5, 50.5], [45, 45.5], [45.8, 39]],
        '#fef3c7',
        '#d97706'
      ]
    ]) {
      const g = ctx.createLinearGradient(0, 36, 0, 52);
      g.addColorStop(0, c0);
      g.addColorStop(1, c1);
      ctx.fillStyle = g;
      ctx.fill(polyPath(pts));
      ctx.strokeStyle = '#5b2c0a';
      ctx.lineWidth = 1.35;
      ctx.stroke(polyPath(pts));
    }

    const outer = [
      [34, 4.5],
      [45.5, 11.5],
      [51.5, 26],
      [47.5, 43.5],
      [34, 58.5],
      [20.5, 44.5],
      [16.5, 27],
      [22, 11.5]
    ];
    const inner = [
      [34, 14],
      [42.5, 19.5],
      [44.5, 29.5],
      [41, 40.5],
      [34, 48.5],
      [27, 40.5],
      [23.5, 29.5],
      [25.5, 19.5]
    ];

    // outer crown facets
    const outerCols = [
      ['#fffbe6', '#fde68a'],
      ['#fef3c7', '#fbbf24'],
      ['#fde68a', '#f59e0b'],
      ['#fbbf24', '#d97706'],
      ['#f59e0b', '#b45309'],
      ['#d97706', '#92400e'],
      ['#b45309', '#d97706'],
      ['#f59e0b', '#fcd34d']
    ];
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const pts = [outer[i], outer[j], inner[j], inner[i]];
      const grd = ctx.createLinearGradient(outer[i][0], outer[i][1], inner[j][0], inner[j][1]);
      grd.addColorStop(0, outerCols[i][0]);
      grd.addColorStop(1, outerCols[i][1]);
      ctx.fillStyle = grd;
      ctx.fill(polyPath(pts));
    }

    // table
    const tg = ctx.createLinearGradient(24, 14, 44, 48);
    tg.addColorStop(0, '#fffdf0');
    tg.addColorStop(0.45, '#fde68a');
    tg.addColorStop(1, '#f59e0b');
    ctx.fillStyle = tg;
    ctx.fill(polyPath(inner));

    // table facets around the core
    const cx = 34;
    const cy = 31;
    for (let i = 0; i < 8; i++) {
      const a = inner[i];
      const b = inner[(i + 1) % 8];
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.2)' : 'rgba(146,64,14,0.14)';
      ctx.fill(polyPath([[cx, cy], a, b]));
      ctx.strokeStyle = 'rgba(146,64,14,0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(a[0], a[1]);
      ctx.stroke();
    }

    // glowing core diamond
    const core = [
      [34, 20.5],
      [40.2, 30.5],
      [34, 41.5],
      [27.8, 30.5]
    ];
    const cg = ctx.createLinearGradient(29, 20, 39, 42);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.5, '#fff7cc');
    cg.addColorStop(1, '#fde68a');
    ctx.fillStyle = cg;
    ctx.fill(polyPath(core));
    ctx.strokeStyle = 'rgba(180,83,9,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke(polyPath(core));
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(34, 22.5);
    ctx.lineTo(34, 30);
    ctx.lineTo(30, 30.5);
    ctx.stroke();

    // outlines
    ctx.strokeStyle = 'rgba(120,53,15,0.72)';
    ctx.lineWidth = 1.15;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(inner[i][0], inner[i][1]);
      ctx.lineTo(inner[(i + 1) % 8][0], inner[(i + 1) % 8][1]);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(inner[i][0], inner[i][1]);
      ctx.lineTo(outer[i][0], outer[i][1]);
      ctx.stroke();
    }
    ctx.strokeStyle = '#5a2a09';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke(polyPath(outer));

    // star glint + tiny rivets
    drawSparkle(ctx, 39.5, 16.5, 5.2, 0.95, '#ffffff');
    drawSparkle(ctx, 26.5, 36.5, 3, 0.8, '#fff7cc');
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [x, y] of [
      [34, 6.2],
      [48.5, 26.5],
      [34, 55.5],
      [19, 27]
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, 0.9, 0, TAU);
      ctx.fill();
    }

    return canvas;
  }

  // ------------------------------------------------------------- renderer

  class Renderer {
    constructor(canvas, level, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.level = level;
      this.cols = COLS;
      this.rows = ROWS;

      this.viewScale = 1;
      this.lastResize = { w: 0, h: 0 };
      // Camera is only active on touch layouts where the whole 24×14 map would
      // otherwise be too small to read. Desktop always shows the full level.
      this.cameraEnabled = false;
      this.tileCss = 38;
      this.viewW = W;
      this.viewH = H;
      this.cam = { x: 0, y: 0 };
      this.camReady = false;
      this.reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      this.sprites = {
        dirt: [],
        boulders: [],
        crystals: [],
        relic: null,
        glowCyan: glowSprite(86, 224, 255),
        glowAqua: glowSprite(94, 246, 214),
        glowGold: glowSprite(255, 196, 92),
        glowOrange: glowSprite(255, 126, 54),
        glowWhite: glowSprite(255, 244, 214)
      };
      for (let i = 0; i < 6; i++) this.sprites.dirt.push(createDirtSprite(i));
      this.sprites.boulders.push(createBoulderSprite(0), createBoulderSprite(1));
      for (let i = 0; i < 3; i++) this.sprites.crystals.push(createCrystalSprite(i));
      this.sprites.relic = createRelicSprite();

      this.staticLayer = null;
      this.buildStaticLayer(level);
      this.deepLayer = null;
      this.buildDeepLayer(level);

      // Parallax state: depth layers and foreground react to the pointer and,
      // on zoomed phone layouts, to the follow camera.
      this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
      this.par = { x: 0, y: 0 };
      this.bokeh = [];
      const brng = mulberry32(4815);
      const bokehCols = [
        [110, 232, 255],
        [255, 214, 130],
        [168, 148, 255],
        [110, 245, 220],
        [225, 240, 255]
      ];
      for (let i = 0; i < 8; i++) {
        this.bokeh.push({
          x: brng() * 1.08 - 0.04,
          y: brng() * 1.04 - 0.02,
          r: 0.038 + brng() * 0.07,
          color: bokehCols[i % bokehCols.length],
          alpha: 0.06 + brng() * 0.095,
          phase: brng() * TAU,
          dx: (brng() * 2 - 1) * 0.018,
          dy: -0.006 - brng() * 0.012,
          fx: brng() * 0.5 + 0.65,
          fy: 0.8 + brng() * 0.5
        });
      }
      this.buildForegroundShapes();

      this.particles = [];
      this.floaters = [];
      this.motes = [];
      for (let i = 0; i < 44; i++) {
        this.motes.push({
          x: rand(0, W),
          y: rand(0, H),
          r: rand(0.8, 2.4),
          speed: rand(4, 15),
          drift: rand(4, 16),
          phase: rand(0, TAU),
          freq: rand(0.0003, 0.0009),
          color: pick(['cyan', 'gold', 'white', 'teal']),
          alpha: rand(0.16, 0.5),
          layer: i < 30 ? 0 : 1
        });
      }

      this.shake = 0;
      this.flash = null;
      this.time = 0;
      this.walkT = 0;
      this.playerFace = 1;
      this.playerBob = 0;
      this.enemyPhase = {};
      this.enemyFace = {};
      this.exitOpenAt = -1;
      this.exitHintAt = -1e9;
      this.deathAt = -1;
      this.lastEngine = engine || null;
      this.emberAcc = 0;
      this.relicAcc = 0;
      this.portalAcc = 0;
      this.winBurst = 0;
    }

    // ------------------------------------------------------------ resizing

    setPointer(nx, ny) {
      this.pointer.tx = clamp(Number(nx) || 0, -1, 1);
      this.pointer.ty = clamp(Number(ny) || 0, -1, 1);
    }

    resize(cssW, cssH, dpr = 1, opts = {}) {
      cssW = Math.max(100, cssW);
      cssH = Math.max(60, cssH);
      const quality = Math.min(2, Math.max(1, dpr || 1));
      // Backing store follows the stage aspect ratio (which may be portrait on
      // phones). Cap it so huge retina screens still run at 60 fps.
      let bw = Math.round(cssW * quality);
      let bh = Math.round(cssH * quality);
      if (bw > 2304) {
        bh = Math.round((bh * 2304) / bw);
        bw = 2304;
      }
      if (bh > 2304) {
        bw = Math.round((bw * 2304) / bh);
        bh = 2304;
      }
      bw = Math.max(160, bw);
      bh = Math.max(100, bh);
      if (this.canvas.width !== bw || this.canvas.height !== bh) {
        this.canvas.width = bw;
        this.canvas.height = bh;
      }

      this.cameraEnabled = !!opts.camera;
      this.tileCss = opts.tileCss || 38;
      if (this.cameraEnabled) {
        // How much of the level fits on screen: roughly `tileCss` CSS pixels
        // per tile, clamped to the full map.
        let vw = (cssW / this.tileCss) * TS;
        vw = clamp(vw, TS * 6, W);
        let vh = vw * (bh / bw);
        if (vh > H) {
          vh = H;
          vw = Math.min(W, vh * (bw / bh));
        }
        this.viewW = vw;
        this.viewH = vh;
      } else {
        this.viewW = W;
        this.viewH = H;
      }
      this.viewScale = bw / this.viewW;
      this.lastResize = { w: bw, h: bh };
      this.camReady = false;
    }

    _updateCamera(engine, alpha, dt, paused) {
      if (!this.cameraEnabled) {
        this.cam.x = 0;
        this.cam.y = 0;
        this.camReady = true;
        return;
      }
      const p = engine.player;
      const px = lerp(p.prevX, p.x, alpha) * TS + TS / 2;
      const py = lerp(p.prevY, p.y, alpha) * TS + TS / 2;
      const maxX = Math.max(0, W - this.viewW);
      const maxY = Math.max(0, H - this.viewH);
      const tx = clamp(px - this.viewW / 2, 0, maxX);
      const ty = clamp(py - this.viewH / 2, 0, maxY);
      if (!this.camReady) {
        this.cam.x = tx;
        this.cam.y = ty;
        this.camReady = true;
      } else if (!paused) {
        const k = 1 - Math.exp((-Math.min(dt, 60) / 1000) * 9.5);
        this.cam.x += (tx - this.cam.x) * k;
        this.cam.y += (ty - this.cam.y) * k;
      }
    }

    _updateParallax(now, dt, paused) {
      if (paused) return;
      const ptr = this.pointer;
      const k = 1 - Math.exp((-Math.min(dt, 60) / 1000) * 5.2);
      ptr.x += (ptr.tx - ptr.x) * k;
      ptr.y += (ptr.ty - ptr.y) * k;
      const motion = this.reducedMotion ? 0.18 : 1;
      const camFactor = this.reducedMotion ? 0.25 : 1;
      const idleX = (Math.sin(now * 0.00021 + 0.4) * 0.42 + Math.sin(now * 0.000083 + 1.7) * 0.28) * motion;
      const idleY = (Math.cos(now * 0.00017 + 0.5) * 0.34 + Math.sin(now * 0.00007 + 2.1) * 0.22) * motion;

      let camNx = 0;
      let camNy = 0;
      if (this.cameraEnabled) {
        const maxX = Math.max(1, W - this.viewW);
        const maxY = Math.max(1, H - this.viewH);
        camNx = clamp(((this.cam.x + this.viewW / 2) / W - 0.5) * 2, -1, 1);
        camNy = clamp(((this.cam.y + this.viewH / 2) / H - 0.5) * 2, -1, 1);
        // When the camera sees most of the map, rely on the pointer/idle drift instead.
        camNx *= clamp((W - this.viewW) / 420, 0, 1);
        camNy *= clamp((H - this.viewH) / 320, 0, 1);
      }
      this.par.x = clamp((ptr.x * 0.85 + idleX) * motion + camNx * 0.95 * camFactor, -1.7, 1.7);
      this.par.y = clamp((ptr.y * 0.85 + idleY) * motion + camNy * 0.95 * camFactor, -1.7, 1.7);
    }

    // --------------------------------------------------- static background

    buildStaticLayer(level) {
      const map = level.map;
      const c = makeCanvas(Math.round(W * BG_SCALE), Math.round(H * BG_SCALE));
      const ctx = c.getContext('2d');
      ctx.scale(BG_SCALE, BG_SCALE);

      const isWall = (x, y) => {
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return true;
        return map[y][x] === '#';
      };

      // 1. The terrain layer is intentionally transparent between floor slabs:
      //    the animated deep-cavern parallax layer (buildDeepLayer) glows
      //    through the cracks and underneath the stone.

      // 2. flagstone floor (every non-wall cell, dirt hides the slab at runtime)
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (isWall(x, y)) continue;
          this.drawFloorSlab(ctx, x, y);
        }
      }

      // 3. baked ambient light pools on the floor
      this.bakeGlow(ctx, 280, 190, 460, 'rgba(34,211,238,0.11)', 'rgba(34,211,238,0)');
      this.bakeGlow(ctx, 1290, 760, 430, 'rgba(251,146,60,0.10)', 'rgba(251,146,60,0)');
      this.bakeGlow(ctx, 800, 480, 620, 'rgba(59,130,246,0.075)', 'rgba(59,130,246,0)');
      this.bakeGlow(ctx, 470, 720, 420, 'rgba(20,184,166,0.055)', 'rgba(20,184,166,0)');
      this.bakeGlow(ctx, 1290, 210, 360, 'rgba(99,102,241,0.075)', 'rgba(99,102,241,0)');

      // 4. floor shadows cast by neighbouring walls
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (isWall(x, y)) continue;
          this.drawWallCastShadow(ctx, x, y, isWall);
        }
      }

      // 5. rock walls
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (!isWall(x, y)) continue;
          this.drawWallTile(ctx, x, y, isWall);
        }
      }

      // 6. ceiling silhouette with a few stalactites for depth
      this.drawCeiling(ctx);

      // 7. subtle inner border frame
      ctx.strokeStyle = 'rgba(148,197,255,0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1.5, 1.5, W - 3, H - 3);

      this.staticLayer = c;
    }

    // ---------------------------------------------- deep parallax cavern

    buildDeepLayer(level) {
      const B = DEEP_BLEED;
      const ds = 1.25;
      const canvas = makeCanvas(
        Math.round((W + 2 * B) * ds),
        Math.round((H + 2 * B) * ds)
      );
      const ctx = canvas.getContext('2d');
      ctx.scale(ds, ds);
      ctx.translate(B, B);
      const TW = W + 2 * B;
      const TH = H + 2 * B;
      const rng = mulberry32(7741);

      // 1. abyss base gradient
      const base = ctx.createLinearGradient(-B, -B, W * 0.55, H + B);
      base.addColorStop(0, '#123568');
      base.addColorStop(0.3, '#0d2854');
      base.addColorStop(0.62, '#071a3b');
      base.addColorStop(0.86, '#041026');
      base.addColorStop(1, '#020814');
      ctx.fillStyle = base;
      ctx.fillRect(-B, -B, TW, TH);

      // 2. huge colour pools from bioluminescent growth far below
      this.bakeGlow(ctx, W * 0.46, H * 0.36, 780, 'rgba(66,142,255,0.42)', 'rgba(18,58,120,0)');
      this.bakeGlow(ctx, W * 0.13, H * 0.2, 560, 'rgba(34,211,238,0.46)', 'rgba(12,90,130,0)');
      this.bakeGlow(ctx, W * 0.86, H * 0.78, 590, 'rgba(251,146,60,0.46)', 'rgba(124,45,18,0)');
      this.bakeGlow(ctx, W * 0.7, H * 0.16, 500, 'rgba(139,92,246,0.34)', 'rgba(50,25,110,0)');
      this.bakeGlow(ctx, W * 0.26, H * 0.83, 500, 'rgba(20,184,166,0.3)', 'rgba(8,64,74,0)');

      // 3. concentric strata rings, as if the floor floats above a sunken shaft
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        ctx.strokeStyle = 'rgba(92,170,255,' + (0.085 - i * 0.011) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(W * 0.5, H * 0.44, 250 + i * 155, 150 + i * 102, -0.14, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();

      // 4. jagged rock spires (far + mid layers)
      const drawSpire = (cx, tipY, baseY, width, cols, rimColor, rimAlpha, lean) => {
        const span = tipY - baseY;
        const pts = [
          [cx - width * 0.52, baseY],
          [cx - width * 0.44 + lean * 0.25, baseY + span * 0.3],
          [cx - width * 0.3 + lean * 0.55, baseY + span * 0.58],
          [cx - width * 0.17 + lean * 0.82, baseY + span * 0.82],
          [cx + lean, tipY],
          [cx + width * 0.12 + lean * 0.82, baseY + span * 0.78],
          [cx + width * 0.28 + lean * 0.55, baseY + span * 0.53],
          [cx + width * 0.46 + lean * 0.25, baseY + span * 0.28],
          [cx + width * 0.54, baseY]
        ];
        const g = ctx.createLinearGradient(cx, tipY, cx, baseY);
        g.addColorStop(0, cols[0]);
        g.addColorStop(0.55, cols[1]);
        g.addColorStop(1, cols[2]);
        ctx.fillStyle = g;
        ctx.fill(polyPath(pts));
        // cold lit facet on the left side
        ctx.fillStyle = 'rgba(150,205,255,0.075)';
        const facet = [
          pts[1],
          pts[2],
          pts[3],
          pts[4],
          [cx + lean * 0.55, baseY + span * 0.6],
          [cx - width * 0.1 + lean * 0.4, baseY + span * 0.32]
        ];
        ctx.fill(polyPath(facet));
        // rim light
        const rim = new Path2D();
        rim.moveTo(pts[1][0], pts[1][1]);
        rim.lineTo(pts[2][0], pts[2][1]);
        rim.lineTo(pts[3][0], pts[3][1]);
        rim.lineTo(pts[4][0], pts[4][1]);
        ctx.save();
        ctx.globalAlpha = rimAlpha;
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 2.3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke(rim);
        ctx.restore();
      };
      const farCols = ['#1d4b90', '#0f2c5e', '#071a3a'];
      const midCols = ['#0d2854', '#081a36', '#030b1b'];
      const nearCols = ['#091d3f', '#051226', '#01060f'];

      // far hanging spires
      drawSpire(70, 470, -B, 190, farCols, '#8cc8ff', 0.3, 14);
      drawSpire(355, 320, -B, 150, farCols, '#8cc8ff', 0.26, -10);
      drawSpire(700, 250, -B, 130, farCols, '#8cc8ff', 0.22, 8);
      drawSpire(1030, 355, -B, 170, farCols, '#8cc8ff', 0.27, -12);
      drawSpire(1330, 280, -B, 150, farCols, '#8cc8ff', 0.28, 10);
      drawSpire(1520, 430, -B, 170, farCols, '#8cc8ff', 0.24, -8);
      // far rising spires
      drawSpire(200, 640, H + B, 185, farCols, '#7fc4ff', 0.25, -8);
      drawSpire(520, 740, H + B, 170, farCols, '#7fc4ff', 0.2, 10);
      drawSpire(880, 655, H + B, 205, farCols, '#7fc4ff', 0.24, -6);
      drawSpire(1220, 610, H + B, 175, farCols, '#7fc4ff', 0.24, 8);
      drawSpire(1490, 710, H + B, 180, farCols, '#7fc4ff', 0.22, -10);
      // closer, darker rock fingers
      drawSpire(30, 610, H + B, 250, midCols, '#62b5ff', 0.34, 16);
      drawSpire(1505, 590, H + B, 260, midCols, '#ffd18a', 0.24, -16);
      drawSpire(610, 190, -B, 195, nearCols, '#62b5ff', 0.24, 12);
      drawSpire(1125, 215, -B, 215, nearCols, '#a78bfa', 0.26, -12);
      drawSpire(860, 215, -B, 125, midCols, '#7fc4ff', 0.2, 5);

      // helper for soft underwater-like mist bands
      const mistBand = (x, y, rx, ry, r, g, b, a) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1, ry / rx);
        const grd = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        grd.addColorStop(0, rgba(r, g, b, a));
        grd.addColorStop(0.55, rgba(r, g, b, a * 0.45));
        grd.addColorStop(1, rgba(r, g, b, 0));
        ctx.fillStyle = grd;
        ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
        ctx.restore();
      };
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      mistBand(W * 0.24, H * 0.56, 540, 125, 80, 170, 255, 0.13);
      mistBand(W * 0.71, H * 0.43, 570, 135, 130, 110, 255, 0.11);
      mistBand(W * 0.5, H * 0.89, 650, 115, 255, 160, 80, 0.085);
      ctx.restore();

      // 5. glowing mineral veins
      const vein = (pts, rgb, width, alpha) => {
        const p = new Path2D();
        pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = rgba(rgb[0], rgb[1], rgb[2], alpha * 0.3);
        ctx.lineWidth = width * 8;
        ctx.stroke(p);
        ctx.strokeStyle = rgba(rgb[0], rgb[1], rgb[2], alpha * 0.65);
        ctx.lineWidth = width * 3;
        ctx.stroke(p);
        ctx.strokeStyle = rgba(rgb[0], rgb[1], rgb[2], Math.min(1, alpha * 1.8));
        ctx.lineWidth = width;
        ctx.stroke(p);
        ctx.restore();
      };
      vein(
        [[-40, 180], [140, 230], [300, 170], [430, 310], [610, 290], [760, 420], [930, 390], [1050, 500]],
        [80, 225, 255],
        2.6,
        0.34
      );
      vein(
        [[1090, 520], [1210, 590], [1320, 560], [1430, 650], [1560, 610]],
        [255, 190, 90],
        2.4,
        0.34
      );
      vein(
        [[90, 760], [230, 690], [360, 730], [470, 660], [600, 700]],
        [70, 235, 205],
        2.2,
        0.28
      );
      vein(
        [[760, 90], [850, 160], [950, 130], [1040, 230], [1170, 200]],
        [155, 130, 255],
        2.2,
        0.3
      );
      vein([[430, 310], [485, 380], [455, 455], [520, 510]], [80, 225, 255], 1.6, 0.25);
      vein([[1320, 560], [1278, 640], [1330, 705]], [255, 190, 90], 1.5, 0.25);
      vein([[950, 130], [975, 215], [1060, 255]], [155, 130, 255], 1.4, 0.24);

      // 6. giant crystals
      const pals = {
        cyan: {
          light: '#e8fcff', bright: '#8eeeff', mid: '#27bfe2', deep: '#0b7aa6',
          dark: '#074b72', darkest: '#042c4d', glow: [70, 215, 255]
        },
        teal: {
          light: '#e2fff7', bright: '#86f5e0', mid: '#2dd4bf', deep: '#0d9488',
          dark: '#0f766e', darkest: '#083f44', glow: [70, 235, 205]
        },
        violet: {
          light: '#f1eaff', bright: '#c0abff', mid: '#8b6cf0', deep: '#5a40b5',
          dark: '#39287a', darkest: '#1d1548', glow: [165, 140, 255]
        },
        amber: {
          light: '#fff6d6', bright: '#ffe08a', mid: '#fbbf24', deep: '#c2700c',
          dark: '#8a4208', darkest: '#4a2005', glow: [255, 185, 85]
        },
        blue: {
          light: '#e8f2ff', bright: '#a9ceff', mid: '#5b9bf5', deep: '#2a5fc4',
          dark: '#1d3f8a', darkest: '#112350', glow: [100, 160, 255]
        }
      };
      const deepCrystal = (cx, cy, h, rot, pal, alpha = 0.95) => {
        const gl = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 1.25);
        gl.addColorStop(0, rgba(pal.glow[0], pal.glow[1], pal.glow[2], 0.42 * alpha));
        gl.addColorStop(0.45, rgba(pal.glow[0], pal.glow[1], pal.glow[2], 0.15 * alpha));
        gl.addColorStop(1, rgba(pal.glow[0], pal.glow[1], pal.glow[2], 0));
        ctx.fillStyle = gl;
        ctx.fillRect(cx - h * 1.3, cy - h * 1.3, h * 2.6, h * 2.6);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.globalAlpha = alpha;
        const w = h * 0.36;
        const T = [0.02 * h, -0.56 * h];
        const UR = [w * 0.64, -0.14 * h];
        const R = [w * 0.96, 0.12 * h];
        const Bp = [-0.04 * h, 0.5 * h];
        const L = [-w * 0.82, 0.16 * h];
        const UL = [-w * 0.6, -0.14 * h];
        const C1 = [-0.02 * h, -0.02 * h];
        const C2 = [0, 0.22 * h];
        const facet = (pts, c0, c1, x0, y0, x1, y1) => {
          const gr = ctx.createLinearGradient(x0, y0, x1, y1);
          gr.addColorStop(0, c0);
          gr.addColorStop(1, c1);
          ctx.fillStyle = gr;
          ctx.fill(polyPath(pts));
        };
        facet([T, UR, R, Bp, L, UL], pal.mid, pal.dark, 0, -h * 0.5, 0, h * 0.5);
        facet([T, UL, C1], pal.light, pal.bright, -w * 0.3, -h * 0.4, C1[0], C1[1]);
        facet([T, C1, UR], '#ffffff', pal.bright, 0, -h * 0.55, w * 0.5, -h * 0.12);
        facet([UL, L, C2, C1], pal.bright, pal.mid, -w * 0.6, -h * 0.1, -w * 0.1, h * 0.2);
        facet([C1, C2, R, UR], pal.mid, pal.deep, 0, -h * 0.05, w * 0.9, h * 0.1);
        facet([L, Bp, C2], pal.deep, pal.dark, -w * 0.6, h * 0.15, 0, h * 0.5);
        facet([C2, Bp, R], pal.dark, pal.darkest, 0, h * 0.2, w * 0.8, h * 0.2);

        ctx.strokeStyle = 'rgba(4,28,52,0.72)';
        ctx.lineWidth = Math.max(1.1, h * 0.008);
        ctx.lineJoin = 'round';
        ctx.stroke(polyPath([T, UR, R, Bp, L, UL]));
        ctx.strokeStyle = rgba(pal.glow[0], pal.glow[1], pal.glow[2], 0.45);
        ctx.lineWidth = Math.max(1, h * 0.007);
        for (const seg of [[T, C1], [UL, C1], [UR, C1], [C1, C2], [L, C2], [R, C2], [C2, Bp]]) {
          ctx.beginPath();
          ctx.moveTo(seg[0][0], seg[0][1]);
          ctx.lineTo(seg[1][0], seg[1][1]);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = Math.max(1.2, h * 0.01);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(T[0] * 0.9, T[1] * 0.9);
        ctx.lineTo(C1[0], C1[1]);
        ctx.lineTo(C2[0], C2[1]);
        ctx.stroke();
        drawSparkle(ctx, T[0] + w * 0.36, T[1] * 0.48, Math.max(5, h * 0.06), 0.85, '#ffffff');
        ctx.restore();
      };
      const deepCluster = (cx, cy, h, rot, pal, alpha = 0.92) => {
        deepCrystal(cx - h * 0.34, cy + h * 0.1, h * 0.5, rot - 0.42, pal, alpha * 0.82);
        deepCrystal(cx + h * 0.36, cy + h * 0.12, h * 0.62, rot + 0.36, pal, alpha * 0.86);
        deepCrystal(cx, cy - h * 0.04, h, rot, pal, alpha);
      };

      deepCluster(W * 0.13, H * 0.31, 250, -0.12, pals.cyan, 0.96);
      deepCluster(W * 0.43, H * 0.74, 215, 0.14, pals.teal, 0.93);
      deepCluster(W * 0.68, H * 0.27, 240, 0.08, pals.violet, 0.93);
      deepCluster(W * 0.88, H * 0.67, 235, -0.16, pals.amber, 0.94);
      deepCrystal(W * 0.26, H * 0.16, 105, 0.3, pals.blue, 0.78);
      deepCrystal(W * 0.56, H * 0.52, 125, -0.26, pals.cyan, 0.75);
      deepCrystal(W * 0.77, H * 0.86, 120, 0.22, pals.blue, 0.75);
      deepCrystal(W * 0.07, H * 0.72, 115, -0.3, pals.violet, 0.72);
      deepCrystal(W * 0.35, H * 0.42, 92, 0.18, pals.amber, 0.7);

      // 7. mineral glints far away (stars inside the shaft)
      const starCols = [
        [160, 232, 255],
        [255, 226, 166],
        [192, 182, 255],
        [190, 255, 236]
      ];
      for (let i = 0; i < 150; i++) {
        const sx = -B + rng() * TW;
        const sy = -B + rng() * TH;
        const sr = 0.5 + rng() * 1.8;
        const col = starCols[(rng() * starCols.length) | 0];
        ctx.fillStyle = rgba(col[0], col[1], col[2], 0.22 + rng() * 0.55);
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, TAU);
        ctx.fill();
        if (rng() < 0.14) {
          drawSparkle(ctx, sx, sy, 4 + rng() * 6, 0.45 + rng() * 0.4, '#ffffff');
        }
      }

      // 8. final low mist veil over the crystals
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      mistBand(W * 0.16, H * 0.86, 480, 100, 70, 190, 255, 0.075);
      mistBand(W * 0.84, H * 0.2, 460, 95, 255, 170, 90, 0.07);
      ctx.restore();

      this.deepLayer = canvas;
    }

    bakeGlow(ctx, x, y, r, inner, outer) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    drawFloorSlab(ctx, x, y) {
      const rng = cellRng(x, y, 5);
      const px = x * TS;
      const py = y * TS;
      const pal = [
        'rgba(12,23,45,0.93)',
        'rgba(13,25,49,0.93)',
        'rgba(11,21,41,0.94)',
        'rgba(14,27,52,0.925)',
        'rgba(12,24,47,0.935)'
      ];
      const shade = pal[(rng() * pal.length) | 0];
      const inset = 1.8 + rng() * 1.2;
      const w = TS - inset * 2;
      const h = TS - inset * 2;
      const offX = (rng() * 2 - 1) * 1.2;
      const offY = (rng() * 2 - 1) * 1.2;
      const path = roundRectPath(px + inset + offX, py + inset + offY, w, h, 10 + rng() * 4);

      ctx.fillStyle = shade;
      ctx.fill(path);

      ctx.save();
      ctx.clip(path);
      // top-left sheen
      const g = ctx.createLinearGradient(px, py, px + TS * 0.85, py + TS * 0.85);
      g.addColorStop(0, 'rgba(118,166,240,0.085)');
      g.addColorStop(0.5, 'rgba(118,166,240,0.02)');
      g.addColorStop(1, 'rgba(3,7,16,0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(px, py, TS, TS);

      // faint chisel mark
      if (rng() < 0.36) {
        ctx.strokeStyle = 'rgba(3,7,16,0.5)';
        ctx.lineWidth = 1.2;
        ctx.lineCap = 'round';
        let cx = px + 14 + rng() * 28;
        let cy = py + 12 + rng() * 14;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let i = 0; i < 3; i++) {
          cx += (rng() * 2 - 1) * 12;
          cy += 6 + rng() * 8;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(160,200,255,0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 12, py + 15 + rng() * 20);
        ctx.lineTo(px + 34 + rng() * 12, py + 15);
        ctx.stroke();
      }

      // tiny mineral flecks
      const flecks = (rng() * 3) | 0;
      for (let i = 0; i < flecks; i++) {
        ctx.fillStyle = rng() < 0.25 ? 'rgba(94,234,212,0.22)' : 'rgba(148,180,240,0.13)';
        ctx.beginPath();
        ctx.arc(px + 8 + rng() * 48, py + 8 + rng() * 48, 0.6 + rng() * 1.1, 0, TAU);
        ctx.fill();
      }

      // rare carved ring rune for a crafted ruin feel
      if (rng() < 0.075) {
        ctx.strokeStyle = 'rgba(125,211,252,0.085)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px + 32, py + 32, 14, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(px + 32, py + 32, 3.5, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px + 32, py + 18);
        ctx.lineTo(px + 32, py + 10);
        ctx.moveTo(px + 32, py + 46);
        ctx.lineTo(px + 32, py + 54);
        ctx.stroke();
      }
      ctx.restore();

      // crisp top edge highlight
      ctx.strokeStyle = 'rgba(154,196,255,0.075)';
      ctx.lineWidth = 1;
      ctx.stroke(path);
    }

    drawWallCastShadow(ctx, x, y, isWall) {
      const px = x * TS;
      const py = y * TS;
      if (isWall(x, y - 1)) {
        const g = ctx.createLinearGradient(0, py, 0, py + 26);
        g.addColorStop(0, 'rgba(1,4,11,0.58)');
        g.addColorStop(1, 'rgba(1,4,11,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px, py, TS, 26);
      }
      if (isWall(x, y + 1)) {
        const g = ctx.createLinearGradient(0, py + TS, 0, py + TS - 18);
        g.addColorStop(0, 'rgba(1,4,11,0.4)');
        g.addColorStop(1, 'rgba(1,4,11,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px, py + TS - 18, TS, 18);
      }
      if (isWall(x - 1, y)) {
        const g = ctx.createLinearGradient(px, 0, px + 20, 0);
        g.addColorStop(0, 'rgba(1,4,11,0.45)');
        g.addColorStop(1, 'rgba(1,4,11,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px, py, 20, TS);
      }
      if (isWall(x + 1, y)) {
        const g = ctx.createLinearGradient(px + TS, 0, px + TS - 16, 0);
        g.addColorStop(0, 'rgba(1,4,11,0.35)');
        g.addColorStop(1, 'rgba(1,4,11,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px + TS - 16, py, 16, TS);
      }
    }

    drawWallTile(ctx, x, y, isWall) {
      const rng = cellRng(x, y, 17);
      const px = x * TS;
      const py = y * TS;
      const aboveWall = isWall(x, y - 1);
      const belowWall = isWall(x, y + 1);
      const leftWall = isWall(x - 1, y);
      const rightWall = isWall(x + 1, y);

      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, TS, TS);
      ctx.clip();

      // deep mortar base
      ctx.fillStyle = '#0d162b';
      ctx.fillRect(px, py, TS, TS);

      // overlapping rock chunks (drawn inside the clipped tile, extending past the edges)
      const chunks = 5;
      for (let i = 0; i < chunks; i++) {
        const cx = px + rng() * 76 - 6;
        const cy = py + rng() * 76 - 6;
        const rx = 17 + rng() * 15;
        const ry = 14 + rng() * 13;
        const n = 8;
        const pts = [];
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + rng() * 0.28;
          const rr = 0.78 + rng() * 0.32;
          pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]);
        }
        const chunk = smoothClosedPath(pts);

        const lightPick = rng();
        const top = lightPick > 0.72 ? '#42567e' : lightPick > 0.32 ? '#304469' : '#283b5b';
        const bottom = lightPick > 0.72 ? '#21314f' : '#16233d';
        const g = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
        g.addColorStop(0, top);
        g.addColorStop(0.55, bottom);
        g.addColorStop(1, '#0c1427');
        ctx.fillStyle = g;
        ctx.fill(chunk);

        ctx.strokeStyle = 'rgba(5,10,21,0.72)';
        ctx.lineWidth = 1.7;
        ctx.stroke(chunk);

        // top-left rim on some chunks
        if (rng() < 0.7) {
          ctx.save();
          ctx.clip(chunk);
          ctx.strokeStyle = 'rgba(160,195,250,0.16)';
          ctx.lineWidth = 2;
          ctx.translate(1.2, 1.4);
          ctx.stroke(chunk);
          ctx.restore();
        }

        // small facet plane inside chunk
        if (rng() < 0.55) {
          const a = rng() * TAU;
          const r1 = rx * (0.35 + rng() * 0.25);
          ctx.fillStyle = rng() < 0.5 ? 'rgba(148,186,250,0.075)' : 'rgba(4,9,20,0.2)';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * rx * 0.9, cy + Math.sin(a) * ry * 0.9);
          ctx.lineTo(cx + Math.cos(a + 1.2) * rx * 0.9, cy + Math.sin(a + 1.2) * ry * 0.9);
          ctx.lineTo(cx + Math.cos(a + 2.1) * r1, cy + Math.sin(a + 2.1) * r1);
          ctx.closePath();
          ctx.fill();
        }
      }

      // hairline cracks
      for (let i = 0; i < 2; i++) {
        ctx.strokeStyle = 'rgba(4,8,18,0.55)';
        ctx.lineWidth = 1.1;
        ctx.lineCap = 'round';
        let cx = px + rng() * TS;
        let cy = py + rng() * TS;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let k = 0; k < 3; k++) {
          cx += (rng() * 2 - 1) * 9;
          cy += 4 + rng() * 7;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }

      // depth gradient: top lighter, bottom darker
      const depth = ctx.createLinearGradient(0, py, 0, py + TS);
      depth.addColorStop(0, 'rgba(130,172,240,0.075)');
      depth.addColorStop(0.5, 'rgba(0,0,0,0)');
      depth.addColorStop(1, 'rgba(0,2,8,0.3)');
      ctx.fillStyle = depth;
      ctx.fillRect(px, py, TS, TS);

      // exposed top lip: bright icy light + moss
      if (!aboveWall) {
        const lip = ctx.createLinearGradient(0, py, 0, py + 16);
        lip.addColorStop(0, 'rgba(188,223,255,0.55)');
        lip.addColorStop(0.3, 'rgba(112,162,235,0.22)');
        lip.addColorStop(1, 'rgba(112,162,235,0)');
        ctx.fillStyle = lip;
        ctx.fillRect(px, py, TS, 16);
        ctx.fillStyle = 'rgba(214,238,255,0.72)';
        ctx.fillRect(px + 2, py + 1.5, TS - 4, 2);

        // moss drape
        if (rng() < 0.68) {
          const mx = px + 10 + rng() * 38;
          const mw = 14 + rng() * 24;
          const mg = ctx.createLinearGradient(0, py, 0, py + 20);
          mg.addColorStop(0, 'rgba(64,170,150,0.62)');
          mg.addColorStop(0.5, 'rgba(35,112,110,0.46)');
          mg.addColorStop(1, 'rgba(25,80,95,0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.moveTo(mx - mw / 2, py + 1);
          ctx.lineTo(mx + mw / 2, py + 1);
          ctx.quadraticCurveTo(mx + mw * 0.34, py + 14, mx + mw * 0.14, py + 16 + rng() * 6);
          ctx.quadraticCurveTo(mx, py + 10, mx - mw * 0.18, py + 19 + rng() * 6);
          ctx.quadraticCurveTo(mx - mw * 0.36, py + 10, mx - mw / 2, py + 1);
          ctx.fill();
          // glowing dewdrops
          ctx.fillStyle = 'rgba(160,255,236,0.65)';
          ctx.beginPath();
          ctx.arc(mx - mw * 0.16, py + 8 + rng() * 4, 1.1, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(120,240,220,0.45)';
          ctx.beginPath();
          ctx.arc(mx + mw * 0.22, py + 6 + rng() * 4, 0.8, 0, TAU);
          ctx.fill();
        }
      }

      // exposed side lips
      if (!leftWall) {
        const g = ctx.createLinearGradient(px, 0, px + 12, 0);
        g.addColorStop(0, 'rgba(155,196,250,0.2)');
        g.addColorStop(1, 'rgba(155,196,250,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px, py, 12, TS);
      }
      if (!rightWall) {
        const g = ctx.createLinearGradient(px + TS, 0, px + TS - 14, 0);
        g.addColorStop(0, 'rgba(2,6,15,0.55)');
        g.addColorStop(1, 'rgba(2,6,15,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px + TS - 14, py, 14, TS);
      }
      if (!belowWall) {
        const g = ctx.createLinearGradient(0, py + TS, 0, py + TS - 14);
        g.addColorStop(0, 'rgba(1,4,11,0.7)');
        g.addColorStop(1, 'rgba(1,4,11,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px, py + TS - 14, TS, 14);
      }

      // rare embedded crystal specks
      if (rng() < 0.16) {
        const cx = px + 16 + rng() * 32;
        const cy = py + 22 + rng() * 24;
        const gold = rng() < 0.3;
        const c0 = gold ? 'rgba(255,224,150,0.9)' : 'rgba(150,243,255,0.9)';
        const c1 = gold ? 'rgba(245,158,11,0.85)' : 'rgba(34,211,238,0.85)';
        const sg = ctx.createLinearGradient(cx, cy - 5, cx, cy + 5);
        sg.addColorStop(0, c0);
        sg.addColorStop(1, c1);
        ctx.fillStyle = sg;
        for (const [dx, dy, s] of [
          [0, 0, 4.2],
          [4.2, 2, 2.4],
          [-3.4, 2.6, 2]
        ]) {
          ctx.beginPath();
          ctx.moveTo(cx + dx, cy + dy - s);
          ctx.lineTo(cx + dx + s * 0.55, cy + dy);
          ctx.lineTo(cx + dx, cy + dy + s);
          ctx.lineTo(cx + dx - s * 0.55, cy + dy);
          ctx.closePath();
          ctx.fill();
        }
      }

      ctx.restore();
    }

    drawCeiling(ctx) {
      const rng = mulberry32(9182);
      // soft dark ceiling shadow
      const g = ctx.createLinearGradient(0, 0, 0, 110);
      g.addColorStop(0, 'rgba(2,5,12,0.85)');
      g.addColorStop(1, 'rgba(2,5,12,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, 110);

      // stalactites hanging from the top border
      const xs = [86, 214, 372, 587, 742, 918, 1108, 1263, 1398, 1482];
      for (const sx of xs) {
        const w = 16 + rng() * 22;
        const len = 22 + rng() * 38;
        const tipX = sx + (rng() * 2 - 1) * 10;
        const sg = ctx.createLinearGradient(0, 0, 0, len);
        sg.addColorStop(0, '#0a1224');
        sg.addColorStop(1, '#070d1b');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(sx - w, 0);
        ctx.quadraticCurveTo(sx - w * 0.45, len * 0.55, tipX, len);
        ctx.quadraticCurveTo(sx + w * 0.45, len * 0.5, sx + w, 0);
        ctx.closePath();
        ctx.fill();
        // cold rim light on one side
        ctx.strokeStyle = 'rgba(132,178,240,0.16)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(sx - w * 0.86, 4);
        ctx.quadraticCurveTo(sx - w * 0.38, len * 0.55, tipX, len - 1);
        ctx.stroke();
      }
    }

    // ------------------------------------------------------------- particles

    addParticle(p) {
      if (this.particles.length > 720) this.particles.splice(0, 40);
      this.particles.push(
        Object.assign(
          {
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            life: 1,
            max: 1,
            size: 3,
            color: '#ffffff',
            gravity: 0,
            drag: 0,
            rot: 0,
            vr: 0,
            shape: 'circle',
            additive: false,
            fadeIn: 0
          },
          p
        )
      );
    }

    addFloater(text, x, y, color = '#e6fbff', size = 22, life = 1.05) {
      this.floaters.push({ text, x, y, color, size, life, max: life, vy: 36 });
    }

    burst(x, y, opts = {}) {
      const count = opts.count || 12;
      const colors = opts.colors || ['#67e8f9', '#e0fbff', '#38bdf8'];
      for (let i = 0; i < count; i++) {
        const a = rand(0, TAU);
        const sp = rand(opts.speedMin || 40, opts.speedMax || 190);
        const life = rand(0.35, 0.85) * (opts.lifeMul || 1);
        this.addParticle({
          x: x + rand(-4, 4),
          y: y + rand(-4, 4),
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - (opts.up || 30),
          gravity: opts.gravity !== undefined ? opts.gravity : 240,
          drag: 1.6,
          life,
          max: life,
          size: rand(opts.sizeMin || 2, opts.sizeMax || 5.5),
          color: pick(colors),
          shape: opts.shape || pick(['spark', 'shard', 'circle']),
          additive: opts.additive !== false,
          rot: rand(0, TAU),
          vr: rand(-9, 9)
        });
      }
    }

    dust(x, y, count = 5, colors = ['#8c5b3c', '#66412c', '#c89a73'], spread = 20) {
      for (let i = 0; i < count; i++) {
        const a = rand(0, TAU);
        const sp = rand(8, 42);
        const life = rand(0.4, 0.85);
        this.addParticle({
          x: x + rand(-spread * 0.35, spread * 0.35),
          y: y + rand(-spread * 0.25, spread * 0.25),
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp * 0.55 - rand(6, 22),
          gravity: -8,
          drag: 2.4,
          life,
          max: life,
          size: rand(3, 8),
          color: pick(colors),
          shape: 'smoke',
          additive: false
        });
      }
    }

    ring(x, y, r0, r1, color, life = 0.5, width = 4) {
      this.addParticle({
        x,
        y,
        life,
        max: life,
        size: width,
        color,
        shape: 'ring',
        r0,
        r1,
        additive: true
      });
    }

    confetti(x, y, count = 60) {
      const colors = ['#67e8f9', '#fde68a', '#fbbf24', '#a78bfa', '#f472b6', '#ffffff', '#34d399'];
      for (let i = 0; i < count; i++) {
        const a = rand(-Math.PI * 0.9, -Math.PI * 0.1);
        const sp = rand(180, 520);
        const life = rand(1.2, 2.4);
        this.addParticle({
          x: x + rand(-60, 60),
          y: y + rand(-24, 24),
          vx: Math.cos(a) * sp * rand(0.6, 1.1),
          vy: Math.sin(a) * sp,
          gravity: 520,
          drag: 0.6,
          life,
          max: life,
          size: rand(4, 8),
          color: pick(colors),
          shape: 'confetti',
          additive: false,
          rot: rand(0, TAU),
          vr: rand(-12, 12)
        });
      }
    }

    // --------------------------------------------------------- event visuals

    handleEvents(events, engine) {
      const now = performance.now();
      for (const evt of events) {
        const cx = evt.x !== undefined ? evt.x * TS + TS / 2 : 0;
        const cy = evt.y !== undefined ? evt.y * TS + TS / 2 : 0;
        switch (evt.type) {
          case 'dig':
            this.dust(cx, cy, 6, ['#8c5b3c', '#66412c', '#c89a73', '#4f7c6e'], 18);
            break;
          case 'push':
            this.dust(cx, cy + 6, 5, ['#6c7fa3', '#45577a', '#a9b9d8'], 14);
            this.shake = Math.max(this.shake, 1.2);
            break;
          case 'collect': {
            const relic = evt.kind === OBJ.RELIC;
            const colors = relic
              ? ['#fff7cc', '#fde68a', '#fbbf24', '#f59e0b', '#ffffff']
              : ['#e0fbff', '#67e8f9', '#22d3ee', '#a5f3fc', '#ffffff'];
            this.ring(cx, cy, 12, relic ? 86 : 58, relic ? '#fde68a' : '#7defff', relic ? 0.65 : 0.48, relic ? 6 : 4);
            this.burst(cx, cy, {
              count: relic ? 30 : 18,
              colors,
              speedMin: 60,
              speedMax: relic ? 320 : 230,
              gravity: 180,
              sizeMin: 2,
              sizeMax: relic ? 6.5 : 5
            });
            if (relic) {
              this.burst(cx, cy, {
                count: 10,
                colors: ['#fef3c7', '#fbbf24'],
                speedMin: 120,
                speedMax: 380,
                gravity: 330,
                shape: 'confetti'
              });
            }
            this.addFloater('+' + evt.points, cx, cy - 38, relic ? '#ffe08a' : '#b6f7ff', relic ? 28 : 22);
            this.flash = { color: relic ? '255,205,110' : '120,235,255', alpha: relic ? 0.1 : 0.045, decay: 3.5 };
            this.shake = Math.max(this.shake, relic ? 3 : 1.4);
            break;
          }
          case 'land': {
            this.dust(cx, cy + 20, evt.heavy ? 7 : 4, ['#7588ac', '#3a4a6b', '#a8b9d8'], 22);
            this.ring(cx, cy + 18, 8, evt.heavy ? 38 : 26, 'rgba(190,215,255,0.55)', 0.32, 2.5);
            this.shake = Math.max(this.shake, evt.heavy ? 3.2 : 1.2);
            break;
          }
          case 'roll':
            this.dust(cx, cy + 18, 2, ['#6d80a4', '#3c4c6e'], 10);
            break;
          case 'crushEnemy':
            this.ring(cx, cy, 10, 98, '#ffb347', 0.6, 6);
            this.burst(cx, cy, {
              count: 34,
              colors: ['#fff3c4', '#ffb02e', '#ff6a2b', '#ef4444', '#3b1320'],
              speedMin: 80,
              speedMax: 360,
              gravity: 220,
              sizeMin: 2.2,
              sizeMax: 7.5
            });
            this.addFloater('+' + evt.points, cx, cy - 30, '#ffd27a', 24);
            this.shake = Math.max(this.shake, 7);
            this.flash = { color: '255,160,80', alpha: 0.12, decay: 4 };
            break;
          case 'exitOpen':
            this.exitOpenAt = now;
            this.ring(cx, cy, 16, 150, '#ffe08a', 0.9, 7);
            this.ring(cx, cy, 8, 100, '#7defff', 0.7, 4);
            this.burst(cx, cy, {
              count: 36,
              colors: ['#fff7cc', '#fde68a', '#67e8f9', '#ffffff', '#fbbf24'],
              speedMin: 80,
              speedMax: 340,
              gravity: 30,
              sizeMin: 2,
              sizeMax: 6,
              lifeMul: 1.15
            });
            this.shake = Math.max(this.shake, 4);
            this.flash = { color: '255,226,160', alpha: 0.16, decay: 2.6 };
            break;
          case 'exitLocked': {
            if (now - this.exitHintAt > 900) {
              this.exitHintAt = now;
              const ex = engine.exit.x * TS + TS / 2;
              const ey = engine.exit.y * TS + TS / 2;
              const left = evt.remaining;
              const word =
                left === 1 ? 'кристалл' : left >= 2 && left <= 4 ? 'кристалла' : 'кристаллов';
              this.addFloater('Нужно ещё ' + left + ' ' + word, ex, ey - 66, '#ffd995', 18, 1.25);
              this.ring(ex, ey, 24, 40, 'rgba(255,196,120,0.5)', 0.35, 2.5);
            }
            break;
          }
          case 'death': {
            this.deathAt = now;
            this.shake = Math.max(this.shake, 13);
            this.flash = { color: '255,72,72', alpha: 0.3, decay: 2.4 };
            if (evt.cause === 'boulder') {
              this.dust(cx, cy + 10, 12, ['#7c90b5', '#3c4c6e', '#b3c3df'], 26);
              this.ring(cx, cy, 12, 74, 'rgba(255,210,210,0.6)', 0.45, 4);
            } else {
              this.burst(cx, cy, {
                count: 26,
                colors: ['#ffcf70', '#ff7a2b', '#ff4d4d', '#ffffff'],
                speedMin: 70,
                speedMax: 290,
                gravity: 220,
                sizeMin: 2,
                sizeMax: 6
              });
              this.ring(cx, cy, 10, 82, '#ffb347', 0.5, 5);
            }
            break;
          }
          case 'win': {
            const ex = engine.exit.x * TS + TS / 2;
            const ey = engine.exit.y * TS + TS / 2;
            this.ring(ex, ey, 20, 220, '#ffe08a', 1.1, 9);
            this.ring(ex, ey, 12, 160, '#7defff', 0.9, 5);
            this.confetti(ex, ey - 30, 90);
            this.confetti(W * 0.28, 20, 40);
            this.confetti(W * 0.72, 20, 40);
            this.flash = { color: '255,245,220', alpha: 0.28, decay: 2.2 };
            this.shake = Math.max(this.shake, 3);
            this.winBurst = now;
            break;
          }
          default:
            break;
        }
      }
    }

    resetFx() {
      this.particles.length = 0;
      this.floaters.length = 0;
      this.shake = 0;
      this.flash = null;
      this.exitOpenAt = -1;
      this.exitHintAt = -1e9;
      this.deathAt = -1;
      this.winBurst = 0;
      this.walkT = 0;
      this.camReady = false;
    }

    prepareAttempt() {
      this.particles.length = 0;
      this.floaters.length = 0;
      this.shake = 0;
      this.flash = null;
      this.exitOpenAt = -1;
      this.deathAt = -1;
      this.winBurst = 0;
      this.walkT = 0;
      this.camReady = false;
    }

    // ------------------------------------------------------------ main render

    render(engine, alpha, now, dt, opts = {}) {
      const ctx = this.ctx;
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      this.time = now;
      this.lastEngine = engine;
      const dtSec = Math.min(0.05, dt / 1000);
      const paused = !!opts.paused;

      // ---- camera (follows the miner on zoomed touch layouts) and parallax
      this._updateCamera(engine, alpha, paused ? 0 : dt, paused);
      this._updateParallax(now, paused ? 0 : dt, paused);
      const viewW = this.viewW;
      const viewH = this.viewH;
      const camX = this.cameraEnabled ? this.cam.x : 0;
      const camY = this.cameraEnabled ? this.cam.y : 0;
      const sx = cw / viewW;
      const sy = ch / viewH;
      const setWorldTransform = (ox, oy) => {
        ctx.setTransform(sx, 0, 0, sy, (-camX + ox) * sx, (-camY + oy) * sy);
      };
      const setStageTransform = () => {
        ctx.setTransform(cw / W, 0, 0, ch / H, 0, 0);
      };

      // ---- effects state updates
      if (!paused) {
        this.shake *= Math.exp(-dtSec * 9.5);
        if (this.shake < 0.05) this.shake = 0;
        if (this.flash) {
          this.flash.alpha -= this.flash.alpha * this.flash.decay * dtSec + 0.01 * dtSec;
          if (this.flash.alpha <= 0.004) this.flash = null;
        }
        this.updateParticles(dtSec);
        this.updateAmbient(engine, dtSec, paused);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      let shx = 0;
      let shy = 0;
      if (this.shake > 0.05 && !this.reducedMotion) {
        shx = (Math.random() * 2 - 1) * this.shake;
        shy = (Math.random() * 2 - 1) * this.shake;
      }

      setWorldTransform(shx, shy);

      // 0. deep parallax cavern glowing beneath the translucent stone floor
      this.drawDeepParallax(ctx, now);

      // 1. static terrain layer
      ctx.drawImage(this.staticLayer, 0, 0, W, H);

      // 2. dirt tiles
      this.drawDirt(ctx, engine);

      // 3. portal (under actors)
      this.drawExitPortal(ctx, engine, now);

      // 4. objects: gems and boulders, bottom-to-top for pleasant overlap
      this.drawObjects(ctx, engine, alpha, now);

      // 5. fireflies
      this.drawEnemies(ctx, engine, alpha, now);

      // 6. player
      this.drawPlayer(ctx, engine, alpha, now, dt, paused);

      // 7. player lantern light over the scene
      this.drawPlayerLight(ctx, engine, alpha, now);

      // 8. darkening vignette + atmospheric tints (always fills the visible stage)
      setStageTransform();
      this.drawVignette(ctx, now);

      // 9. ambient motes on the screen-space layer, then world-space effects
      this.drawMotes(ctx, now);
      setWorldTransform(0, 0);
      this.drawParticles(ctx);
      this.drawFloaters(ctx, dtSec, paused);

      // 10. portal open beam is additive and should sit above the vignette
      this.drawExitBeam(ctx, engine, now);

      // 10a. near-camera parallax frame: rock rim, mist and bokeh specks
      this.drawForeground(ctx, cw, ch, now);

      // 10b. on zoomed touch cameras an off-screen portal gets a compass pill
      this.drawExitPointer(ctx, engine, now);

      // 11. flashes
      if (this.flash) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = 'rgba(' + this.flash.color + ',' + this.flash.alpha.toFixed(3) + ')';
        ctx.fillRect(0, 0, cw, ch);
      }

      // 12. pause veil is handled by DOM overlay; keep canvas crisp.
    }

    updateParticles(dt) {
      const ps = this.particles;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life -= dt;
        if (p.life <= 0) {
          ps.splice(i, 1);
          continue;
        }
        if (p.shape === 'ring') continue;
        p.vy += (p.gravity || 0) * dt;
        if (p.drag) {
          const d = Math.exp(-p.drag * dt);
          p.vx *= d;
          p.vy *= d;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += (p.vr || 0) * dt;
      }
      const fs = this.floaters;
      for (let i = fs.length - 1; i >= 0; i--) {
        const f = fs[i];
        f.life -= dt;
        f.y -= f.vy * dt;
        f.vy *= Math.exp(-1.5 * dt);
        if (f.life <= 0) fs.splice(i, 1);
      }
    }

    updateAmbient(engine, dt, paused) {
      if (paused) return;
      // drift motes
      for (const m of this.motes) {
        m.y -= m.speed * dt;
        m.x += Math.sin(this.time * m.freq + m.phase) * m.drift * dt;
        if (m.y < -12) {
          m.y = H + 12;
          m.x = rand(0, W);
        }
        if (m.x < -12) m.x = W + 12;
        if (m.x > W + 12) m.x = -12;
      }

      // enemy embers
      this.emberAcc += dt;
      while (this.emberAcc > 0.075) {
        this.emberAcc -= 0.075;
        for (const e of engine.enemies) {
          const x = lerp(e.prevX, e.x, 1) * TS + TS / 2 + rand(-12, 12);
          const y = lerp(e.prevY, e.y, 1) * TS + TS / 2 + rand(-10, 10);
          this.addParticle({
            x,
            y,
            vx: rand(-12, 12),
            vy: rand(-46, -18),
            gravity: -12,
            drag: 0.5,
            life: rand(0.4, 0.8),
            max: 0.8,
            size: rand(1.2, 2.6),
            color: pick(['#ffcf70', '#ff9c3b', '#ffe9b0']),
            shape: 'circle',
            additive: true
          });
        }
        // relic sparkles
        for (const o of engine.objects) {
          if (o.type !== OBJ.RELIC) continue;
          if (Math.random() < 0.45) {
            const x = lerp(o.prevX, o.x, 1) * TS + TS / 2 + rand(-11, 11);
            const y = lerp(o.prevY, o.y, 1) * TS + TS / 2 + rand(-14, 14);
            this.addParticle({
              x,
              y,
              vx: rand(-8, 8),
              vy: rand(-28, -10),
              gravity: -8,
              drag: 0.4,
              life: rand(0.5, 0.9),
              max: 0.9,
              size: rand(1.3, 2.8),
              color: pick(['#fff3c4', '#fde68a', '#fbbf24']),
              shape: 'spark',
              additive: true
            });
          }
        }
      }

      // portal orbiting sparks
      if (engine.exitOpen) {
        this.portalAcc += dt;
        while (this.portalAcc > 0.06) {
          this.portalAcc -= 0.06;
          const a = rand(0, TAU);
          const r = rand(26, 42);
          const ex = engine.exit.x * TS + TS / 2 + Math.cos(a) * r;
          const ey = engine.exit.y * TS + TS / 2 + Math.sin(a) * r * 0.8;
          this.addParticle({
            x: ex,
            y: ey,
            vx: Math.cos(a + Math.PI / 2) * rand(20, 50),
            vy: Math.sin(a + Math.PI / 2) * rand(10, 24) - rand(12, 34),
            gravity: -20,
            drag: 0.6,
            life: rand(0.5, 1.0),
            max: 1.0,
            size: rand(1.3, 3.0),
            color: pick(['#ffe08a', '#7defff', '#ffffff', '#fbbf24']),
            shape: 'spark',
            additive: true
          });
        }
      }
    }

    drawDirt(ctx, engine) {
      const dirtSprites = this.sprites.dirt;
      for (let y = 1; y < ROWS - 1; y++) {
        const row = engine.tiles[y];
        for (let x = 1; x < COLS - 1; x++) {
          if (row[x] !== TILE.DIRT) continue;
          const variant = hash2(x, y) % dirtSprites.length;
          ctx.drawImage(dirtSprites[variant], x * TS, y * TS, TS, TS);
        }
      }
    }

    drawGlow(ctx, sprite, x, y, radius, alpha) {
      if (alpha <= 0.003) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
      ctx.restore();
    }

    drawObjects(ctx, engine, alpha, now) {
      const objs = engine.objects.slice().sort((a, b) => a.y - b.y || a.x - b.x);

      // glow pass (behind sprites)
      for (const o of objs) {
        const ix = lerp(o.prevX, o.x, alpha);
        const iy = lerp(o.prevY, o.y, alpha);
        const cx = ix * TS + TS / 2;
        const cy = iy * TS + TS / 2;
        const seed = (parseInt(o.id.slice(1), 10) * 37) % 100;
        const phase = seed * 0.23;
        if (o.type === OBJ.BOULDER) continue;
        const relic = o.type === OBJ.RELIC;
        const wave = 0.5 + 0.5 * Math.sin(now * 0.0031 + phase);
        const rad = (relic ? 60 : 45) + wave * 9;
        this.drawGlow(
          ctx,
          relic ? this.sprites.glowGold : this.sprites.glowCyan,
          cx,
          cy + 2,
          rad,
          (relic ? 0.52 : 0.34) + wave * 0.12
        );
      }

      // sprites
      for (const o of objs) {
        const ix = lerp(o.prevX, o.x, alpha);
        const iy = lerp(o.prevY, o.y, alpha);
        const px = ix * TS;
        const py = iy * TS;
        const key = o.id;
        if (!this.enemyPhase[key]) this.enemyPhase[key] = ((parseInt(key.slice(1), 10) * 53) % 628) / 100;
        const phase = this.enemyPhase[key];

        if (o.type === OBJ.BOULDER) {
          const idx = parseInt(key.slice(1), 10);
          const sprite = this.sprites.boulders[idx % 2];
          // subtle squash after a push or roll
          const rolling = o.rolled || o.pushed;
          if (rolling) {
            ctx.save();
            const cx = px + TS / 2;
            const cy = py + TS / 2;
            ctx.translate(cx, cy);
            const tilt = (o.rollDir || (o.pushed ? 1 : 0)) * 0.08;
            ctx.rotate(tilt);
            ctx.drawImage(sprite, -TS / 2, -TS / 2, TS, TS);
            ctx.restore();
          } else {
            ctx.drawImage(sprite, px, py, TS, TS);
          }
          // faint falling shadow / speed lines
          if (o.falling) {
            ctx.save();
            ctx.globalAlpha = 0.22;
            ctx.strokeStyle = 'rgba(190,215,255,0.8)';
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            for (let i = 0; i < 2; i++) {
              const lx = px + 20 + i * 24;
              ctx.beginPath();
              ctx.moveTo(lx, py - 4 - i * 3);
              ctx.lineTo(lx, py + 6 - i * 3);
              ctx.stroke();
            }
            ctx.restore();
          }
        } else if (o.type === OBJ.CRYSTAL) {
          const variant = parseInt(key.slice(1), 10) % 3;
          const sprite = this.sprites.crystals[variant];
          const bob = Math.sin(now * 0.0022 + phase) * 1.3;
          const tw = Math.pow(Math.max(0, Math.sin(now * 0.0026 + phase * 2.3)), 9);
          ctx.drawImage(sprite, px, py + bob, TS, TS);
          if (tw > 0.05) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            drawSparkle(ctx, cxOf(px) + 6, py + 17 + bob, 7 * tw + 2, tw * 0.9, '#ffffff');
            drawSparkle(ctx, cxOf(px) - 10, py + 36 + bob, 4 * tw + 1, tw * 0.65, '#d9fbff');
            ctx.restore();
          }
        } else if (o.type === OBJ.RELIC) {
          const bob = Math.sin(now * 0.0026 + 1.2) * 2;
          const tw = 0.55 + 0.45 * Math.sin(now * 0.0038);
          const spin = Math.sin(now * 0.0012) * 0.06;
          ctx.save();
          ctx.translate(px + TS / 2, py + TS / 2 + bob);
          ctx.rotate(spin);
          ctx.drawImage(this.sprites.relic, -TS / 2, -TS / 2, TS, TS);
          ctx.restore();
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          drawSparkle(ctx, px + 42, py + 18 + bob, 6 + tw * 3, 0.55 + tw * 0.4, '#fff7cc');
          drawSparkle(ctx, px + 20, py + 40 + bob, 4, tw * 0.7, '#ffd27a');
          ctx.restore();
        }
      }
    }

    drawExitPortal(ctx, engine, now) {
      const cx = engine.exit.x * TS + TS / 2;
      const cy = engine.exit.y * TS + TS / 2;
      const open = engine.exitOpen;
      const openAge = this.exitOpenAt > 0 ? now - this.exitOpenAt : open ? 1000 : 0;
      const openT = open ? clamp(openAge / 520, 0, 1) : 0;
      const ease = 1 - Math.pow(1 - openT, 3);
      const pulse = 0.5 + 0.5 * Math.sin(now * (open ? 0.006 : 0.003));
      const lockedPulse = 1 - pulse;

      if (open) {
        this.drawGlow(ctx, this.sprites.glowCyan, cx, cy, 74 + ease * 30, 0.5 + pulse * 0.12);
        this.drawGlow(ctx, this.sprites.glowGold, cx, cy, 44 + ease * 22, 0.42 + pulse * 0.1);
      } else {
        this.drawGlow(ctx, this.sprites.glowGold, cx, cy, 58, 0.22 + lockedPulse * 0.09);
        this.drawGlow(ctx, this.sprites.glowCyan, cx, cy, 36, 0.1 + pulse * 0.05);
      }

      // shadow under ring
      ctx.save();
      ctx.fillStyle = 'rgba(0,3,10,0.5)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 24, 27, 7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      // outer stone ring
      const ringGrad = ctx.createLinearGradient(cx - 30, cy - 30, cx + 30, cy + 30);
      ringGrad.addColorStop(0, open ? '#fef3c7' : '#bfd2ee');
      ringGrad.addColorStop(0.42, open ? '#f59e0b' : '#6b82ad');
      ringGrad.addColorStop(1, open ? '#b45309' : '#26375a');
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#070d1c';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // ring notches / runes
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + (open ? now * 0.0005 : 0);
        const r0 = 24;
        const r1 = 27.8;
        ctx.strokeStyle = open
          ? i % 2
            ? 'rgba(255,250,220,0.85)'
            : 'rgba(125,240,255,0.85)'
          : i % 2
          ? 'rgba(255,214,150,0.72)'
          : 'rgba(190,222,255,0.62)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }

      // inner disc
      const innerR = 21.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, TAU);
      ctx.clip();

      if (!open) {
        const dg = ctx.createRadialGradient(cx - 6, cy - 8, 2, cx, cy, innerR);
        dg.addColorStop(0, '#31456f');
        dg.addColorStop(0.62, '#182744');
        dg.addColorStop(1, '#0a1326');
        ctx.fillStyle = dg;
        ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

        // dormant swirl lines
        ctx.strokeStyle = 'rgba(150,190,245,0.3)';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(cx + 3, cy + 2, 8 + i * 4.5, -1.2 + i * 0.8, 1.2 + i * 0.5);
          ctx.stroke();
        }

        // amber lock crystal
        const lk = 0.86 + 0.14 * pulse;
        const lg = ctx.createLinearGradient(cx, cy - 11, cx, cy + 12);
        lg.addColorStop(0, rgba(255, 246, 200, lk));
        lg.addColorStop(0.5, rgba(250, 178, 32, lk));
        lg.addColorStop(1, rgba(160, 74, 12, lk));
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 11);
        ctx.lineTo(cx + 7.6, cy - 1);
        ctx.lineTo(cx, cy + 12);
        ctx.lineTo(cx - 7.6, cy - 1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(60,25,6,0.85)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx - 1.8, cy - 7);
        ctx.lineTo(cx - 4.4, cy - 1.6);
        ctx.stroke();

        // two tiny side sockets
        ctx.fillStyle = 'rgba(140,210,250,0.55)';
        ctx.beginPath();
        ctx.arc(cx - 13, cy + 1, 1.8, 0, TAU);
        ctx.arc(cx + 13, cy + 1, 1.8, 0, TAU);
        ctx.fill();

        // locked halo arc
        ctx.strokeStyle = 'rgba(255,214,150,' + (0.28 + 0.22 * pulse) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 18.6, -Math.PI / 2 - 0.72, -Math.PI / 2 + 0.72);
        ctx.stroke();
      } else {
        // open vortex
        const vg = ctx.createRadialGradient(cx, cy, 1, cx, cy, innerR);
        vg.addColorStop(0, '#ffffff');
        vg.addColorStop(0.24, '#b9f7ff');
        vg.addColorStop(0.52, '#22d3ee');
        vg.addColorStop(0.8, '#0b6a9e');
        vg.addColorStop(1, '#0b2147');
        ctx.fillStyle = vg;
        ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

        // swirl arms
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rot = now * 0.0022;
        for (let i = 0; i < 4; i++) {
          const base = rot + (i / 4) * TAU;
          ctx.strokeStyle = i % 2 ? 'rgba(255,244,200,0.75)' : 'rgba(140,245,255,0.7)';
          ctx.lineWidth = i % 2 ? 2.6 : 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let k = 0; k <= 10; k++) {
            const t = k / 10;
            const r = 2 + t * 19;
            const a = base + t * 2.2;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.restore();
        // central star flare
        drawSparkle(ctx, cx, cy, 9 + pulse * 3, 0.9, '#ffffff');

        // gold inner rim once open
        ctx.strokeStyle = 'rgba(255,236,170,' + (0.55 + pulse * 0.35) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, innerR - 0.8, 0, TAU);
        ctx.stroke();

        // orbiting dots
        for (let i = 0; i < 5; i++) {
          const rotDots = now * 0.0022;
          const a = rotDots * 1.4 + (i / 5) * TAU;
          const rr = 26 + Math.sin(now * 0.004 + i) * 1.5;
          ctx.fillStyle = i % 2 ? 'rgba(255,236,170,0.95)' : 'rgba(150,246,255,0.95)';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1.8 + (i % 2), 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();

      // inner shadow line around the ring
      ctx.strokeStyle = 'rgba(3,8,18,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR + 0.6, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = open ? 'rgba(255,247,214,0.6)' : 'rgba(190,220,250,0.34)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 30.8, Math.PI * 1.05, Math.PI * 1.75);
      ctx.stroke();

      if (
        engine.status === 'playing' &&
        !(open && engine.player.x === engine.exit.x && engine.player.y === engine.exit.y)
      ) {
        this.drawPortalBadge(ctx, cx, cy, open, pulse);
      }
    }

    drawPortalBadge(ctx, cx, cy, open, pulse) {
      const label = open ? 'ВХОД ОТКРЫТ' : 'ВЫХОД';
      ctx.save();
      ctx.font = '800 11.5px Manrope, "Segoe UI", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const textW = ctx.measureText(label).width;
      const iconW = 12;
      const gap = 5;
      const w = iconW + gap + textW + 17;
      const h = 20;
      const x = cx - w / 2;
      const y = cy - 50;
      const pill = roundRectPath(x, y, w, h, 10);
      ctx.fillStyle = open ? 'rgba(34, 24, 6, 0.88)' : 'rgba(5, 12, 26, 0.86)';
      ctx.fill(pill);
      ctx.strokeStyle = open
        ? 'rgba(255, 226, 150, ' + (0.62 + pulse * 0.25) + ')'
        : 'rgba(255, 204, 138, 0.42)';
      ctx.lineWidth = 1.25;
      ctx.stroke(pill);

      const ix = x + 11;
      const iy = y + h / 2;
      if (open) {
        // little shining diamond
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.moveTo(ix, iy - 4.4);
        ctx.lineTo(ix + 3.6, iy);
        ctx.lineTo(ix, iy + 4.4);
        ctx.lineTo(ix - 3.6, iy);
        ctx.closePath();
        ctx.fill();
      } else {
        // tiny padlock
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ix, iy - 1.2, 2.6, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(ix - 3.6, iy - 1.2, 7.2, 5.6, 1.6);
        ctx.fill();
        ctx.fillStyle = '#3b1e04';
        ctx.beginPath();
        ctx.arc(ix, iy + 1.3, 0.95, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = open ? '#fff0bd' : '#ffdca3';
      ctx.fillText(label, x + 11 + iconW + gap - 2, y + h / 2 + 0.8);
      ctx.restore();
    }

    drawExitBeam(ctx, engine, now) {
      if (!engine.exitOpen) return;
      const cx = engine.exit.x * TS + TS / 2;
      const cy = engine.exit.y * TS + TS / 2;
      const age = this.exitOpenAt > 0 ? now - this.exitOpenAt : 1000;
      const t = clamp(age / 650, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      const pulse = 0.75 + 0.25 * Math.sin(now * 0.004);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // upward light pillar
      const beamH = 175 * ease;
      const beam = ctx.createLinearGradient(0, cy - 12, 0, cy - 12 - beamH);
      beam.addColorStop(0, 'rgba(255,226,150,' + 0.34 * pulse + ')');
      beam.addColorStop(0.35, 'rgba(125,232,255,' + 0.16 * pulse + ')');
      beam.addColorStop(1, 'rgba(125,232,255,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(cx - 17, cy - 8);
      ctx.lineTo(cx + 17, cy - 8);
      ctx.lineTo(cx + 40, cy - 12 - beamH);
      ctx.lineTo(cx - 40, cy - 12 - beamH);
      ctx.closePath();
      ctx.fill();

      // thin central ray
      const ray = ctx.createLinearGradient(0, cy, 0, cy - 120 * ease);
      ray.addColorStop(0, 'rgba(255,255,255,' + 0.45 * pulse + ')');
      ray.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy);
      ctx.lineTo(cx + 3, cy);
      ctx.lineTo(cx + 11, cy - 120 * ease);
      ctx.lineTo(cx - 11, cy - 120 * ease);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // ------------------------------------------------------------ characters

    drawPlayer(ctx, engine, alpha, now, dt, paused) {
      const p = engine.player;
      if (engine.status === 'dying' && engine.deathCause === 'boulder') return;

      const ix = lerp(p.prevX, p.x, alpha);
      const iy = lerp(p.prevY, p.y, alpha);
      const cx = ix * TS + TS / 2;
      const cy = iy * TS + TS / 2;

      if (p.dirX !== 0) this.playerFace = p.dirX < 0 ? -1 : 1;
      const face = this.playerFace;

      const moving = p.moving && engine.status === 'playing';
      if (moving) this.walkT += dt;
      else this.walkT += dt * 0.2;

      const won = engine.status === 'won';
      const dying = engine.status === 'dying';
      const swing = moving ? Math.sin(this.walkT * 0.019) : 0;
      const bob = won
        ? Math.abs(Math.sin(now * 0.008)) * 4
        : moving
        ? Math.abs(Math.sin(this.walkT * 0.019)) * 1.9
        : Math.sin(now * 0.0024) * 0.8;

      let deathFade = 1;
      if (dying) {
        const age = this.deathAt > 0 ? now - this.deathAt : 0;
        deathFade = clamp(1 - age / 700, 0.15, 1);
      }

      // shadow
      ctx.save();
      ctx.globalAlpha = 0.5 * deathFade;
      const sh = ctx.createRadialGradient(cx, cy + 22, 1, cx, cy + 22, 24);
      sh.addColorStop(0, 'rgba(0,2,8,0.85)');
      sh.addColorStop(0.6, 'rgba(0,2,8,0.4)');
      sh.addColorStop(1, 'rgba(0,2,8,0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 22, 23, 7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      // blink cycle
      const bt = (now + 1700) % 4300;
      let blink = 1;
      if (bt < 150) blink = Math.max(0.12, Math.abs(bt - 75) / 75);
      if (dying) blink = 0.18;

      ctx.save();
      ctx.globalAlpha = deathFade;
      ctx.translate(cx, cy + bob);
      if (dying) ctx.rotate(Math.sin(now * 0.02) * 0.08);
      ctx.scale(face, 1);

      const eyeLookY = p.dirY !== 0 ? p.dirY * 0.9 : 0;

      // ---- scarf (trails behind, to the left when facing right)
      const flut = Math.sin(now * 0.007) * 2.2 + (moving ? Math.sin(this.walkT * 0.03) * 2 : 0);
      const scarf = new Path2D();
      scarf.moveTo(-5, -4);
      scarf.quadraticCurveTo(-13, -7 + flut * 0.3, -23 - Math.abs(swing) * 2, -5 + flut);
      scarf.quadraticCurveTo(-28, -2 + flut * 1.05, -24 - Math.abs(swing) * 2, 1 + flut * 0.7);
      scarf.quadraticCurveTo(-15, -1 + flut * 0.4, -6, 1);
      scarf.closePath();
      const scg = ctx.createLinearGradient(-25, -5, -4, 2);
      scg.addColorStop(0, '#fb923c');
      scg.addColorStop(0.55, '#f97316');
      scg.addColorStop(1, '#c2410c');
      ctx.fillStyle = scg;
      ctx.fill(scarf);
      ctx.strokeStyle = '#6b2508';
      ctx.lineWidth = 1.4;
      ctx.stroke(scarf);

      // ---- backpack
      ctx.fillStyle = '#1a2c4c';
      ctx.strokeStyle = '#091425';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-23, -4, 11, 17, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2f466f';
      ctx.beginPath();
      ctx.roundRect(-21.5, -2, 8, 5, 2);
      ctx.fill();
      // glowing field vial on the pack
      ctx.fillStyle = 'rgba(103,232,249,0.95)';
      ctx.beginPath();
      ctx.arc(-17.2, 7.2, 2.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(-17.8, 6.5, 1, 0, TAU);
      ctx.stroke();

      // ---- legs & boots
      const legA = swing * 3.2;
      const legB = -swing * 3.2;
      const drawLeg = (lx, ly, col) => {
        ctx.fillStyle = col;
        ctx.strokeStyle = '#050b17';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(lx, ly, 11, 13, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(125,211,252,0.25)';
        ctx.beginPath();
        ctx.roundRect(lx + 2.4, ly + 1.6, 5.5, 2.6, 1.3);
        ctx.fill();
      };
      drawLeg(-12.5 + legA, 12, '#1b2c4d');
      drawLeg(1.5 + legB, 12, '#152340');
      // soles
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(-13.5 + legA, 23.2, 13, 2.6, 1.3);
      ctx.roundRect(0.5 + legB, 23.2, 13, 2.6, 1.3);
      ctx.fill();

      // ---- rear arm
      const armSwing = won ? -2.2 : swing * 0.7;
      const drawArm = (side, angle) => {
        ctx.save();
        ctx.translate(side * 11.5, 1.5);
        ctx.rotate(angle);
        ctx.fillStyle = side < 0 ? '#0f766e' : '#14b8a6';
        ctx.strokeStyle = '#062d35';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.roundRect(-4, 0, 8.5, 15, 4);
        ctx.fill();
        ctx.stroke();
        // glove
        const gg = ctx.createLinearGradient(-4, 12, 5, 21);
        gg.addColorStop(0, '#fde68a');
        gg.addColorStop(1, '#f59e0b');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0.2, 16.6, 4.6, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#5b2a08';
        ctx.stroke();
        ctx.restore();
      };
      drawArm(-1, -armSwing * 0.9 + 0.15);

      // ---- torso
      const torso = roundRectPath(-12, -7, 24, 22, 8.5);
      const bg = ctx.createLinearGradient(-10, -7, 10, 15);
      bg.addColorStop(0, '#5eead4');
      bg.addColorStop(0.38, '#14b8a6');
      bg.addColorStop(0.75, '#0f766e');
      bg.addColorStop(1, '#0b545c');
      ctx.fillStyle = bg;
      ctx.fill(torso);
      ctx.strokeStyle = '#052c35';
      ctx.lineWidth = 2;
      ctx.stroke(torso);

      // belly panel
      const panel = roundRectPath(-6.5, 0, 13, 10.5, 4);
      ctx.fillStyle = 'rgba(8,47,61,0.72)';
      ctx.fill(panel);
      ctx.strokeStyle = 'rgba(153,246,228,0.35)';
      ctx.lineWidth = 1.1;
      ctx.stroke(panel);
      // little amber diamond emblem
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.moveTo(0, 2.4);
      ctx.lineTo(3.1, 5.4);
      ctx.lineTo(0, 8.6);
      ctx.lineTo(-3.1, 5.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // belt
      ctx.fillStyle = '#16304f';
      ctx.beginPath();
      ctx.roundRect(-12.2, 10.2, 24.4, 4.4, 1.8);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.roundRect(-2.3, 9.6, 4.6, 5.4, 1.4);
      ctx.fill();
      ctx.strokeStyle = '#6b3107';
      ctx.lineWidth = 1;
      ctx.stroke();

      // torso highlight
      ctx.strokeStyle = 'rgba(204,251,241,0.5)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8.2, -3.4);
      ctx.quadraticCurveTo(-6.5, -5.2, -3.4, -5.3);
      ctx.stroke();

      // ---- front arm
      drawArm(1, armSwing * 0.9 + 0.08 + (won ? -2.0 : 0));

      // ---- collar / neck ring
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#6b3107';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -8.5, 12.5, 4.4, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // ---- helmet
      const hx = 1.2;
      const hy = -21;
      const helmet = new Path2D();
      helmet.ellipse(hx, hy, 16.2, 15, 0, 0, TAU);
      const hg = ctx.createLinearGradient(hx - 12, hy - 14, hx + 11, hy + 15);
      hg.addColorStop(0, '#fde68a');
      hg.addColorStop(0.25, '#fbbf24');
      hg.addColorStop(0.62, '#f59e0b');
      hg.addColorStop(1, '#b45309');
      ctx.fillStyle = hg;
      ctx.fill(helmet);
      ctx.strokeStyle = '#4a2206';
      ctx.lineWidth = 2.2;
      ctx.stroke(helmet);

      // back ear-muff
      ctx.fillStyle = '#2d3d5c';
      ctx.strokeStyle = '#0b1324';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(hx - 13.2, hy + 0.5, 4.6, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(hx - 13.6, hy + 0.5, 1.7, 0, TAU);
      ctx.fill();

      // helmet top highlight
      ctx.strokeStyle = 'rgba(255,251,235,0.7)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(hx, hy, 11.8, Math.PI * 1.12, Math.PI * 1.55);
      ctx.stroke();

      // helmet front brim
      ctx.fillStyle = 'rgba(120,53,15,0.55)';
      ctx.beginPath();
      ctx.ellipse(hx + 1.5, hy - 11.4, 9.5, 2.2, 0, 0, TAU);
      ctx.fill();

      // headlamp
      const lampX = hx + 3.6;
      const lampY = hy - 12.8;
      ctx.fillStyle = '#1c2a45';
      ctx.strokeStyle = '#0a1222';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lampX, lampY, 5.3, 0, TAU);
      ctx.fill();
      ctx.stroke();
      const lg = ctx.createRadialGradient(lampX - 0.8, lampY - 0.8, 0.3, lampX, lampY, 4);
      lg.addColorStop(0, '#ffffff');
      lg.addColorStop(0.45, '#fff3b8');
      lg.addColorStop(1, '#fbbf24');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lampX, lampY, 3.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,244,200,0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(lampX, lampY, 6.6, 0, TAU);
      ctx.stroke();

      // visor window
      const vx = hx + 3.2;
      const vy = hy + 3.4;
      const vw = 21.5;
      const vh = 17;
      const visor = roundRectPath(vx - vw / 2, vy - vh / 2, vw, vh, 8.2);
      const vg = ctx.createLinearGradient(vx - 8, vy - 8, vx + 8, vy + 9);
      vg.addColorStop(0, '#061426');
      vg.addColorStop(0.55, '#0c2540');
      vg.addColorStop(1, '#123a5a');
      ctx.fillStyle = vg;
      ctx.fill(visor);
      ctx.strokeStyle = '#3b1c08';
      ctx.lineWidth = 2.2;
      ctx.stroke(visor);
      ctx.strokeStyle = 'rgba(125,211,252,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke(visor);

      // eyes inside visor
      ctx.save();
      ctx.clip(visor);
      const eyeY = vy - 1.2 + eyeLookY;
      const drawEye = (ex, scaleY) => {
        ctx.save();
        ctx.translate(ex, eyeY);
        // glow
        ctx.fillStyle = 'rgba(103,232,249,0.25)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.2, 6.4 * Math.max(0.25, scaleY), 0, 0, TAU);
        ctx.fill();
        const eg = ctx.createLinearGradient(0, -4, 0, 4);
        eg.addColorStop(0, '#ffffff');
        eg.addColorStop(0.55, '#a5f3fc');
        eg.addColorStop(1, '#22d3ee');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.roundRect(-2.35, -4.2 * scaleY, 4.7, 8.4 * scaleY, 2.35);
        ctx.fill();
        ctx.restore();
      };
      drawEye(vx - 4.2, blink);
      drawEye(vx + 4.4, blink);
      // tiny smile
      ctx.strokeStyle = 'rgba(165,243,252,0.7)';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(vx + 0.4, vy + 5.8, 2.7, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      // visor reflection
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(vx - 7.4, vy - 4.6);
      ctx.quadraticCurveTo(vx - 5.4, vy - 6.6, vx - 2.4, vy - 6.6);
      ctx.stroke();
      ctx.restore();

      // front helmet rim highlight
      ctx.strokeStyle = 'rgba(255,247,214,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(hx + 2.8, hy - 10.6, 6, 0.1, 1.25);
      ctx.stroke();

      ctx.restore();
    }

    drawPlayerLight(ctx, engine, alpha, now) {
      const p = engine.player;
      if (engine.status === 'dying' && engine.deathCause === 'boulder') return;
      const ix = lerp(p.prevX, p.x, alpha);
      const iy = lerp(p.prevY, p.y, alpha);
      const cx = ix * TS + TS / 2;
      const cy = iy * TS + TS / 2;
      const face = this.playerFace;
      const lampX = cx + face * 5.5;
      const lampY = cy - 33;
      const flick = 0.92 + 0.08 * Math.sin(now * 0.011);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // warm halo around the lamp
      const halo = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, 58);
      halo.addColorStop(0, 'rgba(255,236,170,' + 0.36 * flick + ')');
      halo.addColorStop(0.35, 'rgba(255,214,130,' + 0.14 * flick + ')');
      halo.addColorStop(1, 'rgba(255,214,130,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(lampX - 60, lampY - 60, 120, 120);

      // light cone thrown forward
      const reach = 112;
      const cone = ctx.createLinearGradient(lampX, lampY, lampX + face * reach, lampY + 14);
      cone.addColorStop(0, 'rgba(255,232,170,' + 0.2 * flick + ')');
      cone.addColorStop(0.45, 'rgba(255,226,160,' + 0.075 * flick + ')');
      cone.addColorStop(1, 'rgba(255,226,160,0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lampX + face * 1, lampY - 2);
      ctx.lineTo(lampX + face * reach, lampY - 42);
      ctx.lineTo(lampX + face * (reach + 8), lampY + 62);
      ctx.lineTo(lampX + face * 4, lampY + 14);
      ctx.closePath();
      ctx.fill();

      // gentle light pool under the player's feet
      const pool = ctx.createRadialGradient(cx, cy + 10, 2, cx, cy + 10, 62);
      pool.addColorStop(0, 'rgba(120,225,235,0.13)');
      pool.addColorStop(1, 'rgba(120,225,235,0)');
      ctx.fillStyle = pool;
      ctx.fillRect(cx - 64, cy - 52, 128, 128);

      ctx.restore();
    }

    drawEnemies(ctx, engine, alpha, now) {
      for (const e of engine.enemies) {
        if (!e.alive) continue;
        const ix = lerp(e.prevX, e.x, alpha);
        const iy = lerp(e.prevY, e.y, alpha);
        const cx = ix * TS + TS / 2;
        const cy = iy * TS + TS / 2;

        if (!this.enemyPhase[e.id]) this.enemyPhase[e.id] = ((parseInt(e.id.slice(1), 10) + 1) * 1.93) % TAU;
        const phase = this.enemyPhase[e.id];
        if (e.dirX !== 0) this.enemyFace[e.id] = e.dirX < 0 ? -1 : 1;
        const face = this.enemyFace[e.id] || 1;

        const hover = Math.sin(now * 0.0048 + phase) * 2.4;
        const py = cy + hover;
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.006 + phase * 1.7);
        const speed = Math.hypot(e.x - e.prevX, e.y - e.prevY) > 0 ? 1 : 0.6;

        // shadow on the floor
        ctx.save();
        const sh = ctx.createRadialGradient(cx, cy + 21, 1, cx, cy + 21, 22);
        sh.addColorStop(0, 'rgba(0,2,8,0.6)');
        sh.addColorStop(1, 'rgba(0,2,8,0)');
        ctx.fillStyle = sh;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 21, 20 - hover, 6, 0, 0, TAU);
        ctx.fill();
        ctx.restore();

        // glow halo
        this.drawGlow(ctx, this.sprites.glowOrange, cx, py, 54 + pulse * 7, 0.42 + pulse * 0.14);
        this.drawGlow(ctx, this.sprites.glowGold, cx, py - 2, 28 + pulse * 4, 0.42);

        ctx.save();
        ctx.translate(cx, py);
        ctx.scale(face, 1);

        // flutter
        const flutter = Math.sin(now * 0.045 * speed + phase) * 0.38;

        // wings (behind)
        const drawWing = (dir) => {
          ctx.save();
          ctx.translate(-3, -6);
          ctx.rotate(dir * (0.62 + flutter * 0.55));
          const wg = ctx.createLinearGradient(0, 0, 0, -24);
          wg.addColorStop(0, 'rgba(255,170,70,0.24)');
          wg.addColorStop(0.55, 'rgba(255,214,120,0.48)');
          wg.addColorStop(1, 'rgba(255,246,210,0.18)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.ellipse(0, -14, 6.4, 15, 0, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,228,160,0.72)';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,240,196,0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, -3);
          ctx.lineTo(0, -25);
          ctx.moveTo(-2.4, -10);
          ctx.lineTo(2.6, -14);
          ctx.moveTo(-2.8, -17);
          ctx.lineTo(2.4, -21);
          ctx.stroke();
          ctx.restore();
        };
        drawWing(-1);
        drawWing(1);

        // legs
        ctx.strokeStyle = '#3d1620';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        for (const [lx, ly, tx, ty] of [
          [-8, 11, -13, 16],
          [0, 13, -1, 18],
          [8, 11, 13, 16]
        ]) {
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffb347';
        for (const [x, y] of [
          [-13.4, 16.4],
          [-1.2, 18.4],
          [13.4, 16.4]
        ]) {
          ctx.beginPath();
          ctx.arc(x, y, 1.4, 0, TAU);
          ctx.fill();
        }

        // shell body
        const body = new Path2D();
        body.ellipse(2, 3, 15.2, 13.2, 0, 0, TAU);
        const bg = ctx.createRadialGradient(4, 1, 1, 2, 4, 17);
        bg.addColorStop(0, '#ffdd80');
        bg.addColorStop(0.32, '#ff9c3b');
        bg.addColorStop(0.62, '#c2341c');
        bg.addColorStop(1, '#32101b');
        ctx.fillStyle = bg;
        ctx.fill(body);

        // hot heart core
        const core = ctx.createRadialGradient(3, 4, 0.5, 3, 4, 9);
        core.addColorStop(0, 'rgba(255,255,235,0.98)');
        core.addColorStop(0.35, 'rgba(255,214,110,0.9)');
        core.addColorStop(0.75, 'rgba(255,120,40,0.35)');
        core.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.ellipse(3, 4, 10, 9, 0, 0, TAU);
        ctx.fill();

        // dark armoured wing cases on the sides
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(2 + side * 7.6, 4.2);
          ctx.rotate(side * 0.3);
          const sg = ctx.createLinearGradient(0, -10, 0, 10);
          sg.addColorStop(0, '#4a1c2a');
          sg.addColorStop(0.55, '#2a0d1a');
          sg.addColorStop(1, '#15060e');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.ellipse(0, 0, 6.2, 11.2, 0, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,150,70,0.42)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          // ember crack
          ctx.strokeStyle = 'rgba(255,176,71,0.8)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(side * -1.2, -6);
          ctx.lineTo(side * 1.4, -1.5);
          ctx.lineTo(side * -0.8, 3);
          ctx.lineTo(side * 1, 7);
          ctx.stroke();
          ctx.restore();
        }

        // outline
        ctx.strokeStyle = '#1c070f';
        ctx.lineWidth = 1.9;
        ctx.stroke(body);

        // dark head plate gives the eyes contrast
        const blink = Math.sin(now * 0.0013 + phase) > 0.985 ? 0.2 : 1;
        const head = new Path2D();
        head.ellipse(9.2, -5.8, 7.8, 6.2, -0.06, 0, TAU);
        const hg = ctx.createLinearGradient(2, -12, 14, 1);
        hg.addColorStop(0, '#612536');
        hg.addColorStop(0.55, '#35111f');
        hg.addColorStop(1, '#1c0711');
        ctx.fillStyle = hg;
        ctx.fill(head);
        ctx.strokeStyle = '#16050c';
        ctx.lineWidth = 1.9;
        ctx.stroke(head);
        ctx.strokeStyle = 'rgba(255,174,112,0.5)';
        ctx.lineWidth = 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(9.2, -5.8, 5.6, Math.PI * 1.1, Math.PI * 1.66);
        ctx.stroke();

        // big glowing eyes
        for (const ex of [6.6, 11.9]) {
          ctx.save();
          ctx.translate(ex, -6.2);
          ctx.fillStyle = 'rgba(255,224,130,0.3)';
          ctx.beginPath();
          ctx.ellipse(0, 0, 4.4, 4.9 * blink, 0, 0, TAU);
          ctx.fill();
          const eg = ctx.createLinearGradient(0, -3.4, 0, 3.4);
          eg.addColorStop(0, '#fffde8');
          eg.addColorStop(0.5, '#ffe16c');
          eg.addColorStop(1, '#ff9d2e');
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.25, 3.05 * blink, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#421307';
          ctx.beginPath();
          ctx.ellipse(0.72, 0.15, 0.88, 1.55 * blink, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.beginPath();
          ctx.ellipse(-0.55, -1.15, 0.5, 0.62 * blink, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }

        // antennae with ember tips
        ctx.strokeStyle = '#3b1420';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        for (const [x0, y0, cx1, cy1, x1, y1] of [
          [5.4, -10.6, 1.6, -17, 4.8, -21],
          [12.4, -10.2, 16.4, -16.4, 13.4, -21.2]
        ]) {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(cx1, cy1, x1, y1);
          ctx.stroke();
          const tipGlow = ctx.createRadialGradient(x1, y1, 0, x1, y1, 5);
          tipGlow.addColorStop(0, 'rgba(255,236,160,0.95)');
          tipGlow.addColorStop(0.45, 'rgba(255,160,60,0.55)');
          tipGlow.addColorStop(1, 'rgba(255,160,60,0)');
          ctx.fillStyle = tipGlow;
          ctx.fillRect(x1 - 5, y1 - 5, 10, 10);
        }

        ctx.restore();

        // additive core glint
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.55 + pulse * 0.35;
        ctx.drawImage(this.sprites.glowGold, cx - face * 1 - 16, py - 10, 32, 32);
        ctx.restore();
      }
    }

    drawExitPointer(ctx, engine, now) {
      if (!engine.exitOpen || !this.cameraEnabled) return;
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const wx = engine.exit.x * TS + TS / 2;
      const wy = engine.exit.y * TS + TS / 2;
      const fx = (wx - this.cam.x) / this.viewW;
      const fy = (wy - this.cam.y) / this.viewH;
      // If the glowing portal is already comfortably on screen, no pill needed.
      if (fx > 0.05 && fx < 0.95 && fy > 0.09 && fy < 0.91) return;

      const size = clamp(ch * 0.11, 30, 78);
      const font = size * 0.45;
      const label = 'ПОРТАЛ';
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = '800 ' + font.toFixed(1) + 'px Manrope, "Segoe UI", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const tw = ctx.measureText(label).width;
      const iconW = size * 0.62;
      const w = iconW + tw + size * 0.62;
      const h = size;
      let x = clamp(fx * cw - w / 2, size * 0.25, cw - w - size * 0.25);
      let y = clamp(clamp(fy, 0.1, 0.9) * ch - h / 2, size * 0.25, ch - h - size * 0.25);
      if (w > cw - size * 0.5) {
        x = (cw - w) / 2;
      }
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

      // glowing gold pill
      ctx.shadowColor = 'rgba(251, 191, 36, ' + (0.35 + pulse * 0.25) + ')';
      ctx.shadowBlur = size * 0.55;
      ctx.fillStyle = 'rgba(32, 21, 5, 0.92)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, h / 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 224, 150, ' + (0.62 + pulse * 0.25) + ')';
      ctx.lineWidth = Math.max(1.4, size * 0.05);
      ctx.stroke();

      // arrow pointing toward the portal, relative to the pill's real position
      const cx = x + size * 0.44;
      const cy = y + h / 2;
      const angle = Math.atan2(fy * ch - cy, fx * cw - cx);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = '#ffe08a';
      ctx.beginPath();
      ctx.moveTo(size * 0.19, 0);
      ctx.lineTo(-size * 0.08, -size * 0.155);
      ctx.lineTo(-size * 0.015, 0);
      ctx.lineTo(-size * 0.08, size * 0.155);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#fff0bf';
      ctx.fillText(label, x + iconW + size * 0.12, y + h / 2 + font * 0.06);
      ctx.restore();
    }

    buildForegroundShapes() {
      const makeEdge = (seed, corner, base) => {
        const rng = mulberry32(seed);
        const pts = [];
        const steps = 32;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const c = Math.pow(Math.abs(t * 2 - 1), 2.8);
          const jag = 0.45 + rng() * 0.8;
          const tooth =
            Math.max(
              0,
              Math.sin(t * Math.PI * 8.5 + seed) * 0.65 +
                Math.sin(t * Math.PI * 19 + seed * 0.37) * 0.35
            ) * 0.017;
          const dep = base + c * corner + (tooth * 0.62 + (jag - 0.6) * 0.02) * (0.12 + c);
          pts.push([t, Math.max(0.0008, dep)]);
        }
        return pts;
      };
      this.fgEdges = {
        top: makeEdge(11, 0.086, 0.0014),
        bottom: makeEdge(23, 0.098, 0.0018),
        left: makeEdge(37, 0.082, 0.0014),
        right: makeEdge(53, 0.086, 0.0016)
      };
    }

    // Parallax layer 1: deep sunken cavern below the crystal floor.
    drawDeepParallax(ctx, now) {
      const ox = this.par.x * 30;
      const oy = this.par.y * 19;
      ctx.save();
      ctx.translate(ox, oy);
      // Keep the sunken world readable as depth, not as a competing playfield:
      // its light leaks through the translucent slabs and glows in the seams.
      ctx.globalAlpha = 0.47;
      ctx.drawImage(
        this.deepLayer,
        -DEEP_BLEED,
        -DEEP_BLEED,
        W + DEEP_BLEED * 2,
        H + DEEP_BLEED * 2
      );
      ctx.globalAlpha = 1;

      // Living light far below: pulsing colour pools and drifting god-rays.
      ctx.globalCompositeOperation = 'lighter';
      const p1 = 0.5 + 0.5 * Math.sin(now * 0.00065);
      const p2 = 0.5 + 0.5 * Math.sin(now * 0.00048 + 1.8);
      const p3 = 0.5 + 0.5 * Math.sin(now * 0.00055 + 3.4);
      this.bakeGlow(ctx, 250, 200, 430, 'rgba(45,215,255,' + (0.052 + p1 * 0.036) + ')', 'rgba(30,120,200,0)');
      this.bakeGlow(ctx, 800, 610, 470, 'rgba(45,225,200,' + (0.038 + p2 * 0.026) + ')', 'rgba(15,100,130,0)');
      this.bakeGlow(ctx, 1310, 690, 440, 'rgba(255,170,70,' + (0.048 + p3 * 0.03) + ')', 'rgba(150,70,20,0)');
      this.bakeGlow(ctx, 1080, 180, 380, 'rgba(150,120,255,' + (0.032 + p2 * 0.024) + ')', 'rgba(70,40,140,0)');

      const shafts = [
        { x: 235, wt: 34, wb: 190, y0: -40, y1: 710, drift: 28, speed: 0.00021, phase: 0.2, col: '125,230,255', a: 0.054 },
        { x: 765, wt: 42, wb: 235, y0: -30, y1: 780, drift: 36, speed: 0.00016, phase: 2.1, col: '110,180,255', a: 0.044 },
        { x: 1235, wt: 32, wb: 195, y0: -40, y1: 720, drift: 26, speed: 0.00019, phase: 4.0, col: '255,205,130', a: 0.042 }
      ];
      for (const s of shafts) {
        const dx = Math.sin(now * s.speed + s.phase) * s.drift + 64;
        const flick = 0.78 + 0.22 * Math.sin(now * 0.0006 + s.phase);
        const g = ctx.createLinearGradient(s.x, s.y0, s.x + dx, s.y1);
        g.addColorStop(0, 'rgba(' + s.col + ',' + s.a * flick + ')');
        g.addColorStop(0.7, 'rgba(' + s.col + ',' + s.a * 0.34 * flick + ')');
        g.addColorStop(1, 'rgba(' + s.col + ',0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(s.x - s.wt / 2, s.y0);
        ctx.lineTo(s.x + s.wt / 2, s.y0);
        ctx.lineTo(s.x + dx + s.wb / 2, s.y1);
        ctx.lineTo(s.x + dx - s.wb / 2, s.y1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Parallax layer 3: near-camera rock rim, drifting bokeh and depth haze.
    drawForeground(ctx, cw, ch, now) {
      const w = cw;
      const h = ch;
      const fx = -this.par.x * h * 0.04;
      const fy = -this.par.y * h * 0.028;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      // atmospheric depth haze at the top and bottom of the viewport
      const topHaze = ctx.createLinearGradient(0, 0, 0, h * 0.17);
      topHaze.addColorStop(0, 'rgba(2,5,12,0.5)');
      topHaze.addColorStop(1, 'rgba(2,5,12,0)');
      ctx.fillStyle = topHaze;
      ctx.fillRect(0, 0, w, h * 0.17);
      const botHaze = ctx.createLinearGradient(0, h, 0, h * 0.79);
      botHaze.addColorStop(0, 'rgba(2,5,12,0.6)');
      botHaze.addColorStop(0.5, 'rgba(4,12,25,0.22)');
      botHaze.addColorStop(1, 'rgba(4,12,25,0)');
      ctx.fillStyle = botHaze;
      ctx.fillRect(0, h * 0.79, w, h * 0.21);

      // soft mist ribbons drifting behind the rock rim
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const mistEllipse = (cx, cy, rx, ry, r, g, b, a) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        gr.addColorStop(0, rgba(r, g, b, a));
        gr.addColorStop(0.55, rgba(r, g, b, a * 0.45));
        gr.addColorStop(1, rgba(r, g, b, 0));
        ctx.fillStyle = gr;
        ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
        ctx.restore();
      };
      const mx = fx * 0.7;
      mistEllipse(w * 0.22 + mx, h * 0.96, w * 0.36, h * 0.13, 55, 155, 225, 0.085);
      mistEllipse(w * 0.8 - mx * 0.6, h * 0.95, w * 0.32, h * 0.12, 255, 160, 80, 0.07);
      ctx.restore();

      // near-camera jagged rock rim (shifts opposite to the deep layer)
      ctx.save();
      ctx.translate(fx, fy);
      const edges = this.fgEdges;
      const pathFromEdge = (pts, side) => {
        const p = new Path2D();
        if (side === 'top' || side === 'bottom') {
          const x0 = -w * 0.03;
          const span = w * 1.06;
          const dir = side === 'top' ? 1 : -1;
          const baseY = side === 'top' ? -h * 0.06 : h * 1.06;
          p.moveTo(x0, baseY);
          for (const [t, dep] of pts) {
            p.lineTo(x0 + t * span, (side === 'top' ? 0 : h) + dir * dep * h);
          }
          p.lineTo(x0 + span, baseY);
        } else {
          const y0 = -h * 0.03;
          const span = h * 1.06;
          const dir = side === 'left' ? 1 : -1;
          const baseX = side === 'left' ? -w * 0.06 : w * 1.06;
          p.moveTo(baseX, y0);
          for (const [t, dep] of pts) {
            p.lineTo((side === 'left' ? 0 : w) + dir * dep * h, y0 + t * span);
          }
          p.lineTo(baseX, y0 + span);
        }
        p.closePath();
        return p;
      };
      const edgeLine = (pts, side) => {
        const p = new Path2D();
        if (side === 'top' || side === 'bottom') {
          const x0 = -w * 0.03;
          const span = w * 1.06;
          const dir = side === 'top' ? 1 : -1;
          pts.forEach(([t, dep], i) => {
            const X = x0 + t * span;
            const Y = (side === 'top' ? 0 : h) + dir * dep * h;
            if (i === 0) p.moveTo(X, Y);
            else p.lineTo(X, Y);
          });
        } else {
          const y0 = -h * 0.03;
          const span = h * 1.06;
          const dir = side === 'left' ? 1 : -1;
          pts.forEach(([t, dep], i) => {
            const X = (side === 'left' ? 0 : w) + dir * dep * h;
            const Y = y0 + t * span;
            if (i === 0) p.moveTo(X, Y);
            else p.lineTo(X, Y);
          });
        }
        return p;
      };

      // side rims first, top/bottom rims over their corners
      for (const side of ['left', 'right']) {
        const p = pathFromEdge(edges[side], side);
        const g =
          side === 'left'
            ? ctx.createLinearGradient(0, 0, w * 0.07, 0)
            : ctx.createLinearGradient(w, 0, w * 0.93, 0);
        g.addColorStop(0, 'rgba(2,5,11,0.97)');
        g.addColorStop(0.55, 'rgba(4,10,21,0.92)');
        g.addColorStop(1, 'rgba(7,16,32,0.82)');
        ctx.fillStyle = g;
        ctx.fill(p);
        const lg =
          side === 'left'
            ? ctx.createLinearGradient(0, 0, 0, h)
            : ctx.createLinearGradient(0, 0, 0, h);
        lg.addColorStop(0, 'rgba(110,200,255,0.2)');
        lg.addColorStop(0.08, 'rgba(110,200,255,0.1)');
        lg.addColorStop(0.19, 'rgba(110,200,255,0)');
        lg.addColorStop(0.8, 'rgba(255,190,110,0)');
        lg.addColorStop(0.92, 'rgba(255,190,110,0.07)');
        lg.addColorStop(1, 'rgba(255,190,110,0.15)');
        ctx.strokeStyle = lg;
        ctx.lineWidth = Math.max(1, h * 0.0022);
        ctx.lineJoin = 'round';
        ctx.stroke(edgeLine(edges[side], side));
      }
      for (const side of ['top', 'bottom']) {
        const p = pathFromEdge(edges[side], side);
        const g =
          side === 'top'
            ? ctx.createLinearGradient(0, 0, 0, h * 0.11)
            : ctx.createLinearGradient(0, h, 0, h * 0.88);
        g.addColorStop(0, 'rgba(2,5,11,0.97)');
        g.addColorStop(0.55, 'rgba(4,10,21,0.92)');
        g.addColorStop(1, 'rgba(7,16,32,0.84)');
        ctx.fillStyle = g;
        ctx.fill(p);
        const lg = ctx.createLinearGradient(0, 0, w, 0);
        lg.addColorStop(0, 'rgba(110,205,255,0.22)');
        lg.addColorStop(0.075, 'rgba(110,205,255,0.11)');
        lg.addColorStop(0.18, 'rgba(90,150,230,0)');
        lg.addColorStop(0.82, 'rgba(115,150,235,0)');
        lg.addColorStop(0.93, 'rgba(255,196,120,0.075)');
        lg.addColorStop(1, 'rgba(255,196,120,0.17)');
        ctx.strokeStyle = lg;
        ctx.lineWidth = Math.max(1.1, h * 0.0025);
        ctx.lineJoin = 'round';
        ctx.stroke(edgeLine(edges[side], side));
      }

      // a few dark vines dangling from the top rim
      ctx.strokeStyle = 'rgba(2,6,13,0.92)';
      ctx.lineCap = 'round';
      const sway = Math.sin(now * 0.0009) * h * 0.006;
      for (const [vx, len, wd] of [
        [0.045, 0.068, 0.0055],
        [0.079, 0.038, 0.0038],
        [0.925, 0.052, 0.0044],
        [0.958, 0.078, 0.0058]
      ]) {
        const x = vx * w;
        const y0 = h * 0.005;
        const y1 = h * len;
        ctx.lineWidth = Math.max(1.4, h * wd);
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.quadraticCurveTo(x + sway, (y0 + y1) * 0.55, x + sway * 1.5 - h * 0.008, y1);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(
          x + sway * 1.5 - h * 0.008,
          y1 + h * 0.006,
          h * 0.007,
          h * 0.014,
          0.5,
          0,
          TAU
        );
        ctx.fillStyle = 'rgba(2,6,13,0.9)';
        ctx.fill();
      }
      ctx.restore();

      // out-of-focus glowing dust close to the camera (bokeh)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bfx = fx * 1.5;
      const bfy = fy * 1.35;
      for (const b of this.bokeh) {
        const nx = b.x + Math.sin(now * 0.00013 + b.phase) * 0.022;
        const ny = b.y + Math.cos(now * 0.0001 + b.phase * 1.3) * 0.02;
        const x = nx * w + bfx * b.fx;
        const y = ny * h + bfy * b.fy;
        const r = b.r * h;
        if (x < -r || x > w + r || y < -r || y > h + r) continue;
        const tw = 0.72 + 0.28 * Math.sin(now * 0.0007 + b.phase);
        const a = b.alpha * tw;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, rgba(b.color[0], b.color[1], b.color[2], a));
        gr.addColorStop(0.55, rgba(b.color[0], b.color[1], b.color[2], a * 0.55));
        gr.addColorStop(0.84, rgba(b.color[0], b.color[1], b.color[2], a * 0.28));
        gr.addColorStop(1, rgba(b.color[0], b.color[1], b.color[2], 0));
        ctx.fillStyle = gr;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.strokeStyle = rgba(b.color[0], b.color[1], b.color[2], a * 0.42);
        ctx.lineWidth = Math.max(1, r * 0.03);
        ctx.beginPath();
        ctx.arc(x, y, r * 0.82, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    }

    drawVignette(ctx, now) {
      // soft edge darkening + warm/cool colour washes
      const vg = ctx.createRadialGradient(W * 0.5, H * 0.48, H * 0.34, W * 0.5, H * 0.5, H * 0.86);
      vg.addColorStop(0, 'rgba(3,7,16,0)');
      vg.addColorStop(0.72, 'rgba(3,7,16,0.28)');
      vg.addColorStop(1, 'rgba(2,5,12,0.7)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);

      const top = ctx.createLinearGradient(0, 0, 0, 120);
      top.addColorStop(0, 'rgba(2,5,12,0.6)');
      top.addColorStop(1, 'rgba(2,5,12,0)');
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, W, 120);

      const bot = ctx.createLinearGradient(0, H, 0, H - 90);
      bot.addColorStop(0, 'rgba(2,5,12,0.5)');
      bot.addColorStop(1, 'rgba(2,5,12,0)');
      ctx.fillStyle = bot;
      ctx.fillRect(0, H - 90, W, 90);

      // slow atmospheric colour bloom
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const p = 0.5 + 0.5 * Math.sin(now * 0.0006);
      this.bakeGlow(ctx, 280, 170, 420, 'rgba(34,211,238,' + (0.025 + p * 0.02) + ')', 'rgba(34,211,238,0)');
      this.bakeGlow(ctx, 1290, 770, 400, 'rgba(251,146,60,' + (0.03 + (1 - p) * 0.02) + ')', 'rgba(251,146,60,0)');
      ctx.restore();
    }

    drawMotes(ctx, now) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const colors = {
        cyan: [120, 235, 255],
        gold: [255, 214, 130],
        white: [230, 242, 255],
        teal: [110, 245, 220]
      };
      for (const m of this.motes) {
        const far = m.layer === 0;
        // far motes drift with the deep cavern, near motes with the foreground
        const mx = m.x + this.par.x * (far ? 9 : -24);
        const my = m.y + this.par.y * (far ? 6 : -14);
        const tw = 0.55 + 0.45 * Math.sin(now * m.freq * 2.4 + m.phase);
        const a = m.alpha * tw * (far ? 0.55 : 0.72);
        const col = colors[m.color];
        const r = m.r * (far ? 1 : 1.45);
        const g = ctx.createRadialGradient(mx, my, 0, mx, my, r * 4);
        g.addColorStop(0, rgba(col[0], col[1], col[2], a));
        g.addColorStop(1, rgba(col[0], col[1], col[2], 0));
        ctx.fillStyle = g;
        ctx.fillRect(mx - r * 4, my - r * 4, r * 8, r * 8);
        ctx.fillStyle = rgba(col[0], col[1], col[2], Math.min(1, a * 1.6));
        ctx.beginPath();
        ctx.arc(mx, my, r * 0.55, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    drawParticles(ctx) {
      // non-additive first, additive second for glow consistency
      for (const pass of [0, 1]) {
        ctx.save();
        if (pass === 1) ctx.globalCompositeOperation = 'lighter';
        for (const p of this.particles) {
          const isAdd = !!p.additive;
          if ((pass === 0 && isAdd) || (pass === 1 && !isAdd)) continue;
          const t = 1 - p.life / p.max;
          const fade = Math.max(0, Math.min(1, p.life / (p.max * 0.55)));
          const alpha = p.fadeIn ? Math.min(1, t / p.fadeIn) * fade : fade;

          if (p.shape === 'ring') {
            const r = lerp(p.r0, p.r1, 1 - Math.pow(1 - t, 2));
            ctx.globalAlpha = alpha * (1 - t * 0.35);
            ctx.strokeStyle = p.color;
            ctx.lineWidth = Math.max(0.5, p.size * (1 - t * 0.7));
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, TAU);
            ctx.stroke();
            continue;
          }
          if (p.shape === 'smoke') {
            ctx.globalAlpha = alpha * 0.42;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (0.7 + t * 1.25), 0, TAU);
            ctx.fill();
            continue;
          }
          if (p.shape === 'spark') {
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = p.color;
            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(1, p.size * 0.55);
            const len = p.size * 1.7;
            const vx = p.vx;
            const vy = p.vy;
            const l = Math.hypot(vx, vy) || 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - (vx / l) * len, p.y - (vy / l) * len);
            ctx.stroke();
            continue;
          }
          if (p.shape === 'confetti') {
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
            ctx.restore();
            continue;
          }
          if (p.shape === 'shard') {
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.beginPath();
            ctx.moveTo(0, -p.size * 1.25);
            ctx.lineTo(p.size * 0.75, 0);
            ctx.lineTo(0, p.size * 1.25);
            ctx.lineTo(-p.size * 0.75, 0);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            continue;
          }
          // glowing dot
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.4, p.size * (0.45 + (1 - t) * 0.55)), 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawFloaters(ctx, dt, paused) {
      for (const f of this.floaters) {
        const t = 1 - f.life / f.max;
        const inT = Math.min(1, t / 0.14);
        const outT = Math.min(1, (1 - t) / 0.3);
        const alpha = Math.min(inT, outT);
        const pop = 0.86 + 0.2 * (1 - Math.pow(1 - inT, 3)) - (t > 0.85 ? (t - 0.85) * 0.6 : 0);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.translate(f.x, f.y);
        ctx.scale(pop, pop);
        ctx.font = '800 ' + f.size + 'px Manrope, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(4,9,20,0.82)';
        ctx.strokeText(f.text, 0, 0);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, 0, 0);
        ctx.restore();
      }
    }
  }

  function cxOf(tileX) {
    return tileX + TS / 2;
  }

  root.BD.Renderer = Renderer;
})(typeof globalThis !== 'undefined' ? globalThis : this);
