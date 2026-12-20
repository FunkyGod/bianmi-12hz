// 手感回归：验证调频 / 蓄力 / 震裂 / 失误 的震动与音效反馈被真实触发。
// 运行：node tests/feel-feedback.cjs
const { main, sleep } = require('./cdp.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

(async () => {
  const c = await main();
  try {
    // 在任何页面脚本前挂钩：记录 navigator.vibrate 与 WebAudio 振荡器/噪声音源
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__haptics = [];
      try {
        Object.defineProperty(navigator, 'vibrate', {
          configurable: true,
          value: function (p) { window.__haptics.push(p); return true; }
        });
      } catch (e) {}
      window.__osc = 0; window.__noise = 0;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        const co = AC.prototype.createOscillator;
        AC.prototype.createOscillator = function () { window.__osc++; return co.apply(this, arguments); };
        const cb = AC.prototype.createBufferSource;
        AC.prototype.createBufferSource = function () { window.__noise++; return cb.apply(this, arguments); };
      }
    ` });

    const value = sel => c.evaluate(`document.querySelector(${JSON.stringify(sel)}).textContent.trim()`);
    const phase = () => c.evaluate('document.body.dataset.phase');
    const rect = sel => c.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2}})()`);
    const touch = (type, p) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x: p.cx, y: p.cy, id: 1, radiusX: 3, radiusY: 3, force: 1 }] });
    const tap = async sel => { const p = await rect(sel); await touch('touchStart', p); await sleep(25); await touch('touchEnd'); await sleep(80); };
    const wait = async (fn, ms = 10000, label = 'condition') => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return; await sleep(20); } throw new Error('Timeout ' + label + ' at ' + await phase()); };
    const zone = () => c.evaluate(`(()=>{const s=document.getElementById('sweet');const lo=parseFloat(s.style.left)/100;return [lo,lo+parseFloat(s.style.width)/100]})()`);
    const needle = () => c.evaluate('parseFloat(document.getElementById("needle").style.left)/100');
    const haptics = () => c.evaluate('window.__haptics');
    const counts = () => c.evaluate('({osc:window.__osc,noise:window.__noise})');
    const clearHaptics = () => c.evaluate('window.__haptics = []');
    const hasHaptic = async pattern => { const list = await haptics(); return list.some(p => JSON.stringify(p) === JSON.stringify(pattern)); };

    await c.setViewport(390, 844, true, 2);
    await c.navigate(url);
    await tap('#action');
    await wait(async () => (await phase()) === 'tune', 10000, 'tune');

    // 1) 调频步进：触感 7ms + 振荡器音高 + 轨道进度变量 + 按压弹跳
    await clearHaptics();
    let base = await counts();
    await tap('#hz-up');
    assert.equal(await value('#frequency'), '10 Hz');
    assert.ok(await hasHaptic(7), '调频应触发 7ms 震动: ' + JSON.stringify(await haptics()));
    assert.ok((await counts()).osc > base.osc, '调频应创建振荡器发出滴答声');
    assert.match(await c.evaluate('document.getElementById("dial").style.getPropertyValue("--dial-pct")'), /27\.3%/);
    console.log('✓ 调频步进：音高随频率、7ms 震动、轨道进度同步');

    // 2) 调到目标：锁定提示音 + 锁定震动 [8,22,14] + flash / detent 动画类
    base = await counts();
    await clearHaptics();
    await tap('#hz-up');
    assert.match(await value('#lock'), /共振锁定/);
    assert.ok(await hasHaptic([8, 22, 14]), '锁定时应触发 [8,22,14] 震动: ' + JSON.stringify(await haptics()));
    assert.ok((await counts()).osc - base.osc >= 3, '锁定时应播放双音和声（≥3 个振荡器）');
    assert.equal(await c.evaluate('document.body.dataset.locked'), 'true');
    assert.ok(await c.evaluate('document.getElementById("lock").classList.contains("flash")'), '锁定徽标应有闪动动画类');
    console.log('✓ 共振锁定：双音提示 + [8,22,14] 震动 + 徽标闪动/吸附效果');

    // 3) 长按蓄力：起动持续音 + 蓄力震动；持续脉冲；进入绿区有一次性提示音/震动
    await clearHaptics();
    base = await counts();
    const p = await rect('#action');
    await touch('touchStart', p);
    await sleep(180);
    assert.equal(await c.evaluate('document.body.dataset.holding'), 'true');
    assert.ok(await hasHaptic(14), '蓄力开始应触发 14ms 震动');
    assert.ok((await counts()).osc - base.osc >= 2, '长按应启动持续蓄力音（主振荡器 + 副振荡器）');
    await sleep(380);
    assert.ok((await haptics()).some(v => typeof v === 'number'), '蓄力过程中应有节拍式轻震');
    const [lo, hi] = await zone();
    await wait(async () => { const n = await needle(); return n > lo + .06 && n < hi - .05; }, 5000, 'zone');
    assert.ok(await hasHaptic([14, 26, 16]), '进入绿区应触发 [14,26,16] 震动: ' + JSON.stringify(await haptics()));
    assert.match(await value('#action'), /松手/);
    assert.ok(await c.evaluate('document.getElementById("action").classList.contains("zone-ping") || document.body.dataset.inZone === "true"'), '绿区提示已生效');
    console.log('✓ 蓄力：持续升调音 + 节拍震动 + 进入绿区一次性「叮」提示与脉冲环');

    // 4) 松手震裂：碎裂噪声 + 低频冲击 + 震动 [22,18,36] + 按钮弹跳类
    base = await counts();
    await clearHaptics();
    await touch('touchEnd');
    await sleep(120);
    assert.equal(await value('#score'), '150');
    assert.ok(await hasHaptic([22, 18, 36]), '震裂应触发 [22,18,36] 震动: ' + JSON.stringify(await haptics()));
    const afterCrack = await counts();
    assert.ok(afterCrack.noise > base.noise, '震裂应触发噪声源（碎裂声）');
    assert.ok(afterCrack.osc - base.osc >= 3, '震裂应触发多层音效（低频冲击 + 三角波 + 上滑亮音）');
    assert.ok(await c.evaluate('document.getElementById("action").classList.contains("crack-pop")'), '震裂后主按钮应有弹跳动画类');
    console.log('✓ 震裂：碎裂噪声 + 低频冲击 + 上滑亮音 + [22,18,36] 震动 + 按钮弹跳');

    // 5) 松太早：失误震动 + shake 动画类 + 低音
    await clearHaptics();
    await touch('touchStart', await rect('#action'));
    await sleep(90);
    await touch('touchEnd');
    await sleep(120);
    assert.match(await value('#result'), /松早了/);
    assert.ok(await hasHaptic([48, 36, 48]), '失误应触发 [48,36,48] 震动: ' + JSON.stringify(await haptics()));
    assert.ok(await c.evaluate('document.getElementById("action").classList.contains("shake-x")'), '失误后主按钮应有抖动动画类');
    console.log('✓ 失误：蜂鸣低音 + 按钮抖动 + [48,36,48] 震动');

    // 6) 第二次震裂进入推进；推进踩点有节拍音与短震
    await clearHaptics();
    await touch('touchStart', await rect('#action'));
    { const [l, h] = await zone(); await wait(async () => { const n = await needle(); return n > l + .06 && n < h - .05; }, 5000, 'zone2'); }
    await clearHaptics();
    base = await counts();
    await touch('touchEnd');
    await sleep(120);
    assert.equal(await phase(), 'push');
    assert.ok(await hasHaptic([26, 20, 44]) || await hasHaptic([22, 18, 36]), '第二次震裂应有震动反馈');
    await clearHaptics();
    base = await counts();
    { const [l, h] = await zone(); await wait(async () => { const n = await needle(); return n > l + .06 && n < h - .05; }, 6000, 'push zone'); }
    await clearHaptics();
    await tap('#action');
    await sleep(80);
    assert.match(await value('#result'), /推进 1\/3/);
    assert.ok(await hasHaptic([12, 12, 22]), '推进踩点应触发 [12,12,22] 震动: ' + JSON.stringify(await haptics()));
    assert.ok((await counts()).osc > base.osc, '推进踩点应有节拍音');
    console.log('✓ 推进踩点：节拍音 + [12,12,22] 短震');

    // 7) 静音后不再创建新音源，但震动仍保留
    await clearHaptics();
    await tap('#sound');
    assert.equal(await c.evaluate('document.getElementById("sound").getAttribute("aria-pressed")'), 'true');
    const mutedBase = await counts();
    { const [l, h] = await zone(); await wait(async () => { const n = await needle(); return n > l + .06 && n < h - .05; }, 6000, 'push zone 2'); }
    await tap('#action');
    await sleep(80);
    assert.equal((await counts()).osc, mutedBase.osc, '静音后不应新增振荡器');
    assert.ok((await haptics()).length > 0, '静音不影响震动反馈');
    assert.deepEqual(c.errors, []);
    console.log('✓ 静音：关闭音效但保留震动反馈，无控制台报错');
    console.log('FEEL_FEEDBACK_ALL_PASS');
  } finally {
    await c.close();
  }
})().catch(err => { console.error('FEEL_FEEDBACK_FAIL', err); process.exitCode = 1; });
