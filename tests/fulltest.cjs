// 12Hz · 便秘现场 —— 全流程自动化测试（桌面完整通关 + 异常分支 + 键盘 + 手机触摸）
// 运行：node tests/fulltest.cjs
const { main, sleep } = require('./cdp.cjs');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const SHOTS = path.resolve(__dirname, '..', 'screenshots');
const GAME_URL = pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;

(async () => {
  const c = await main();
  const log = [];
  let stepNo = 0;
  const step = (msg) => { stepNo++; log.push(`步骤 ${stepNo}: ${msg}`); console.log(`[步骤 ${stepNo}] ${msg}`); };
  try {
    const rect = async (sel) => c.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});const r=el.getBoundingClientRect();return {x:r.left,y:r.top,width:r.width,height:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2,bottom:r.bottom,right:r.right}})()`);
    const mouse = (type, x, y) => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, pointerType: 'mouse' });
    const clickAt = async (p) => { await mouse('mouseMoved', p.cx ?? p.x, p.cy ?? p.y); await mouse('mousePressed', p.cx ?? p.x, p.cy ?? p.y); await mouse('mouseReleased', p.cx ?? p.x, p.cy ?? p.y); await sleep(40); };
    const click = async (sel) => clickAt(await rect(sel));
    const press = async (sel) => { const p = await rect(sel); await mouse('mouseMoved', p.cx, p.cy); await mouse('mousePressed', p.cx, p.cy); };
    const release = async () => c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse', x: 5, y: 5 });
    const touch = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    const key = async (code, key) => { await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key }); };
    const dialTo = async (hz) => c.evaluate(`(()=>{const d=document.getElementById('dial');d.value='${hz}';d.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const txt = async (sel) => c.evaluate(`document.querySelector(${JSON.stringify(sel)}).textContent.trim()`);
    const phase = async () => txt('#phase-label');
    const needle = async () => c.evaluate(`(parseFloat(document.getElementById('needle').style.left)||0)/100`);
    const zone = async () => c.evaluate(`(()=>{const s=document.getElementById('sweet');const l=parseFloat(s.style.left)||0;const w=parseFloat(s.style.width)||0;return [l/100,(l+w)/100]})()`);
    const targetHz = async () => { const m = (await txt('#instructions')).match(/(\d+)\s*Hz/); return m ? Number(m[1]) : null; };
    const waitFor = async (fn, timeout = 12000, label = '') => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { if (await fn()) return true; await sleep(25); } throw new Error('waitFor 超时: ' + label + ' phase=' + await phase()); };
    const reportOpen = async () => c.evaluate(`!document.getElementById('report').hidden`);
    const shot = async (name) => { await c.shot(SHOTS + '/' + name); console.log('  📸', name); };
    const canvasShot = async (name) => { const r = await rect('#body'); await c.shot(SHOTS + '/' + name, { x:r.x, y:r.y, width:r.width, height:r.height, scale: 1.45 }); console.log('  📸', name); };
    const moveToZone = async (marginLo = .05, hiMargin = .03, timeout = 7000) => {
      const [lo, hi] = await zone();
      await waitFor(async () => { const n = await needle(); return n > lo + marginLo && n < hi - hiMargin; }, timeout, 'zone');
    };
    const pushBeat = async () => {
      const [lo, hi] = await zone();
      await waitFor(async () => { const n = await needle(); return n > lo + .03 && n < Math.min(lo + .09, hi - .04); }, 8000, 'push beat');
      await click('#action');
      await sleep(70);
    };

    /* ================= 桌面端 1280×900：完整三步流程 ================= */
    await c.setViewport(1280, 900, false, 1);
    await c.navigate(GAME_URL);
    await c.evaluate(`localStorage.clear()`);
    await c.navigate(GAME_URL);
    await sleep(500);

    step('初始界面：新人体结构图谱（喂食前）');
    assert.equal(await phase(), '进食');
    assert.equal(await txt('#case-name'), '冰美式泡面');
    assert.match(await txt('#organ'), /等待进食/);
    await shot('01-anatomy-overview.png');
    await canvasShot('02-anatomy-canvas-closeup.png');

    step('帮助面板 / 音效开关 / 键盘 H 与 Esc');
    await click('#help-toggle'); await sleep(260);
    assert.equal(await c.evaluate(`document.getElementById('help-panel').hidden`), false);
    await click('#help-close'); await sleep(120);
    assert.equal(await c.evaluate(`document.getElementById('help-panel').hidden`), true);
    const sb = await txt('#sound'); await click('#sound'); const sa = await txt('#sound'); assert.notEqual(sb, sa); await click('#sound'); assert.equal(await txt('#sound'), sb);

    step('喂食 → 消化：食物经食管进入胃（约 1.2s）');
    await click('#action');
    assert.equal(await phase(), '消化');
    await sleep(1250);
    assert.match(await txt('#organ'), /胃|食管/);
    await canvasShot('03-digest-stomach.png');

    step('消化进入小肠（约 2.5s）：盘曲小肠 + 02 小肠高亮');
    await sleep(1250);
    assert.match(await txt('#organ'), /小肠/);
    await canvasShot('04-digest-small-intestine.png');

    step('消化进入大肠（约 4.4s）：失水变硬 + 03 大肠高亮');
    await sleep(1900);
    assert.match(await txt('#organ'), /大肠/);
    await canvasShot('05-digest-colon.png');
    await waitFor(async () => (await phase()) === '硬结', 4000, '进入硬结');

    step('硬结阶段：调频器锁定 12 Hz（步进按钮 + 键盘方向键）');
    await click('#hz-up'); await click('#hz-up');
    assert.match(await txt('#frequency'), /12 Hz/);
    assert.match(await txt('#lock'), /共振锁定/);
    await key('ArrowRight', 'ArrowRight'); assert.match(await txt('#lock'), /目标 12 Hz/);
    await key('ArrowLeft', 'ArrowLeft'); assert.match(await txt('#lock'), /共振锁定/);
    await sleep(250);
    assert.match(await txt('#organ'), /12 Hz 硬结/);
    await shot('06-tune-locked.png');

    step('异常分支：错误频率蓄力，实时提示「频率不对！」并记一次失误');
    await dialTo(8);
    assert.match(await txt('#lock'), /目标 12 Hz/);
    await press('#action'); await sleep(560);
    assert.equal(await txt('#beat-hint'), '频率不对！');
    await release(); await sleep(140);
    assert.match(await txt('#result'), /频率偏了/);
    assert.equal(await txt('#score'), '0');
    assert.match(await txt('#combo'), /连击 ×0/);

    step('正确频率长按蓄力（按钮底色随指针上涨）→ 绿区松手震裂 +150');
    await dialTo(12);
    await press('#action');
    await moveToZone(.05, .03, 4500);
    await sleep(60);
    await shot('07-tune-holding.png');
    await release(); await sleep(160);
    assert.match(await txt('#result'), /堵塞开裂 1\/2/);
    assert.equal(await txt('#score'), '150');
    await shot('08-crack.png');

    step('第二次震裂 → 进入推进阶段（得分 300）');
    await press('#action');
    await moveToZone(.05, .03, 4500);
    await release();
    await waitFor(async () => (await phase()) === '推进', 2000, '进入推进');
    await sleep(140);
    assert.equal(await txt('#score'), '300');
    assert.match(await txt('#instructions'), /扫进绿区/);

    step('推进阶段：指针扫进绿区时点按（第 1 段）');
    await pushBeat();
    assert.match(await txt('#result'), /推进 1\/3/);
    await shot('09-push-beat.png');
    await sleep(380);
    await canvasShot('10-push-mid.png');

    step('推进第 2、3 段 → 抵达直肠（+100 / +125 / +150 分）');
    await pushBeat();
    assert.match(await txt('#result'), /推进 2\/3/);
    await pushBeat();
    await waitFor(async () => (await phase()) === '排出', 2000, '进入排出');
    await sleep(260);
    assert.match(await txt('#organ'), /直肠/);
    assert.match(await txt('#result'), /抵达直肠/);
    await shot('11-exit.png');

    step('排出阶段：长按蓄力，在绿区松手 → 水花 + 马桶冲水 + 自动弹出结案报告');
    await press('#action');
    await moveToZone(.05, .02, 5000);
    await release();
    await sleep(250);
    await canvasShot('12-done-flush.png');
    await waitFor(reportOpen, 3000, '结案报告');
    await sleep(280);
    assert.match(await txt('#report-title'), /冰美式泡面/);
    assert.equal(await txt('#report-grade'), 'A'); // 1 次错频
    assert.equal(await txt('#report-miss'), '1');
    assert.equal(await txt('#report-score'), String(Number(await txt('#score'))));
    await shot('13-report-case1.png');

    step('进入病例 2「深夜火锅局」：喂食 → 硬结 18 Hz');
    await click('#report-next'); await sleep(220);
    assert.equal(await c.evaluate(`document.getElementById('report').hidden`), true);
    assert.equal(await txt('#case-name'), '深夜火锅局');
    assert.equal(await phase(), '进食');
    await click('#action');
    await waitFor(async () => (await phase()) === '硬结', 9000, 'c2 硬结');
    await dialTo(await targetHz());
    await sleep(200);
    await shot('14-case2-tune.png');

    step('病例 2 通关：3 次震裂 + 4 段推进 + 排出 → S 级结案报告');
    let guard = 0;
    while ((await phase()) === '硬结' && guard++ < 8) {
      const hz = await targetHz(); await dialTo(hz);
      await press('#action'); await moveToZone(.05, .03, 4500); await release(); await sleep(160);
    }
    assert.equal(await phase(), '推进');
    let safety = 0;
    while ((await phase()) === '推进' && safety++ < 10) await pushBeat();
    assert.equal(await phase(), '排出');
    await press('#action'); await moveToZone(.05, .02, 5000); await release();
    await waitFor(reportOpen, 3500, 'c2 报告'); await sleep(260);
    assert.match(await txt('#report-title'), /深夜火锅局/);
    assert.equal(await txt('#report-grade'), 'S');
    assert.equal(await txt('#report-score'), '1300');
    await shot('15-report-case2.png');
    await click('#report-next'); await sleep(220);

    step('进入病例 3「金针菇返场」：4 次开裂、每次换频（22→14→20→12）');
    assert.equal(await txt('#case-name'), '金针菇返场');
    await click('#action');
    await waitFor(async () => (await phase()) === '硬结', 9000, 'c3 硬结');
    const seen = [];
    guard = 0;
    while ((await phase()) === '硬结' && guard++ < 8) {
      const hz = await targetHz(); seen.push(hz); await dialTo(hz);
      await press('#action'); await moveToZone(.05, .03, 4500); await release(); await sleep(180);
      if (guard === 2) { await sleep(80); await shot('16-case3-shift.png'); }
    }
    assert.equal(await phase(), '推进');
    assert.deepEqual(seen, [22, 14, 20, 12]);

    step('病例 3 通关：5 段推进 + 排出 → 最终报告（三单总分 / 称号 / 历史最佳）');
    safety = 0;
    while ((await phase()) === '推进' && safety++ < 12) await pushBeat();
    assert.equal(await phase(), '排出');
    await press('#action'); await moveToZone(.05, .02, 5000); await release();
    await waitFor(reportOpen, 3500, '最终报告'); await sleep(280);
    assert.match(await txt('#report-title'), /全员通畅/);
    assert.equal(await txt('#report-grade'), '🏆');
    const finalScore = Number(await txt('#report-score'));
    assert.equal(finalScore, 975 + 1300 + 1650); // 错频发生在 0 分时，保底不扣成负数 → 3925
    assert.match(await txt('#report-rank'), /开塞露界诺贝尔奖/);
    assert.match(await txt('#report-best'), /新纪录/);
    assert.equal(await c.evaluate(`localStorage.getItem('bianmi-best-total')`), String(finalScore));
    await shot('17-final-report.png');

    step('「再来一轮」重置：回到病例 1、分数清零、历史最佳保留');
    await click('#report-next'); await sleep(250);
    assert.equal(await txt('#case-number'), '病例 01 / 03');
    assert.equal(await phase(), '进食');
    assert.equal(await txt('#score'), '0');
    assert.equal(await c.evaluate(`localStorage.getItem('bianmi-best-total')`), String(finalScore));

    /* ================= 异常分支回归 ================= */
    step('异常分支：松太早、推进错拍（2 次失误评 A / 2 星）、报告内「重玩本病例」');
    await click('#action');
    await waitFor(async () => (await phase()) === '硬结', 9000, 'edge 硬结');
    await dialTo(12);
    await press('#action');
    await waitFor(async () => (await needle()) >= .2, 3000, 'early');
    await release(); await sleep(140);
    assert.match(await txt('#result'), /松早了/);
    assert.equal(await txt('#score'), '0');
    assert.equal(await txt('#pressure'), '65'); // 52 + 13
    for (let i = 0; i < 2; i++) { await dialTo(12); await press('#action'); await moveToZone(.05, .03, 4500); await release(); await sleep(150); }
    assert.equal(await phase(), '推进');
    const [lo0] = await zone();
    await waitFor(async () => (await needle()) < lo0 - .15, 5000, 'outside');
    await click('#action'); await sleep(120);
    assert.match(await txt('#result'), /错拍/);
    assert.equal(await txt('#score'), '250');
    for (let i = 0; i < 3; i++) await pushBeat();
    assert.equal(await phase(), '排出');
    await press('#action'); await moveToZone(.05, .02, 5000); await release();
    await waitFor(reportOpen, 3500, 'B 报告'); await sleep(250);
    assert.equal(await txt('#report-grade'), 'A'); // 2 次失误（松太早 + 推进错拍）
    assert.equal(await txt('#report-miss'), '2');
    assert.equal(await c.evaluate(`document.querySelectorAll('#report-stars span.on').length`), 2);
    await click('#report-restart'); await sleep(200);
    assert.equal(await c.evaluate(`document.getElementById('report').hidden`), true);
    assert.equal(await phase(), '进食');
    assert.equal(await txt('#score'), '0');

    step('键盘操作：H 打开帮助 / Esc 关闭 / 点击面板外关闭 / 空格触发主按钮');
    await c.evaluate(`document.getElementById('action').focus()`);
    await key('KeyH', 'h'); await sleep(100);
    assert.equal(await c.evaluate(`document.getElementById('help-panel').hidden`), false);
    await key('Escape', 'Escape'); await sleep(100);
    assert.equal(await c.evaluate(`document.getElementById('help-panel').hidden`), true);
    await click('#help-toggle'); await sleep(100);
    await click('#body'); await sleep(100);
    assert.equal(await c.evaluate(`document.getElementById('help-panel').hidden`), true);
    await c.evaluate(`document.getElementById('action').focus()`);
    await key('Space', ' '); await sleep(120);
    assert.equal(await phase(), '消化');
    console.log('桌面端全部通过，errors =', JSON.stringify(c.errors));
    assert.deepEqual(c.errors, []);

    /* ================= 手机端 390×844 触摸流程 ================= */
    await c.setViewport(390, 844, true, 2);
    await c.navigate(GAME_URL);
    await c.evaluate(`localStorage.clear()`);
    await c.navigate(GAME_URL);
    await sleep(600);

    step('手机端（390×844 触摸）：无横向溢出，整屏适配，开始喂食');
    const m0 = await c.evaluate(`({sw:document.documentElement.scrollWidth, iw:innerWidth, sh:document.documentElement.scrollHeight, ih:innerHeight})`);
    assert.ok(m0.sw <= m0.iw, '手机端横向溢出 ' + JSON.stringify(m0));
    await shot('18-mobile-feed.png');
    const tap = async (sel) => { const p = await rect(sel); await touch('touchStart', p.cx, p.cy); await sleep(35); await touch('touchEnd'); await sleep(110); };
    await tap('#action');
    assert.equal(await phase(), '消化');
    await waitFor(async () => (await phase()) === '硬结', 9000, 'm 硬结');
    await sleep(200);
    const m1 = await c.evaluate(`({sh:document.documentElement.scrollHeight, ih:innerHeight, btnBottom:document.getElementById('action').getBoundingClientRect().bottom})`);
    assert.ok(m1.sh <= m1.ih && m1.btnBottom <= m1.ih, '手机端硬结阶段未一屏适配 ' + JSON.stringify(m1));
    await tap('#hz-up'); await tap('#hz-up');
    assert.match(await txt('#lock'), /共振锁定/);
    await sleep(200);
    await shot('19-mobile-tune.png');

    step('手机端触摸长按蓄力 → 震裂 → 推进 → 排出');
    for (let i = 0; i < 2; i++) {
      const p = await rect('#action');
      await touch('touchStart', p.cx, p.cy);
      await moveToZone(.05, .03, 5000);
      await touch('touchEnd'); await sleep(180);
    }
    assert.equal(await phase(), '推进');
    let ms = 0;
    while ((await phase()) === '推进' && ms++ < 8) {
      const [lo, hi] = await zone();
      await waitFor(async () => { const n = await needle(); return n > lo + .03 && n < Math.min(lo + .09, hi - .04); }, 8000, 'm push');
      const p = await rect('#action');
      await touch('touchStart', p.cx, p.cy); await sleep(20); await touch('touchEnd'); await sleep(120);
      if (ms === 1) { await sleep(250); await shot('20-mobile-push.png'); }
    }
    assert.equal(await phase(), '排出');
    { const p = await rect('#action'); await touch('touchStart', p.cx, p.cy); await moveToZone(.05, .02, 5000); await touch('touchEnd'); }
    await waitFor(reportOpen, 3500, 'm 报告'); await sleep(320);
    assert.match(await txt('#report-title'), /冰美式泡面/);
    assert.equal(await txt('#report-grade'), 'S');
    const rc = await rect('.report-card');
    assert.ok(rc.x >= 0 && rc.right <= 390 && rc.y >= 0 && rc.bottom <= 844, '手机端报告越界 ' + JSON.stringify(rc));
    await shot('21-mobile-report.png');
    await tap('#report-next'); await sleep(220);
    assert.equal(await txt('#case-name'), '深夜火锅局');
    assert.deepEqual(c.errors, []);
    console.log('手机端全部通过，errors =', JSON.stringify(c.errors));
    console.log('ALL_TESTS_PASS');
    console.log('__LOG_START__'); console.log(log.join('\n')); console.log('__LOG_END__');
  } finally { await c.close(); }
})().catch(e => { console.error('FULLTEST_FAIL', e); process.exit(1); });
