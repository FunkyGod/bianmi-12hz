/* Original vector artwork for the clean manga UI. No static screenshot is used:
   every food position, crack, contraction and expression comes from game state.
   Human body structure is first specified in ANATOMY.md ("漫画场景" 一节) and drawn from it. */
window.ComicScene = (() => {
  const ink = '#604737', tau = Math.PI * 2;
  const C = {
    skin:'#ffdbb4', skinShade:'#f4c59b', hair:'#986647', hairHi:'#bb8760',
    shirt:'#fffdf4', shirtShade:'#ece8d7', mint:'#a9d8bf', mintDeep:'#7fbfa2',
    line:'#c9b79f', paper:'#fffbed', cream:'#fff0d6', rim:'#c5ac8a',
    cheek:'#f7b0a0', water:'#9ed8e2', mouth:'#c86f5c',
    lung:'#f7c4bd', lungLine:'#c58f88', liver:'#d98f7c', liverDeep:'#b97162',
    gall:'#b9d083', spleen:'#d9a3cc', pancreas:'#f5d089', pancreasLine:'#b08a4a',
    stomach:'#f9b2a8', stomachLine:'#604737', stomachDeep:'#e28680',
    small:'#ffc4a6', smallLine:'#d9937e', colon:'#f4a18b', colonLine:'#cf8571',
    rectum:'#f7a89d', heart:'#f5948e', heartLine:'#b86567', tube:'#f5a999'
  };

  /* ---------- 共享路径工具（与 game.js 的 600×480 消化坐标一致） ---------- */
  function along(path, t) {
    const target = Math.max(0, Math.min(1, t)) * path.total;
    const i = path.lengths.findIndex(length => length >= target);
    if (i <= 0) return path.points[0];
    const ratio = (target - path.lengths[i - 1]) / (path.lengths[i] - path.lengths[i - 1]);
    return path.points[i].map((value, k) => path.points[i - 1][k] + (value - path.points[i - 1][k]) * ratio);
  }
  function tangentAt(path, t) {
    const a = along(path, Math.max(0, t - .006));
    const b = along(path, Math.min(1, t + .006));
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  const tickCache = new WeakMap();
  function ticksFor(path, gap, from, to) {
    let map = tickCache.get(path);
    if (!map) { map = {}; tickCache.set(path, map); }
    const key = gap + ':' + from + ':' + to;
    if (!map[key]) {
      const list = [];
      for (let d = from * path.total; d < to * path.total; d += gap) {
        const t = d / path.total;
        const [x, y] = along(path, t);
        list.push({ x, y, ang: tangentAt(path, t) });
      }
      map[key] = list;
    }
    return map[key];
  }

  /* ---------- 静态造型（Path2D 缓存） ---------- */
  const P = {
    // 场景外壳：600×640
    window: new Path2D('M 300 181 C 254 181 216 194 198 223 C 186 245 182 280 182 338 L 182 390 C 182 438 220 468 300 476 C 380 468 418 438 418 390 L 418 338 C 418 280 414 245 402 223 C 384 194 346 181 300 181 Z'),
    windowInner: new Path2D('M 300 189 C 258 189 223 200 206 227 C 195 247 191 281 191 338 L 191 389 C 191 432 225 459 300 467 C 375 459 409 432 409 389 L 409 338 C 409 281 405 247 394 227 C 377 200 342 189 300 189 Z'),
    shirt: new Path2D('M 262 157 C 224 159 196 170 180 190 C 166 208 158 238 156 276 L 152 352 C 150 396 156 430 172 452 C 208 472 252 480 300 480 C 348 480 392 472 428 452 C 444 430 450 396 448 352 L 444 276 C 442 238 434 208 420 190 C 404 170 376 159 338 157 Z'),
    sleeveL: new Path2D('M 196 166 C 168 170 140 186 120 212 C 110 226 104 244 104 262 C 118 274 140 276 156 266 C 172 240 190 208 208 184 Z'),
    collarL: new Path2D('M 266 160 C 276 176 284 184 300 187 L 300 170 C 288 163 276 160 266 160 Z'),
    hair: new Path2D('M 233 96 C 226 74 232 52 246 42 L 240 22 L 262 28 L 270 8 L 286 22 L 304 6 L 314 22 L 338 12 L 342 32 C 362 38 374 58 369 96 C 364 82 356 74 348 70 C 344 82 334 86 326 73 C 318 88 304 88 296 73 C 286 88 272 86 264 72 C 254 82 244 90 233 96 Z'),
    face: new Path2D('M 300 20 C 342 20 368 48 368 90 C 368 128 338 158 300 158 C 262 158 232 128 232 90 C 232 48 258 20 300 20 Z'),
    // 器官：600×480 消化坐标系
    lungL: new Path2D('M 296 152 C 288 136 256 134 242 156 C 230 176 231 204 240 220 C 249 233 274 231 286 218 C 295 206 298 184 298 164 Z'),
    liver: new Path2D('M 232 176 C 246 162 286 162 304 174 C 314 182 308 200 299 209 C 288 222 266 229 250 221 C 236 213 226 195 232 176 Z'),
    stomach: new Path2D('M 314 173 C 325 161 347 161 355 175 C 366 190 361 212 347 222 C 334 231 316 228 306 219 C 303 214 309 210 316 209 C 327 205 330 195 324 185 C 320 180 317 176 314 173 Z'),
    heart: new Path2D('M 0 4 C -2 -6 -14 -8 -14 2 C -14 10 -4 15 0 20 C 4 15 14 10 14 2 C 14 -8 2 -6 0 4 Z'),
    liverSmallLobe: new Path2D('M 252 168 C 268 158 292 158 306 170 C 302 176 292 180 280 180 C 268 180 258 176 252 168 Z'),
    shortsL: new Path2D('M 170 428 C 160 448 160 470 168 488 C 168 506 180 518 202 520 L 244 520 C 258 518 264 500 258 480 C 254 462 256 444 260 430 Z'),
    slipperL: new Path2D('M 140 598 C 140 578 168 570 194 578 C 214 584 232 590 238 602 C 240 616 222 624 192 624 C 160 624 140 614 140 598 Z'),
    // 场景道具
    pot: new Path2D('M 512 122 C 506 122 504 130 506 140 L 510 156 L 550 156 L 554 140 C 556 130 554 122 548 122 Z'),
    glass: new Path2D('M 47 449 L 84 449 L 79 490 L 52 490 Z')
  };
  const shade = (hex, alpha) => hex + Math.round(alpha * 255).toString(16).padStart(2, '0');

  function draw(ctx, s, env) {
    const { time, reduceMotion, paths, position, zone, hz, particles } = env;
    const moving = !reduceMotion;
    const held = s.held !== null;
    const inZone = s.marker >= zone[0] && s.marker <= zone[1];
    const on = ['tune','push','exit'].includes(s.phase);
    const clock = moving ? time : 0;
    const wobble = moving && held ? Math.sin(time * 35) * s.marker * 1.8 : 0;
    const mouth = s.phase === 'done' ? 'happy' : held ? 'effort' : s.phase === 'digest' ? 'eat' : 'puff';
    const stressed = s.pressure > 50 || held;
    const sheet = (path2d, fill, width = 2.6, color = ink) => {
      if (fill) { ctx.fillStyle = fill; ctx.fill(path2d); }
      if (width) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke(path2d); }
    };
    const oval = (x, y, rx, ry, fill, width = 0, color = ink) => {
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, tau);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (width) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); }
    };
    const box = (x, y, w, h, r, fill, width = 2.5, color = ink) => {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (width) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke(); }
    };
    const line = (points, color = ink, width = 3) => {
      ctx.beginPath();
      points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    };
    const arc = (x, y, r, a0, a1, color = ink, width = 2.5) => {
      ctx.beginPath(); ctx.arc(x, y, r, a0, a1);
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke();
    };
    const text = (value, x, y, size = 16, color = ink, align = 'center') => {
      ctx.font = `850 ${size}px "Microsoft YaHei", system-ui, sans-serif`;
      ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(value, x, y);
    };
    const limb = (points, width, fill) => { line(points, ink, width + 6); line(points, fill, width); };
    const tube = (path, width, fill, outline = ink) => {
      line(path.points, outline, width + 4.6);
      line(path.points, fill, width);
      ctx.save(); ctx.translate(-1.2, -1.4);
      line(path.points, '#fff7e878', Math.max(2, width * .24));
      ctx.restore();
    };
    const sparkle = (x, y, scale = 1) => {
      line([[x - 5 * scale, y], [x + 5 * scale, y]], '#d8a24b', 2);
      line([[x, y - 5 * scale], [x, y + 5 * scale]], '#d8a24b', 2);
    };
    const mirrorDraw = fn => {
      ctx.save(); ctx.translate(300, 0); ctx.scale(-1, 1); ctx.translate(-300, 0); fn(); ctx.restore();
    };

    /* ---------- 小怪物（硬结） ---------- */
    const monster = (x, y, r, cracks = 0, small = false) => {
      ctx.save(); ctx.translate(x, y);
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = i * tau / 12, rr = r * (i % 2 ? .92 : 1);
        i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = '#d8a963'; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();
      oval(-r * .28, -r * .02, r * .08, r * .11, ink); oval(r * .28, -r * .02, r * .08, r * .11, ink);
      line([[-r * .44, -r * .28], [-r * .17, -r * .35]], ink, 2);
      line([[r * .17, -r * .35], [r * .44, -r * .28]], ink, 2);
      ctx.beginPath(); ctx.arc(0, r * .32, r * .16, 0, Math.PI);
      ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke();
      if (cracks) line([[-r * .05, -r * .9], [r * .18, -r * .55], [-r * .02, -r * .3], [r * .14, -r * .12]], '#9a6f39', 2.5);
      if (cracks > 1) line([[r * .85, r * .26], [r * .48, r * .24], [r * .32, r * .53]], '#9a6f39', 2.5);
      if (!small) { oval(-r * .64, r * .2, r * .13, r * .07, '#e7a078'); oval(r * .64, r * .2, r * .13, r * .07, '#e7a078'); }
      ctx.restore();
    };

    /* ================= 背景：清爽的房间 ================= */
    ctx.clearRect(0, 0, 600, 640);
    ctx.fillStyle = '#e6f4e9'; ctx.fillRect(0, 0, 600, 640);
    ctx.fillStyle = '#d5eadb'; ctx.fillRect(0, 486, 600, 154);
    for (let x = 0; x <= 600; x += 75) line([[x, 486], [x - 26, 640]], '#c3ddca', 1);
    for (let y = 486; y < 640; y += 51) line([[0, y], [600, y]], '#c3ddca', 1);
    // 左上窗户
    box(18, 62, 96, 122, 12, '#fff9df', 2, '#aec8ab');
    box(26, 69, 80, 108, 7, '#d9f2f0', 0);
    line([[66, 70], [66, 176]], '#fffdf1', 4); line([[27, 124], [105, 124]], '#fffdf1', 4);
    oval(45, 99, 17, 9, '#fffefa'); oval(67, 97, 17, 12, '#fffefa');
    // 右上搁板与盆栽
    box(480, 158, 105, 10, 4, '#e9c9a0', 2);
    sheet(P.pot, '#bfe3d6', 2, '#779883');
    line([[529, 122], [531, 84]], '#72946b', 3);
    oval(520, 94, 13, 7, '#a2c17f', 1, '#72946b'); oval(542, 90, 12, 7, '#b3ce89', 1, '#72946b');
    // 地面投影
    oval(300, 617, 176, 15, '#a9c9b455');

    /* ================= 马桶（在人物身后） ================= */
    box(252, 590, 96, 26, 12, '#eef1e6', 3);
    ctx.beginPath(); ctx.moveTo(218, 508); ctx.quadraticCurveTo(228, 596, 300, 604);
    ctx.quadraticCurveTo(372, 596, 382, 508); ctx.closePath();
    ctx.fillStyle = '#fdf9e9'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
    oval(300, 502, 120, 32, '#fffdf4', 3);
    oval(300, 501, 90, 17, s.phase === 'done' ? '#a4dbdf' : '#dfe7db', 2);
    oval(281, 498, 26, 5, '#ffffff70');

    /* ================= 短裤、腿、拖鞋 ================= */
    sheet(P.shortsL, C.mint, 3); mirrorDraw(() => sheet(P.shortsL, C.mint, 3));
    line([[262, 486], [260, 510]], C.mintDeep, 2); line([[338, 486], [340, 510]], C.mintDeep, 2);
    // 大腿 + 小腿（圆润的橡胶管四肢）
    limb([[206, 500], [200, 546], [200, 574]], 58, C.skin);
    limb([[394, 500], [400, 546], [400, 574]], 58, C.skin);
    // 膝窝线
    arc(184, 548, 12, -1.2, .4, C.skinShade, 2.4); arc(416, 548, 12, Math.PI - .4, Math.PI + 1.2, C.skinShade, 2.4);
    // 拖鞋
    sheet(P.slipperL, '#fff3d2', 3); mirrorDraw(() => sheet(P.slipperL, '#fff3d2', 3));
    oval(196, 592, 38, 15, C.skin, 2.4); oval(404, 592, 38, 15, C.skin, 2.4);
    ctx.beginPath(); ctx.moveTo(152, 594); ctx.quadraticCurveTo(190, 562, 236, 592);
    ctx.strokeStyle = C.mint, ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(364, 592); ctx.quadraticCurveTo(410, 562, 448, 594);
    ctx.strokeStyle = C.mint, ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();

    /* ================= 手臂（从袖口伸出、屈肘握拳的加油姿势） ================= */
    const arm = () => {
      limb([[142, 246], [108, 290], [80, 330]], 34, C.skin);
      limb([[80, 330], [64, 298], [56, 268]], 28, C.skin);
      arc(68, 336, 11, -.3, 1.1, C.skinShade, 2.6);
      arc(72, 322, 12, 1.6, 3.0, C.skinShade, 2.4);
      // 握拳
      oval(52, 236, 23, 26, C.skin, 3);
      oval(31, 244, 8.5, 11.5, C.skin, 2.6);
      arc(52, 240, 13, .25, 1.35, C.skinShade, 2.4);
      line([[58, 249], [71, 247]], C.skinShade, 2.2);
      line([[56, 257], [68, 255]], C.skinShade, 2.2);
    };
    arm();
    mirrorDraw(arm);

    /* ================= 脖颈与头部 ================= */
    box(276, 142, 48, 44, 18, C.skin, 2.6);
    oval(300, 158, 20, 7, C.skinShade);
    ctx.save();
    ctx.translate(wobble, held && moving ? -s.marker * 2 : 0);
    // 耳朵
    oval(233, 96, 14, 19, C.skin, 2.8); oval(367, 96, 14, 19, C.skin, 2.8);
    arc(230, 96, 7, -.8, .8, C.skinShade, 2.2); arc(370, 96, 7, Math.PI - .8, Math.PI + .8, C.skinShade, 2.2);
    // 脸
    sheet(P.face, C.skin, 3);
    // 腮红
    oval(258, 118, 12, 6, C.cheek); oval(342, 118, 12, 6, C.cheek);
    // 头发
    sheet(P.hair, C.hair, 3);
    line([[262, 38], [286, 32]], C.hairHi, 4); line([[320, 34], [344, 44]], C.hairHi, 4); line([[300, 22], [306, 30]], C.hairHi, 3);
    // 五官
    if (mouth === 'happy') {
      arc(276, 98, 8, Math.PI, 0, ink, 3); arc(324, 98, 8, Math.PI, 0, ink, 3);
      ctx.beginPath(); ctx.moveTo(286, 116); ctx.quadraticCurveTo(300, 142, 314, 116); ctx.closePath();
      ctx.fillStyle = C.mouth; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.6; ctx.stroke();
      arc(300, 124, 7, .15 * Math.PI, .85 * Math.PI, '#ef9a96', 4);
    } else {
      if (mouth === 'effort') {
        line([[265, 92], [276, 97], [265, 103]], ink, 3.2); line([[335, 92], [324, 97], [335, 103]], ink, 3.2);
        line([[258, 82], [280, 88]], ink, 3); line([[342, 82], [320, 88]], ink, 3);
      } else {
        oval(276, 96, 7.5, 9.5, '#fffdf6', 2.2, ink); oval(324, 96, 7.5, 9.5, '#fffdf6', 2.2, ink);
        const look = held ? 1 : 0;
        oval(277 + look, 97, 3.8, 5, ink); oval(325 + look, 97, 3.8, 5, ink);
        oval(275 + look, 95, 1.3, 1.6, '#ffffff'); oval(323 + look, 95, 1.3, 1.6, '#ffffff');
        line([[263, 80], [283, 84]], ink, 3); line([[337, 80], [317, 84]], ink, 3);
      }
      if (mouth === 'eat') oval(300, 122, 7.5, 10, '#b96b59', 2.4);
      else {
        ctx.beginPath(); ctx.moveTo(288, 122); ctx.quadraticCurveTo(294, 112, 300, 122); ctx.quadraticCurveTo(306, 112, 312, 122);
        ctx.strokeStyle = ink; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
      }
    }
    if (stressed) {
      ctx.beginPath(); ctx.moveTo(356, 88); ctx.quadraticCurveTo(343, 112, 356, 112); ctx.quadraticCurveTo(369, 112, 356, 88);
      ctx.fillStyle = '#a6d9e3'; ctx.fill(); ctx.strokeStyle = '#7aa9b4'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.restore();

    /* ================= 上衣（白衬衫 + 袖子 + 领子） ================= */
    sheet(P.shirt, C.shirt, 3);
    // 衣服侧影与褶皱
    line([[168, 300], [166, 380], [176, 432]], C.shirtShade, 3);
    line([[432, 300], [434, 380], [424, 432]], C.shirtShade, 3);
    line([[196, 438], [218, 452]], C.shirtShade, 2.4); line([[404, 438], [382, 452]], C.shirtShade, 2.4);
    // 短袖（左右）
    sheet(P.sleeveL, C.shirt, 3);
    arc(128, 256, 30, .15, 1.15, C.shirtShade, 2.6);
    mirrorDraw(() => { sheet(P.sleeveL, C.shirt, 3); arc(128, 256, 30, .15, 1.15, C.shirtShade, 2.6); });
    // 领口
    sheet(P.collarL, C.shirt, 2.8);
    mirrorDraw(() => sheet(P.collarL, C.shirt, 2.8));
    line([[300, 187], [300, 196]], C.line, 2.4);

    /* ================= 腹部透视窗（完整消化系统） ================= */
    // 喉部到食管入口的连接小段（在衬衫之上、透视窗之外）
    line([[302, 148], [302, 164], [303, 186]], ink, 15);
    line([[302, 148], [302, 164], [303, 186]], C.tube, 10.5);
    line([[299, 152], [299, 170], [300, 184]], '#ffd7cf', 3);

    // 透视窗：奶油底 + 薄荷描边 + 取景角标
    ctx.save();
    sheet(P.window, C.cream, 3.2, '#7f9f8a');
    ctx.save();
    ctx.clip(P.window);
    ctx.fillStyle = '#ffefdc'; ctx.fillRect(170, 176, 260, 310);
    ctx.fillStyle = '#fff6e8'; ctx.fillRect(176, 182, 248, 300);

    // —— 体内坐标：与 game.js 的 600×480 消化坐标系一致（x：×1.43，y：+35）——
    ctx.save();
    ctx.translate(300, 35); ctx.scale(1.43, 1); ctx.translate(-300, 0);

    // 1. 双肺（浅粉，带支气管分支）
    const lung = () => {
      sheet(P.lungL, C.lung, 2.2, C.lungLine);
      line([[293, 164], [276, 172], [260, 184]], C.lungLine, 2.2);
      line([[276, 172], [268, 190], [258, 200]], C.lungLine, 2);
      line([[271, 176], [256, 168], [244, 168]], C.lungLine, 1.8);
    };
    ctx.save(); ctx.globalAlpha = .92; lung(); ctx.restore();
    ctx.save(); ctx.globalAlpha = .92; ctx.translate(600, 0); ctx.scale(-1, 1); lung(); ctx.restore();
    // 2. 气管与支气管（安静的后景）
    line([[294, 104], [294, 128], [294, 148], [295, 158]], '#b98a82', 11);
    line([[294, 104], [294, 128], [294, 148], [295, 158]], '#f3c7c0', 7.6);
    for (let y = 112; y < 156; y += 7) line([[291, y], [297, y]], '#c9938c', 1.6);
    line([[294, 157], [284, 168], [266, 177], [250, 180]], '#c9938c', 5.6);
    line([[294, 157], [284, 168], [266, 177], [250, 180]], '#f3c7c0', 3);
    line([[295, 157], [308, 168], [328, 176], [350, 180]], '#c9938c', 5.6);
    line([[295, 157], [308, 168], [328, 176], [350, 180]], '#f3c7c0', 3);
    // 3. 心脏
    ctx.save(); ctx.translate(326, 153); ctx.scale(.62 * (moving ? 1 + Math.sin(time * 5) * .04 : 1), .62 * (moving ? 1 + Math.sin(time * 5) * .04 : 1));
    line([[1, -5], [0, -14], [7, -18], [13, -15]], C.heartLine, 8);
    line([[1, -5], [0, -14], [7, -18], [13, -15]], C.heart, 5);
    sheet(P.heart, C.heart, 2.8, C.heartLine);
    oval(-5, 2, 3.6, 5.2, '#ffd1c6', 0);
    ctx.restore();
    // 4. 膈肌
    ctx.beginPath(); ctx.moveTo(232, 232); ctx.quadraticCurveTo(300, 210, 368, 232);
    ctx.strokeStyle = '#e0b9a0'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);

    // 5. 肝脏（左右叶 + 镰状韧带 + 高光）、胆囊
    sheet(P.liver, C.liver, 2.4);
    ctx.save(); ctx.clip(P.liver);
    oval(254, 184, 20, 8, '#f7c3b0', 0); oval(292, 196, 12, 20, C.liverDeep, 0);
    ctx.restore();
    line([[274, 166], [280, 194], [288, 216]], C.liverDeep, 2.2);
    oval(285, 224, 6.2, 9, C.gall, 2, '#7e9a55');
    // 6. 脾脏（胃底后外方）
    oval(365, 203, 8, 13, C.spleen, 2, '#a5749c');
    // 7. 胰腺（胃后下方）
    const panc = [[300, 247], [316, 250], [334, 247], [349, 242], [358, 236]];
    line(panc, C.pancreasLine, 11);
    line(panc, C.pancreas, 7.4);
    for (let i = 0; i < 5; i++) { const px = 312 + i * 9; line([[px, 243 + (i > 2 ? -1 : 0)], [px + 1, 250 + (i > 2 ? -2 : 0)]], '#d9ad63', 1.4); }

    // 8. 食管（共享路径，自贲门入胃）
    tube(paths.esophagus, 9.6, C.tube);

    // 9. 直肠（共享路径）：先画，再由结肠末端圆帽衔接
    tube(paths.rectum, 15.5, C.rectum);
    oval(302, 403, 9.4, 11.6, C.rectum, 0);
    oval(302, 421, 5.6, 3, '#d77f86', 1.8);
    oval(298, 400, 2.4, 7, '#ffc9c0', 0);

    // 10. 小肠（共享路径 + 环状襞刻痕）
    tube(paths.small, 10.4, C.small);
    for (const tk of ticksFor(paths.small, 9.4, .07, .96)) {
      const nx = -Math.sin(tk.ang), ny = Math.cos(tk.ang), tx = Math.cos(tk.ang), ty = Math.sin(tk.ang);
      ctx.beginPath();
      ctx.moveTo(tk.x + nx * 4.6, tk.y + ny * 4.6);
      ctx.quadraticCurveTo(tk.x + tx * 1.8, tk.y + ty * 1.8, tk.x - nx * 3.2, tk.y - ny * 3.2);
      ctx.strokeStyle = C.smallLine; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.stroke();
    }

    // 11. 大肠（共享路径：盲肠 → 升 → 横 → 降 → 乙状结肠）
    // 阑尾
    line([[238, 360], [231, 367], [227, 375], [231, 381]], ink, 8.4);
    line([[238, 360], [231, 367], [227, 375], [231, 381]], '#f0a094', 4.6);
    oval(238, 350, 14, 12.6, C.colon, 2.6);
    tube(paths.colon, 20, C.colon);
    // 结肠袋：沿路径每 ~13px 画一道弧形皱襞
    for (const tk of ticksFor(paths.colon, 12.5, .06, .95)) {
      if (tk.y > 372) continue;
      const nx = -Math.sin(tk.ang), ny = Math.cos(tk.ang), tx = Math.cos(tk.ang), ty = Math.sin(tk.ang);
      ctx.beginPath();
      ctx.moveTo(tk.x + nx * 8.6, tk.y + ny * 8.6);
      ctx.quadraticCurveTo(tk.x + tx * 5.2, tk.y + ty * 5.2, tk.x - nx * 8.6, tk.y - ny * 8.6);
      ctx.strokeStyle = C.colonLine; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke();
    }
    // 贲门/幽门小环
    oval(311, 221, 3.2, 4.6, C.stomachDeep, 0);

    // 12. 胃（最前层，可爱表情）
    sheet(P.stomach, C.stomach, 2.4);
    ctx.save(); ctx.clip(P.stomach);
    oval(336, 181, 7, 10, '#ffd9cf', 0);
    ctx.restore();
    oval(332, 196, 2.2, 2.8, ink); oval(346, 195, 2.2, 2.8, ink);
    arc(340, 204, 5.2, .12 * Math.PI, .88 * Math.PI, ink, 1.8);
    oval(321, 204, 4.4, 2.4, '#f2979a'); oval(355, 201, 4, 2.2, '#f2979a');

    // 13. 硬结（怪物）与目标圈、推进进度点
    if (s.phase === 'push') {
      const [px, py] = position;
      oval(px, py, 28 + (inZone && moving ? Math.sin(clock * 12) * 2 : 0), 24, null, 2.5, inZone ? '#42a579' : '#9dc0a0');
      for (let i = 0; i < s.file.pushes; i++) oval(280 + i * 12, 363, 3.5, 3.5, i < s.progress ? '#36a176' : '#ddc7a5', 1, '#baa17c');
    }
    if (s.phase !== 'feed' && !(s.phase === 'done' && s.age > .46)) {
      const [px, py] = position;
      if (s.phase === 'digest' && s.age < 2.05) {
        text(s.file.icon, px, py + 7, 22);
      } else {
        const progress = s.phase === 'digest' ? Math.min(1, (s.age - 2.05) / 3.95) : 1;
        const r = 8 + progress * 8;
        if (s.phase === 'done' && moving) {
          const a = s.age * 2.4;
          if (a < 1) { ctx.save(); ctx.translate(301 + a * 86, 418 - Math.sin(a * Math.PI) * 40); ctx.rotate(a * 3); monster(0, 0, r, s.cracks); ctx.restore(); }
        } else {
          monster(px + wobble, py, r, s.cracks);
          if (on) {
            const matched = s.phase !== 'tune' || hz === s.hz;
            const glow = held && moving ? 2 + s.marker * 8 : 0;
            oval(px, py, r + 9 + glow, r + 9 + glow, null, inZone && held ? 3 : 2, matched ? '#43ad80' : '#d8a45f');
            for (let a = 0; a < 4; a++) {
              const angle = a * Math.PI / 2;
              line([[px + Math.cos(angle) * (r + 6), py + Math.sin(angle) * (r + 6)], [px + Math.cos(angle) * (r + 14), py + Math.sin(angle) * (r + 14)]], matched ? '#43ad80' : '#d8a45f', 3);
            }
          }
        }
      }
    }
    if (held && moving) {
      for (let i = 0; i < 5; i++) {
        const [x, y] = along(paths.colon, (i + 1) / 6.6);
        oval(x, y, 13, 9, null, 1.5, '#67b39166');
      }
    }
    for (const p of particles) oval(p.x, p.y, 2.2, 2.2, p.color, 0);
    ctx.restore(); // 器官坐标结束

    ctx.restore(); // 窗口裁剪结束

    // 窗口描边与取景角标
    sheet(P.window, null, 3.4, '#7f9f8a');
    sheet(P.windowInner, null, 1.6, '#ffffffcc');
    for (const [bx, by, sx, sy] of [[208, 207, 1, 1], [392, 207, -1, 1], [196, 444, 1, -1], [404, 444, -1, -1]]) {
      line([[bx + sx * 14, by], [bx, by], [bx, by + sy * 14]], '#a7c3b1', 2.4);
    }
    ctx.restore();

    /* ================= 房间小道具：地面音箱、小桌与玻璃杯 ================= */
    const speaker = (x, dir) => {
      ctx.save(); ctx.translate(x, 606); ctx.scale(dir, 1);
      box(-28, -22, 56, 40, 12, '#ffe3a2', 2.6);
      oval(-8, 0, 13, 13, '#f8cb72', 2); oval(-8, 0, 6, 6, '#fff3cd', 1.6);
      oval(16, -6, 4.5, 4.5, '#fff3cd', 1.4); oval(16, 7, 4.5, 4.5, '#fff3cd', 1.4);
      if (on) for (let i = 0; i < 2; i++) arc(30, 0, 9 + i * 7, -.85, .85, hz === s.hz ? '#69b890' : '#b4c6a3', 2.6);
      ctx.restore();
    };
    speaker(54, 1);
    speaker(500, -1);
    box(30, 492, 66, 8, 3, '#e0c39d', 2); line([[63, 500], [63, 574]], '#acbfa8', 4);
    oval(63, 576, 26, 6, '#c8ddcb', 2);
    sheet(P.glass, '#f7fef9', 2);
    ctx.beginPath(); ctx.moveTo(45, 464); ctx.lineTo(78, 464); ctx.lineTo(75, 487); ctx.lineTo(48, 487); ctx.closePath();
    ctx.fillStyle = C.water; ctx.fill();
    sparkle(82, 438, .8);

    /* ================= 局部观察窗 ================= */
    if (on) {
      const [cx, cy] = position;
      const sx = 300 + (cx - 300) * 1.43, sy = cy + 35;
      line([[Math.min(sx, 454), Math.min(sy, 470)], [458, 466]], '#94b99c', 1.5);
      box(434, 463, 143, 113, 17, '#fffbed', 2);
      text(s.phase === 'push' ? `推进 ${s.progress}/${s.file.pushes}` : s.phase === 'exit' ? '出口就在前方' : '硬结观察', 505, 482, 12, '#69836b');
      box(446, 493, 119, 68, 19, '#fce7d1', 1.5, '#d3b599');
      line([[449, 507], [476, 512], [505, 507], [532, 512], [561, 507]], '#f1b2a0', 9);
      line([[449, 548], [476, 543], [505, 548], [532, 543], [561, 548]], '#f1b2a0', 9);
      monster(505 + wobble, 529, 20, s.cracks, true);
      text('›', 458 + (held ? s.marker * 7 : 0), 535, 27, '#56a57a');
      text('‹', 550 - (held ? s.marker * 7 : 0), 535, 27, '#56a57a');
    }
    if (s.phase === 'digest') {
      const name = s.age < .85 ? '食管' : s.age < 2.05 ? '胃' : s.age < 3.55 ? '小肠' : '大肠';
      box(437, 491, 132, 58, 14, '#fffbed', 2); text('食物旅行中', 503, 513, 12, '#7c9a7b'); text(`到${name}啦`, 503, 536, 16);
    }
    if (s.phase === 'tune') {
      box(426, 398, 134, 30, 9, '#eef8de', 1.5, '#6eaa82');
      text(`${hz === s.hz ? '✓' : '目标'} ${s.hz} Hz`, 493, 414, 15, '#398664');
    }
    if (s.phase === 'done') {
      ctx.save(); ctx.translate(466, 228); ctx.rotate(-.07);
      box(-48, -17, 96, 34, 14, '#eef9e2', 2.2, '#56a57a');
      text('通畅啦！', 0, 1, 18, '#2f8b68');
      ctx.restore();
      if (moving) for (let i = 0; i < 9; i++) {
        const a = i * tau / 9, r = 26 + s.age * 46;
        oval(300 + Math.cos(a) * r, 516 + Math.sin(a) * r * .22, 3, 4, i % 2 ? '#f0c76c' : '#90ccbf');
      }
      sparkle(167, 130, 1.3); sparkle(439, 133, 1); sparkle(388, 330, 1.1); sparkle(205, 356, .9);
    }
  }
  return { draw };
})();
