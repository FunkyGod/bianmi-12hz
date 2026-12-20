(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const ui = Object.fromEntries([
    'body', 'case-number', 'case-name', 'case-icon', 'case-dots', 'organ', 'face', 'quote', 'impact',
    'pressure', 'pressure-bar', 'water', 'water-bar', 'score', 'combo', 'phase-label', 'objective',
    'instructions', 'tuner', 'frequency', 'dial', 'hz-target', 'lock', 'hz-down', 'hz-up', 'timing',
    'sweet', 'needle', 'meter-label', 'beat-hint', 'action', 'water-btn', 'restart', 'result', 'sound',
    'help-toggle', 'help-panel', 'help-close', 'report', 'report-eyebrow', 'report-title', 'report-grade',
    'report-stars', 'report-rank', 'report-score-label', 'report-score', 'report-combo', 'report-miss',
    'report-quote', 'report-best', 'report-next', 'report-restart'
  ].map(id => [id, $(id)]));
  const ctx = ui.body.getContext('2d');
  const scope = $('scope').getContext('2d');
  const timeline = [...document.querySelectorAll('.timeline li')];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const STORE_BEST = 'bianmi-best-total';

  const cases = [
    { name:'冰美式泡面', food:'泡面', icon:'🍜', hz:12, hardness:2, pushes:3, window:[.55,.9], speed:1, intro:'一口冰美式下去，我寻思肠道能自己解决。' },
    { name:'深夜火锅局', food:'火锅', icon:'🍲', hz:18, hardness:3, pushes:4, window:[.61,.88], speed:1.12, intro:'我点的明明是微辣，怎么报警了？' },
    { name:'金针菇返场', food:'金针菇', icon:'🍄', hz:22, hardness:4, pushes:5, window:[.65,.87], speed:1.22, intro:'医生，它是不是又带着原班人马回来了？' }
  ];
  const digestTime = 6;
  const digestiveBeats = [
    [.85,'😋','到胃了！这口饭开始在胃里翻滚。'],
    [2.05,'😯','进小肠了，刚才那口已经认不出原样。'],
    [3.55,'😟','到了大肠，水分一点点变少，剩下的越挤越硬。']
  ];

  let state;
  let audio;
  let muted = false;
  let lastFrame = 0;
  let particles = [];
  let suppressPointerClick = false;
  let roundStats = [null, null, null];
  let lastDigestPct = -1;
  let reportToken = 0;

  /* ---------- 存档 ---------- */
  function readBest() {
    try { return Math.max(0, Number(localStorage.getItem(STORE_BEST)) || 0); } catch { return 0; }
  }
  function writeBest(value) {
    try { localStorage.setItem(STORE_BEST, String(value)); } catch { /* 存档可选 */ }
  }
  function maxScore(file) {
    let total = file.hardness * 150 + 300;
    for (let i = 0; i < file.pushes; i++) total += 100 + Math.min(5, i) * 25;
    return total;
  }
  function gradeFor(misses) {
    if (misses === 0) return { grade:'S', stars:3, text:'完美共振 · 一次没抖' };
    if (misses <= 2) return { grade:'A', stars:2, text:'手法稳健 · 略有波折' };
    if (misses <= 4) return { grade:'B', stars:1, text:'勉强通畅 · 下次稳住' };
    return { grade:'C', stars:0, text:'手忙脚乱 · 建议多喝热水' };
  }
  function rankFor(ratio) {
    if (ratio >= .94) return '开塞露界诺贝尔奖';
    if (ratio >= .8) return '肛肠科之光';
    if (ratio >= .6) return '资深开塞露操作员';
    return '手抖实习生';
  }

  /* ---------- 一局的状态 ---------- */
  function reset(index) {
    if (index === 0) roundStats = [null, null, null];
    else for (let i = index; i < cases.length; i++) roundStats[i] = null;
    state = {
      index, file:cases[index], phase:'feed', age:0, pressure:8, water:75, drinks:2,
      cracks:0, progress:0, combo:0, maxCombo:0, misses:0, score:0, marker:0, held:null,
      shake:0, pulse:0, hz:cases[index].hz, swaps:0, text:cases[index].intro,
      face:'😏', result:'', reported:false
    };
    particles = [];
    lastDigestPct = -1;
    reportToken++;
    endHoldFeedback();
    hideReport();
    ui.action.style.setProperty('--fill', '0%');
    lastHzValue = 8;
    setHz(8, true);
    renderUI();
  }

  /* ---------- 音效与触感（WebAudio 实时合成 + Vibration API） ---------- */
  let chargeTone = null;
  let holdTickAt = 0;
  let holdZoneAnnounced = false;
  let lastDialTickAt = 0;
  let lastHzValue = 8;
  const pulseTimers = new WeakMap();

  function haptic(pattern) {
    if (reduceMotion) return;
    try { if (typeof navigator.vibrate === 'function') navigator.vibrate(pattern); } catch { /* 触感是可选的 */ }
  }
  function pulseClass(el, cls, duration = 420) {
    if (!el) return;
    let map = pulseTimers.get(el);
    if (!map) { map = {}; pulseTimers.set(el, map); }
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(map[cls]);
    map[cls] = setTimeout(() => el.classList.remove(cls), duration);
  }
  function ensureAudio() {
    if (muted) return null;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    try {
      audio ??= new Context();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      return audio;
    } catch { return null; }
  }
  function tone(a, from, to, duration, type = 'sine', gain = .06, delay = 0) {
    const start = a.currentTime + delay;
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, from), start);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
    g.gain.setValueAtTime(.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(.0002, gain), start + .012);
    g.gain.exponentialRampToValueAtTime(.0001, start + duration);
    osc.connect(g).connect(a.destination);
    osc.start(start);
    osc.stop(start + duration + .03);
  }
  let noiseBuffer = null;
  function noiseBurst(a, duration, gain, cutoff) {
    try {
      if (!noiseBuffer) {
        noiseBuffer = a.createBuffer(1, Math.floor(a.sampleRate * .4), a.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const src = a.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = a.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff || 1200, a.currentTime);
      const g = a.createGain();
      g.gain.setValueAtTime(gain, a.currentTime);
      g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + duration);
      src.connect(filter).connect(g).connect(a.destination);
      src.start();
      src.stop(a.currentTime + duration + .02);
    } catch { /* 忽略 */ }
  }
  function playSound(type) {
    const a = ensureAudio();
    if (!a) return;
    try {
      switch (type) {
        case 'tap': tone(a, 380, 540, .08, 'triangle', .045); break;
        case 'dial': {
          const base = 300 + Number(ui.dial.value) * 16;
          tone(a, base, base * 1.35, .055, 'triangle', .05);
          break;
        }
        case 'lock':
          tone(a, 760, 1140, .11, 'sine', .07);
          tone(a, 1140, 1520, .16, 'triangle', .045, .07);
          break;
        case 'zone': tone(a, 920, 1380, .1, 'sine', .06); break;
        case 'beat':
          noiseBurst(a, .045, .045, 1900);
          tone(a, 320, 620, .075, 'triangle', .06);
          break;
        case 'crack':
          noiseBurst(a, .22, .16, 1500);
          tone(a, 180, 52, .2, 'sine', .14);
          tone(a, 520, 220, .14, 'triangle', .06);
          tone(a, 980, 1480, .13, 'sine', .045, .04);
          break;
        case 'hit':
          tone(a, 540, 810, .12, 'sine', .07);
          tone(a, 790, 1080, .12, 'sine', .06, .07);
          break;
        case 'miss':
          tone(a, 170, 70, .22, 'triangle', .075);
          tone(a, 130, 62, .3, 'sawtooth', .025, .04);
          break;
        case 'gulp':
          tone(a, 190, 105, .11, 'sine', .07);
          tone(a, 150, 235, .13, 'sine', .06, .09);
          tone(a, 230, 160, .12, 'sine', .05, .2);
          break;
        case 'open':
          tone(a, 420, 820, .13, 'sine', .06);
          tone(a, 630, 1250, .17, 'sine', .05, .08);
          break;
        case 'flush':
          noiseBurst(a, .55, .07, 700);
          tone(a, 460, 85, .35, 'sine', .07);
          tone(a, 630, 1080, .18, 'sine', .06, .14);
          tone(a, 880, 1390, .28, 'sine', .05, .26);
          break;
      }
    } catch { /* 音效是可选的 */ }
  }
  function startChargeTone() {
    stopChargeTone();
    const a = ensureAudio();
    if (!a) return;
    try {
      const osc = a.createOscillator();
      const sub = a.createOscillator();
      const filter = a.createBiquadFilter();
      const gain = a.createGain();
      osc.type = 'sawtooth'; osc.frequency.value = 82;
      sub.type = 'sine'; sub.frequency.value = 164;
      filter.type = 'lowpass'; filter.frequency.value = 480; filter.Q.value = 1.1;
      gain.gain.setValueAtTime(.0001, a.currentTime);
      gain.gain.exponentialRampToValueAtTime(.05, a.currentTime + .05);
      osc.connect(filter); sub.connect(filter); filter.connect(gain).connect(a.destination);
      osc.start(); sub.start();
      chargeTone = { a, osc, sub, filter, gain };
    } catch { chargeTone = null; }
  }
  function updateChargeTone(marker, inZone, matched) {
    if (!chargeTone) return;
    try {
      const t = chargeTone.a.currentTime;
      const base = 70 + marker * 170 + (matched ? 0 : -14);
      chargeTone.osc.frequency.setTargetAtTime(base, t, .035);
      chargeTone.sub.frequency.setTargetAtTime(base * 2.01, t, .035);
      chargeTone.filter.frequency.setTargetAtTime(340 + marker * 980 + (inZone ? 520 : 0), t, .05);
      chargeTone.gain.gain.setTargetAtTime(marker > .97 ? .022 : .052, t, .06);
    } catch { /* 忽略 */ }
  }
  function stopChargeTone() {
    if (!chargeTone) return;
    const c = chargeTone;
    chargeTone = null;
    try {
      const t = c.a.currentTime;
      c.gain.gain.cancelScheduledValues(t);
      c.gain.gain.setTargetAtTime(.0001, t, .015);
      c.osc.stop(t + .14); c.sub.stop(t + .14);
    } catch { /* 忽略 */ }
  }
  function endHoldFeedback() {
    stopChargeTone();
    holdZoneAnnounced = false;
  }
  function updateHoldFeel() {
    const s = state;
    if (s.held === null) return;
    const [lo, hi] = targetWindow();
    const inZone = s.marker >= lo && s.marker <= hi;
    const matched = s.phase !== 'tune' || Number(ui.dial.value) === s.hz;
    updateChargeTone(s.marker, inZone, matched);
    const now = performance.now();
    if (now - holdTickAt > 150) {
      holdTickAt = now;
      haptic(Math.round(4 + s.marker * 8));
    }
    if (matched && inZone) {
      if (!holdZoneAnnounced) {
        holdZoneAnnounced = true;
        playSound('zone');
        haptic([14, 26, 16]);
        pulseClass(ui.action, 'zone-ping', 520);
      }
    } else if (s.marker < lo - .06) {
      holdZoneAnnounced = false;
    }
  }

  /* ---------- 阶段与计分 ---------- */
  function phase(next, face, quote) {
    endHoldFeedback();
    state.phase = next;
    state.age = 0;
    state.held = null;
    state.marker = 0;
    state.face = face;
    state.text = quote;
    state.result = '';
    renderUI();
  }

  function addScore(points) {
    if (!points) return;
    state.score = Math.max(0, state.score + points);
    ui.score.classList.remove('bump');
    void ui.score.offsetWidth;
    ui.score.classList.add('bump');
  }

  function targetWindow() {
    const [start,end] = state.file.window;
    const bonus = Math.max(0, state.water - 34) * .0015;
    if (state.phase === 'exit') return [start - bonus + .03, end + .03];
    if (state.phase === 'push') return [.48 + state.index * .035 - bonus, .75 - state.index * .02];
    return [start - bonus, end];
  }

  function feedback(label, success, power = 1, feel = null) {
    state.shake = power * (success ? 5 : 8);
    state.pulse = .55;
    ui.impact.textContent = label;
    ui.impact.dataset.kind = success ? 'good' : 'bad';
    ui.impact.classList.remove('burst');
    void ui.impact.offsetWidth;
    ui.impact.classList.add('burst');
    playSound(feel && feel.sound ? feel.sound : (success ? 'hit' : 'miss'));
    haptic(feel && feel.haptic ? feel.haptic : (success ? [16, 14, 26] : [48, 36, 48]));
    if (!success) pulseClass(ui.action, 'shake-x', 420);
    if (!reduceMotion) {
      const [x,y] = cargo();
      for (let i = 0; i < 18 * power; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 25 + Math.random() * 160;
        particles.push({
          x, y, vx:Math.cos(angle) * speed, vy:Math.sin(angle) * speed, life:.3 + Math.random() * .5,
          color:success ? ['#ffb245','#effd9d','#a84e38'][i % 3] : '#e76769'
        });
      }
    }
  }

  function miss(message) {
    state.pressure = Math.min(100, state.pressure + 13);
    state.combo = 0;
    state.marker = 0;
    state.misses++;
    state.score = Math.max(0, state.score - 50);
    state.face = '😵';
    state.text = state.pressure >= 95 ? '别摇了！我已经能听见马桶在呼唤我。' : '咕噜……刚才那一下走的是哪条道？';
    state.result = message;
    feedback('噗？', false);
    renderUI();
  }

  function drink() {
    if (!state.drinks || !['digest','tune','push','exit'].includes(state.phase)) return;
    state.drinks--;
    const previousWater = state.water;
    state.water = Math.min(100, state.water + 23);
    state.pressure = Math.max(0, state.pressure - 15);
    state.result = `含水量 +${Math.round(state.water - previousWater)}，腹压下降，绿区变宽了。`;
    state.text = '吨吨吨！肠道终于有点像水上乐园了。';
    state.face = '😌';
    playSound('gulp');
    haptic([6, 30, 6]);
    renderUI();
  }

  function perform() {
    const s = state;
    if (s.phase === 'feed') {
      phase('digest', '😋', `嗷呜！${s.file.food}已下肚，来看看它去了哪儿。`);
      playSound('tap');
      haptic(10);
    } else if (s.phase === 'push') {
      strike();
    } else if (s.phase === 'done') {
      openReport();
    }
  }

  function strike() {
    const s = state;
    const [lo,hi] = targetWindow();
    if (s.marker < lo || s.marker > hi) {
      miss('错拍！等指针进入绿色区再按。');
      return;
    }
    s.combo++;
    if (s.combo > s.maxCombo) s.maxCombo = s.combo;
    s.progress++;
    const points = 100 + Math.min(5, s.combo - 1) * 25;
    addScore(points);
    s.pressure = Math.max(11, s.pressure - 10);
    if (s.progress >= s.file.pushes) {
      phase('exit', '😳', '已经到门口了！请各位乘客准备下车。');
      s.result = `抵达直肠！+${points} 分，最后蓄力一次。`;
      feedback('抵达直肠！', true, 1, { sound:'hit', haptic:[16, 14, 28] });
    } else {
      s.age = 0;
      s.marker = 0;
      s.text = ['','动了！它真的动了！','肠道开快车了，我坐哪一站下？','前方到站：菊花路。'][Math.min(3, s.combo)];
      s.face = '😬';
      s.result = `向出口推进 ${s.progress}/${s.file.pushes} 段（+${points} 分）。`;
      feedback(`蠕动 ×${s.combo}`, true, 1, { sound:'beat', haptic:[12, 12, 22] });
    }
    renderUI();
  }

  function startHold(source) {
    if (state.held !== null || !['tune','exit'].includes(state.phase)) return false;
    if (!ui.report.hidden) return false;
    state.held = source;
    state.marker = 0;
    holdZoneAnnounced = false;
    holdTickAt = performance.now();
    startChargeTone();
    haptic(14);
    pulseClass(ui.action, 'hold-start', 260);
    return true;
  }

  function spawnSplash() {
    if (reduceMotion) return;
    const colors = ['#74cbdc','#bfe9f2','#ffffff'];
    for (let i = 0; i < 20; i++) {
      const angle = -Math.PI * (.18 + Math.random() * .64);
      const speed = 70 + Math.random() * 130;
      particles.push({
        x:307 + (Math.random() - .5) * 22, y:404, vx:Math.cos(angle) * speed, vy:Math.sin(angle) * speed,
        life:.45 + Math.random() * .4, color:colors[i % 3]
      });
    }
  }

  function release(source) {
    const s = state;
    if (s.held !== source) return;
    s.held = null;
    endHoldFeedback();
    const [lo,hi] = targetWindow();
    if (s.phase === 'tune' && Number(ui.dial.value) !== s.hz) {
      miss(`频率偏了。堵塞物的读数是 ${s.hz} Hz。`);
      return;
    }
    if (s.marker < lo || s.marker > hi) {
      miss(s.marker < lo ? '松早了。按到绿区再松手。' : '松晚了。指针到绿区就松手。');
      return;
    }
    if (s.phase === 'exit') {
      const last = s.index === cases.length - 1;
      addScore(300);
      roundStats[s.index] = { score:s.score, combo:s.maxCombo, misses:s.misses };
      phase('done', '😎', last ? '全员通畅！论文署名写马桶就行。' : '呼……我感觉人生又有了出口。');
      s.pressure = 0;
      s.result = `堵塞物已排出（+300 分）。${last ? '三份病例全部结案！' : '马桶表示愿意接下下一单。'}`;
      feedback('通！畅！', true, 2, { sound:'flush', haptic:[30, 24, 30, 24, 70] });
      pulseClass(ui.action, 'crack-pop', 560);
      spawnSplash();
      renderUI();
      const current = s;
      const token = ++reportToken;
      setTimeout(() => {
        if (state === current && token === reportToken && state.phase === 'done' && !state.reported) openReport();
      }, 950);
      return;
    }
    // tune 阶段：震裂一次
    s.cracks++;
    const points = 150;
    addScore(points);
    s.pressure = Math.max(18, s.pressure - 9);
    s.marker = 0;
    if (s.cracks === s.file.hardness) {
      phase('push', '😮', '石头松了！接下来靠肠壁把它挤出去。');
      s.result = `开裂完成（+${points} 分）！跟着肠壁的节奏推进。`;
      feedback('咔嚓！', true, 1.5, { sound:'crack', haptic:[26, 20, 44] });
      pulseClass(ui.action, 'crack-pop', 520);
    } else {
      s.face = '😖';
      s.text = '裂了裂了！这辈子没想过肚子里还能拆迁。';
      s.result = `堵塞开裂 ${s.cracks}/${s.file.hardness} 次（+${points} 分）。`;
      if (s.index === 2) {
        s.swaps++;
        s.hz = [22,14,20,12][s.swaps];
        s.result += ` 共振频率变为 ${s.hz} Hz！`;
      }
      feedback('咔！', true, 1, { sound:'crack', haptic:[22, 18, 36] });
      pulseClass(ui.action, 'crack-pop', 480);
    }
    renderUI();
  }

  /* ---------- 结案报告 ---------- */
  function setStars(count) {
    ui['report-stars'].innerHTML = [0,1,2].map(i => `<span class="${i < count ? 'on' : ''}">★</span>`).join('');
    ui['report-stars'].setAttribute('aria-label', `${count} 星评价`);
  }

  function hideReport() {
    ui.report.hidden = true;
    document.body.classList.remove('modal-open');
  }

  function openReport() {
    const s = state;
    if (s.phase !== 'done' || s.reported) return;
    s.reported = true;
    const last = s.index === cases.length - 1;
    const total = roundStats.reduce((sum, r) => sum + (r ? r.score : 0), 0);
    const maxTotal = cases.reduce((sum, c) => sum + maxScore(c), 0);
    hideHelp();
    if (last) {
      const prev = readBest();
      const newRecord = total > prev;
      if (newRecord) writeBest(total);
      ui['report-eyebrow'].textContent = '最终报告 · 三单全部结案';
      ui['report-title'].textContent = '全员通畅！';
      ui['report-grade'].textContent = '🏆';
      ui['report-grade'].dataset.grade = 'S';
      ui['report-grade'].classList.add('final');
      setStars(3);
      ui['report-rank'].textContent = `${rankFor(total / maxTotal)} · 三单总分 ${total} / ${maxTotal}`;
      ui['report-score-label'].textContent = '三单总分';
      ui['report-score'].textContent = String(total);
      ui['report-combo'].textContent = '×' + roundStats.reduce((m, r) => Math.max(m, r ? r.combo : 0), 0);
      ui['report-miss'].textContent = String(roundStats.reduce((sum, r) => sum + (r ? r.misses : 0), 0));
      ui['report-quote'].textContent = s.text;
      ui['report-best'].hidden = false;
      ui['report-best'].textContent = newRecord ? `🎉 新纪录！历史最佳 ${total} 分` : `历史最佳 ${Math.max(prev, total)} 分`;
      ui['report-next'].textContent = '🔁 再来一轮';
    } else {
      const g = gradeFor(s.misses);
      ui['report-eyebrow'].textContent = `结案报告 · 病例 0${s.index + 1} / 03`;
      ui['report-title'].textContent = `${s.file.icon} ${s.file.name} · 排空了`;
      ui['report-grade'].textContent = g.grade;
      ui['report-grade'].dataset.grade = g.grade;
      ui['report-grade'].classList.remove('final');
      setStars(g.stars);
      ui['report-rank'].textContent = g.text;
      ui['report-score-label'].textContent = '本单得分';
      ui['report-score'].textContent = String(s.score);
      ui['report-combo'].textContent = '×' + s.maxCombo;
      ui['report-miss'].textContent = String(s.misses);
      ui['report-quote'].textContent = s.text;
      ui['report-best'].hidden = true;
      ui['report-next'].textContent = '下一份病例 →';
    }
    ui['report-restart'].hidden = false;
    ui.report.hidden = false;
    document.body.classList.add('modal-open');
    playSound('open');
    ui['report-next'].focus({ preventScroll:true });
  }

  /* ---------- 文案 ---------- */
  const textFor = {
    feed: s => ['进食','先喂一口',`把${s.file.food}送进去，跟着它看一趟体内运输。`,`喂一口${s.file.food}`],
    digest: () => ['消化','盯住这口饭','食物经过胃和小肠，到了大肠，水分被逐步吸收。','消化中… 0%'],
    tune: s => ['硬结','硬结挑战',`调到 ${s.hz} Hz，长按蓄力，指针进绿区松手。`,'长按蓄力'],
    push: () => ['推进','跟着肠壁打拍子','指针扫进绿区时点一下，把堵塞物往出口推。','踩点推进'],
    exit: () => ['排出','最后一鼓作气','按住屏息，指针进绿区松手。马桶已就位。','按住发力'],
    done: s => ['排出',s.index === cases.length - 1 ? '全员通畅' : '事故已排除','肚子松了，马桶还在值班。',s.index === cases.length - 1 ? '查看最终报告' : '查看结案报告']
  };
  const stage = { feed:0, digest:1, tune:2, push:3, exit:4, done:4 };

  /* ---------- 调频器 ---------- */
  function updateTuner() {
    const s = state;
    if (!s) return;
    const value = Number(ui.dial.value);
    ui.frequency.textContent = String(value).padStart(2, '0') + ' Hz';
    const matched = value === s.hz;
    ui.lock.textContent = matched ? '共振锁定 ✓' : `目标 ${s.hz} Hz`;
    ui.lock.classList.toggle('ok', matched);
    ui.lock.classList.toggle('off', !matched);
    document.body.dataset.locked = String(matched);
    ui.dial.style.setProperty('--dial-pct', (((value - 4) / 22) * 100).toFixed(1) + '%');
    if (ui['hz-target']) {
      const pct = (s.hz - 4) / 22;
      ui['hz-target'].style.left = `calc(9px + (100% - 18px) * ${pct.toFixed(4)})`;
    }
  }

  function dialFeel(prev, next) {
    const now = performance.now();
    if (now - lastDialTickAt > 28) {
      lastDialTickAt = now;
      playSound('dial');
      haptic(7);
    }
    pulseClass(ui.frequency, 'bump', 220);
    pulseClass(ui.tuner, 'detent', 260);
    if (next === state.hz && prev !== state.hz) {
      playSound('lock');
      haptic([8, 22, 14]);
    }
    ui.lock.classList.remove('flash');
    void ui.lock.offsetWidth;
    ui.lock.classList.add('flash');
  }
  function setHz(value, silent) {
    const next = clamp(Math.round(Number(value) || 8), 4, 26);
    const prev = lastHzValue;
    lastHzValue = next;
    ui.dial.value = String(next);
    updateTuner();
    if (!silent && next !== prev) dialFeel(prev, next);
  }
  function stepHz(delta) {
    if (state.phase !== 'tune') return;
    setHz(Number(ui.dial.value) + delta);
  }

  /* ---------- 渲染 UI ---------- */
  function renderUI() {
    const s = state;
    const [label,goal,help,action] = textFor[s.phase](s);
    document.body.dataset.phase = s.phase;
    ui['case-number'].textContent = `病例 0${s.index + 1} / 03`;
    ui['case-name'].textContent = s.file.name;
    ui['case-icon'].textContent = s.file.icon;
    [...ui['case-dots'].children].forEach((dot, i) => {
      dot.classList.toggle('current', i === s.index);
      dot.classList.toggle('done', i < s.index);
    });
    ui['phase-label'].textContent = label;
    ui.objective.textContent = goal;
    ui.instructions.textContent = help;
    ui.action.textContent = action;
    ui.action.disabled = s.phase === 'digest';
    ui.tuner.hidden = s.phase !== 'tune';
    ui.timing.hidden = !['tune','push','exit'].includes(s.phase);
    ui['water-btn'].disabled = !s.drinks || !['digest','tune','push','exit'].includes(s.phase);
    ui['water-btn'].textContent = s.drinks ? `喝口水 · ${s.drinks} 次` : '喝口水 · 用完';
    ui.face.textContent = s.face;
    ui.quote.textContent = s.text;
    ui.result.textContent = s.result;
    ui.combo.textContent = `连击 ×${s.combo}`;
    ui.combo.classList.toggle('off', s.combo === 0);
    ui.combo.classList.toggle('hot', s.combo >= 2);
    ui['meter-label'].textContent = s.phase === 'push' ? '绿区点按推进' : '长按蓄力 → 绿区松手';
    timeline.forEach((item,i) => {
      item.classList.toggle('current', i === stage[s.phase] && s.phase !== 'done');
      item.classList.toggle('done', i < stage[s.phase] || s.phase === 'done');
      if (item.classList.contains('current')) item.setAttribute('aria-current','step');
      else item.removeAttribute('aria-current');
    });
    updateTuner();
    updateReadouts();
  }

  function updateReadouts() {
    const s = state;
    const [lo,hi] = targetWindow();
    const inZone = s.marker >= lo && s.marker <= hi;
    document.body.dataset.holding = String(s.held !== null);
    document.body.dataset.inZone = String(inZone);
    ui.action.setAttribute('aria-pressed', String(s.held !== null));
    if (s.held !== null) ui.action.textContent = s.phase === 'tune' && Number(ui.dial.value) !== s.hz
      ? '先调准频率！' : inZone ? (s.phase === 'exit' ? '松手排出！' : '松手震裂！')
      : (s.marker > hi ? '蓄力过头了…' : '蓄力中…');
    else if (['tune','exit'].includes(s.phase)) ui.action.textContent = textFor[s.phase](s)[3];
    ui.sweet.style.left = `${lo * 100}%`;
    ui.sweet.style.width = `${(hi - lo) * 100}%`;
    ui.needle.style.left = `${s.marker * 100}%`;
    ui.needle.classList.toggle('hot', s.marker >= lo && s.marker <= hi);
    for (const key of ['pressure','water']) {
      ui[key].textContent = String(Math.round(s[key])).padStart(2,'0');
      ui[key + '-bar'].style.width = `${s[key]}%`;
    }
    ui.score.textContent = String(s.score);

    if (s.phase === 'tune' || s.phase === 'exit') {
      ui['beat-hint'].textContent = s.held !== null
        ? (s.phase === 'tune' && Number(ui.dial.value) !== s.hz ? '频率不对！' : '蓄力中…')
        : '';
    } else if (s.phase === 'push') {
      ui['beat-hint'].textContent = `推进 ${s.progress}/${s.file.pushes}`;
    } else {
      ui['beat-hint'].textContent = '';
    }

    if (s.phase === 'digest') {
      const pct = Math.min(100, Math.round(s.age / digestTime * 100));
      if (pct !== lastDigestPct) {
        lastDigestPct = pct;
        ui.action.textContent = `消化中… ${pct}%`;
        ui.action.style.setProperty('--fill', pct + '%');
      }
    } else if (s.held !== null) {
      ui.action.style.setProperty('--fill', Math.round(s.marker * 100) + '%');
    } else {
      ui.action.style.setProperty('--fill', '0%');
    }

    const organ = ({
      feed:'等待进食',
      digest:s.age < .85 ? '食管 · 吞咽' : s.age < 2.05 ? '胃 · 搅拌' : s.age < 3.55 ? '小肠 · 消化' : '大肠 · 吸收水分',
      tune:`大肠 · ${s.hz} Hz 硬结`,
      push:'结肠 · 蠕动推进',
      exit:'直肠 · 到达出口',
      done:'出口 · 恢复畅通'
    })[s.phase];
    if (ui.organ.textContent !== organ) ui.organ.textContent = organ;
  }

  /* ---------- 每帧推进 ---------- */
  function tick(dt) {
    const s = state;
    const previousAge = s.age;
    s.age += dt;
    s.shake = Math.max(0, s.shake - dt * 21);
    s.pulse = Math.max(0, s.pulse - dt);
    if (s.phase === 'digest') {
      for (const [at,face,quote] of digestiveBeats) {
        if (previousAge < at && s.age >= at) {
          s.face = face;
          s.text = quote;
          renderUI();
        }
      }
      if (s.age > 3.55) {
        s.water = Math.max(16, s.water - dt * (16 + s.index * 3));
        s.pressure = Math.min(74, s.pressure + dt * (18 + s.index * 3));
      }
      if (s.age >= digestTime) phase('tune', '😣', '堵上了！怎么连一颗气泡都挤不过去？');
    }
    if (s.phase === 'push') {
      const angle = (s.age * s.file.speed / 1.6) % 2;
      s.marker = angle <= 1 ? angle : 2 - angle;
    }
    if (s.held !== null) {
      s.marker = clamp(s.marker + dt * s.file.speed / 1.5);
    }
    updateHoldFeel();
    particles = particles.filter(p => p.life > 0);
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
    }
    updateReadouts();
  }

  /* ---------- 人体解剖结构设定（结构说明见 ANATOMY.md） ---------- */
  const C = {
    outline:'#6d3648', skinHi:'#ffd5bc', skinMid:'#f5a691', skinLo:'#d67c86',
    hair:'#3c2a45', hairHi:'#5c4366',
    cavityTop:'#5f2b46', cavityMid:'#482039', cavityBot:'#32152a',
    labelLine:'#aa7d70', labelLineActive:'#ad423b', labelText:'#422c38', labelDim:'#8a6257'
  };

  // 路径定义：与 ANATOMY.md 第 4、5 节逐点对应（600×480 逻辑坐标，中轴 x=300）
  const P = {
    // 口腔 → 食管 → 贲门 → 胃内 → 幽门（前 42% 为口腔至胃腔）
    food: [[300,88],[301,100],[303,114],[303,132],[304,148],[307,160],[312,168],[320,174],[332,179],[342,189],[342,201],[335,212],[323,219],[313,222],[307,227]],
    esophagus: [[303,100],[303,116],[303,132],[304,148],[307,160],[312,168],[320,174]],
    trachea: [[293,100],[293,118],[293,136],[294,150],[295,160]],
    bronchusL: [[294,159],[284,168],[270,176],[256,180]],
    bronchusR: [[295,159],[308,168],[322,176],[336,182]],
    // 十二指肠 C 形弯曲 → 空肠/回肠盘曲（带自然弧度）→ 回肠末端（接入盲肠内侧）
    small: [[304,227],[294,232],[285,241],[287,251],[298,256],[308,262],
            [326,263],[340,268],[343,276],[334,283],
            [302,286],[270,285],[259,290],[265,298],
            [298,301],[332,299],[345,304],[343,312],[334,316],
            [298,317],[268,315],[258,321],[264,328],
            [298,331],[330,329],[342,333],[339,340],[329,344],
            [294,345],[266,345],[250,344]],
    // 盲肠 → 升结肠 → 肝曲 → 横结肠 → 脾曲 → 降结肠 → 乙状结肠（结肠主体）
    colonBody: [[238,350],[238,332],[238,310],[238,288],[238,266],[238,250],[243,241],
            [258,235],[284,233],[306,233],[328,234],[346,234],[357,238],[362,250],
            [362,270],[362,292],[362,314],[360,332],
            [352,346],[338,354],[326,362],[316,374],[308,386]],
    // 乙状结肠末端 → 直肠壶腹 → 肛管 → 肛门
    rectum: [[312,372],[306,386],[303,398],[302,408],[302,416],[302,423]],
    appendix: [[234,358],[228,366],[225,374],[229,380]],
    // 排出路径：肛门 → 马桶
    exit: [[302,421],[312,428],[336,432],[382,431],[430,426],[468,420],[490,413],[503,407]]
  };

  // 用 Catmull-Rom 把折线变成光滑曲线，肠壁与食物共用同一条路径。
  function sample(points) {
    const path = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [a,b,c,d] = [points[Math.max(0,i-1)],points[i],points[i+1],points[Math.min(points.length-1,i+2)]];
      for (let j = 0; j < 12; j++) {
        const t = j / 12;
        path.push([0,1].map(k => .5 * ((2 * b[k]) + (-a[k] + c[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t * t * t)));
      }
    }
    path.push(points.at(-1));
    const lengths = [0];
    for (let i = 1; i < path.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    }
    return { points:path, lengths, total:lengths.at(-1) };
  }

  const foodPath = sample(P.food);
  const esoPath = sample(P.esophagus);
  const smallPath = sample(P.small);
  const colonBodyPath = sample(P.colonBody);
  const rectumPath = sample(P.rectum);
  const colonPath = sample(P.colonBody.concat(P.rectum.slice(1)));
  const exitPath = sample(P.exit);
  const appendixPath = sample(P.appendix);
  const blockage = .68;

  function along(path,t) {
    const target = clamp(t) * path.total;
    const i = path.lengths.findIndex(length => length >= target);
    if (i === 0) return path.points[0];
    const ratio = (target - path.lengths[i - 1]) / (path.lengths[i] - path.lengths[i - 1]);
    return path.points[i].map((value,k) => path.points[i - 1][k] + (value - path.points[i - 1][k]) * ratio);
  }

  function tangentAt(path, t) {
    const a = along(path, clamp(t - .004));
    const b = along(path, clamp(t + .004));
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }

  // 预计算肠壁皱襞刻痕（避免每帧重复采样）
  function buildTicks(path, gap, from, to) {
    const list = [];
    const start = from * path.total, end = to * path.total;
    for (let d = start; d < end; d += gap) {
      const t = d / path.total;
      const [x,y] = along(path, t);
      list.push({ x, y, ang:tangentAt(path, t), t });
    }
    return list;
  }
  const colonTicks = buildTicks(colonBodyPath, 13, .03, .95).filter(tk => tk.y < 380);
  const smallTicks = buildTicks(smallPath, 11.5, .06, .97);
  const tracheaTicks = buildTicks(sample(P.trachea), 7, .04, .96);

  function cargo(offset = 0) {
    const s = state;
    if (s.phase === 'digest') {
      const t = s.age + offset;
      if (t < .9) return along(foodPath, clamp(t / .9) * .42);
      if (t < 2.05) return along(foodPath, .42 + clamp((t - .9) / 1.15) * .58);
      if (t < 3.55) return along(smallPath, clamp((t - 2.05) / 1.5));
      return along(colonPath, clamp((t - 3.55) / (digestTime - 3.55)) * blockage);
    }
    if (s.phase === 'done') return along(exitPath, s.age * 2.4);
    if (s.phase === 'exit') return along(colonPath, .93);
    if (s.phase === 'push') {
      const previous = Math.max(0, s.progress - 1);
      const progress = s.progress ? previous + clamp(s.age * 4) : 0;
      return along(colonPath, blockage + (1 - blockage) * progress / s.file.pushes);
    }
    return along(colonPath, blockage);
  }

  /* ---------- 基础绘制 ---------- */
  function ellipse(x,y,rx,ry,color) {
    ctx.beginPath();
    ctx.ellipse(x,y,rx,ry,0,0,Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function stroke(points,color,width) {
    ctx.beginPath();
    points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function tracePath(path) {
    ctx.beginPath();
    path.points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  }

  function sampleRange(path, from, to) {
    const pts = [];
    const a = clamp(from) * path.total, b = clamp(to) * path.total;
    const steps = Math.max(2, Math.ceil((b - a) / 6));
    for (let i = 0; i <= steps; i++) pts.push(along(path, (a + (b - a) * i / steps) / path.total));
    return pts;
  }

  /* ---------- 图版背景 ---------- */
  function backdrop() {
    const bg = ctx.createRadialGradient(300,220,40,300,220,420);
    bg.addColorStop(0,'#fffaf0');
    bg.addColorStop(.6,'#f7ecd8');
    bg.addColorStop(1,'#ead8bf');
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,600,480);
    ctx.fillStyle = 'rgba(150,105,85,.15)';
    for (let x = 14; x < 600; x += 16) {
      for (let y = 14; y < 480; y += 16) ctx.fillRect(x,y,1.2,1.2);
    }
    // 图版边框与角标
    ctx.strokeStyle = 'rgba(150,100,80,.3)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(10.5,10.5,579,459,14); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,100,80,.16)';
    ctx.beginPath(); ctx.roundRect(16.5,16.5,567,447,10); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,100,80,.5)';
    ctx.lineWidth = 1.6;
    for (const [cx,cy,dx,dy] of [[24,24,1,1],[576,24,-1,1],[24,456,1,-1],[576,456,-1,-1]]) {
      ctx.beginPath(); ctx.moveTo(cx + dx * 10, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * 10); ctx.stroke();
    }
    // 图注
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = '800 10px ui-monospace,monospace';
    ctx.fillStyle = '#9a6f5f';
    ctx.fillText('FIG. 01 · 人体消化系统剖面', 28, 34);
    ctx.textAlign = 'right';
    ctx.fillText('12Hz LAB / ANATOMY', 572, 34);
    ctx.textAlign = 'left';
    ctx.font = '700 9px system-ui';
    ctx.fillStyle = 'rgba(140,100,85,.72)';
    ctx.fillText('示意 · 非医学用途', 28, 460);
    // 地面投影
    ctx.beginPath();
    ctx.ellipse(300, 442, 150, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,70,60,.16)';
    ctx.fill();
  }

  /* ---------- 人体轮廓 ---------- */
  const SIL_START = [288, 106];
  const SIL_SEGS = [
    [272,112, 250,118, 232,126],
    [212,134, 196,146, 188,164],
    [176,190, 169,218, 167,248],
    [164,278, 166,308, 171,334],
    [173,350, 176,366, 180,376],
    [185,388, 198,388, 204,378],
    [209,368, 208,352, 207,340],
    [206,322, 211,308, 213,292],
    [215,274, 216,256, 221,240],
    [221,262, 220,292, 218,322],
    [215,348, 216,374, 230,398],
    [246,416, 272,429, 300,430]
  ];
  function silhouettePath() {
    const pts = [SIL_START];
    for (const s of SIL_SEGS) pts.push([s[4], s[5]]);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const s of SIL_SEGS) ctx.bezierCurveTo(s[0], s[1], s[2], s[3], s[4], s[5]);
    for (let i = SIL_SEGS.length - 1; i >= 0; i--) {
      const s = SIL_SEGS[i];
      ctx.bezierCurveTo(600 - s[2], s[3], 600 - s[0], s[1], 600 - pts[i][0], pts[i][1]);
    }
    ctx.closePath();
  }

  function drawBody() {
    // 脖颈
    ctx.beginPath();
    ctx.moveTo(287, 92);
    ctx.bezierCurveTo(287, 104, 284, 112, 280, 122);
    ctx.lineTo(320, 122);
    ctx.bezierCurveTo(316, 112, 313, 104, 313, 92);
    ctx.closePath();
    const neckG = ctx.createLinearGradient(280, 92, 320, 122);
    neckG.addColorStop(0, '#e5958c');
    neckG.addColorStop(.5, '#f3a894');
    neckG.addColorStop(1, '#d98088');
    ctx.fillStyle = neckG;
    ctx.fill();
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(286, 96); ctx.bezierCurveTo(286, 106, 284, 112, 281, 120); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(314, 96); ctx.bezierCurveTo(314, 106, 316, 112, 319, 120); ctx.stroke();

    // 躯干 + 双臂
    silhouettePath();
    const bodyG = ctx.createLinearGradient(170, 130, 430, 420);
    bodyG.addColorStop(0, C.skinHi);
    bodyG.addColorStop(.42, C.skinMid);
    bodyG.addColorStop(.78, '#ea908c');
    bodyG.addColorStop(1, C.skinLo);
    ctx.fillStyle = bodyG;
    ctx.fill();
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // 体表细节
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(150,72,84,.34)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(292, 123); ctx.quadraticCurveTo(264, 124, 238, 135); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(308, 123); ctx.quadraticCurveTo(336, 124, 362, 135); ctx.stroke();
    // 肩部高光
    ctx.fillStyle = 'rgba(255,240,226,.24)';
    ctx.beginPath(); ctx.ellipse(206, 154, 13, 24, .55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(394, 154, 13, 24, -.55, 0, Math.PI * 2); ctx.fill();
    // 手臂内侧轮廓（把手臂与躯干分开）
    ctx.strokeStyle = 'rgba(109,54,72,.55)';
    ctx.lineWidth = 2.3;
    ctx.beginPath(); ctx.moveTo(223, 240); ctx.bezierCurveTo(214, 276, 211, 310, 207, 338); ctx.lineTo(207, 346); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(377, 240); ctx.bezierCurveTo(386, 276, 389, 310, 393, 338); ctx.lineTo(393, 346); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,70,84,.22)';
    ctx.lineWidth = 2;
    // 拇指
    ctx.strokeStyle = 'rgba(109,54,72,.45)';
    ctx.beginPath(); ctx.moveTo(207, 350); ctx.quadraticCurveTo(198, 360, 203, 376); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(393, 350); ctx.quadraticCurveTo(402, 360, 397, 376); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,70,84,.22)';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(150,70,84,.22)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(176, 264); ctx.quadraticCurveTo(188, 271, 200, 264); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(424, 264); ctx.quadraticCurveTo(412, 271, 400, 264); ctx.stroke();
    ctx.strokeStyle = 'rgba(110,55,72,.35)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(184, 372); ctx.lineTo(186, 384); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(192, 369); ctx.lineTo(194, 383); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(416, 372); ctx.lineTo(414, 384); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(408, 369); ctx.lineTo(406, 383); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,70,84,.16)';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(240, 394); ctx.quadraticCurveTo(300, 414, 360, 394); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(300, 108, 17, 7.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(140,66,82,.2)';
    ctx.fill();
  }

  /* ---------- 头部与表情 ---------- */
  function drawHead(time) {
    const s = state;
    const stressed = s.pressure > 50 || s.held !== null;
    // 耳朵
    for (const ex of [261, 339]) {
      ctx.beginPath();
      ctx.ellipse(ex, 62, 8.5, 12.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#f29f8d';
      ctx.fill();
      ctx.strokeStyle = C.outline;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    // 脸
    ctx.beginPath();
    ctx.moveTo(261, 54);
    ctx.bezierCurveTo(261, 32, 277, 20, 300, 20);
    ctx.bezierCurveTo(323, 20, 339, 32, 339, 54);
    ctx.bezierCurveTo(339, 72, 330, 88, 318, 96);
    ctx.bezierCurveTo(310, 101, 290, 101, 282, 96);
    ctx.bezierCurveTo(270, 88, 261, 72, 261, 54);
    ctx.closePath();
    const faceG = ctx.createRadialGradient(286, 44, 8, 300, 60, 62);
    faceG.addColorStop(0, '#ffd6bd');
    faceG.addColorStop(.55, '#f8ab95');
    faceG.addColorStop(1, '#e88f8a');
    ctx.fillStyle = faceG;
    ctx.fill();
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 腮红
    ctx.fillStyle = 'rgba(255,120,132,.42)';
    ctx.beginPath(); ctx.ellipse(275, 75, 8.5, 4.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(325, 75, 8.5, 4.4, 0, 0, Math.PI * 2); ctx.fill();

    const blink = !reduceMotion && time % 3.9 > 3.72;
    const eyeY = 61, eyeL = 283, eyeR = 317;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (stressed || blink) {
      ctx.strokeStyle = '#3f2a3c';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(eyeL - 6, eyeY - 5); ctx.lineTo(eyeL + 6, eyeY); ctx.lineTo(eyeL - 6, eyeY + 5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(eyeR + 6, eyeY - 5); ctx.lineTo(eyeR - 6, eyeY); ctx.lineTo(eyeR + 6, eyeY + 5); ctx.stroke();
    } else if (s.phase === 'done') {
      ctx.strokeStyle = '#3f2a3c';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(eyeL, eyeY + 3, 7.5, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      ctx.beginPath(); ctx.arc(eyeR, eyeY + 3, 7.5, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    } else {
      for (const ex of [eyeL, eyeR]) {
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, 8.2, 10.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#fff9ee';
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,45,60,.35)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        const dx = ex < 300 ? 1.4 : -1.4;
        ctx.beginPath(); ctx.arc(ex + dx, eyeY + 1.6, 4.6, 0, Math.PI * 2);
        ctx.fillStyle = '#3c2a3b';
        ctx.fill();
        ctx.beginPath(); ctx.arc(ex + dx - 1.5, eyeY - .2, 1.6, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }

    // 眉毛
    ctx.strokeStyle = '#3f2a3c';
    ctx.lineWidth = 2.6;
    if (stressed) {
      ctx.beginPath(); ctx.moveTo(272, 45); ctx.lineTo(292, 49); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(328, 45); ctx.lineTo(308, 49); ctx.stroke();
    } else if (s.phase === 'done') {
      ctx.beginPath(); ctx.moveTo(272, 46); ctx.quadraticCurveTo(282, 40, 292, 45); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(328, 46); ctx.quadraticCurveTo(318, 40, 308, 45); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(273, 46); ctx.quadraticCurveTo(283, 42, 292, 46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(327, 46); ctx.quadraticCurveTo(317, 42, 308, 46); ctx.stroke();
    }

    // 鼻子
    ctx.strokeStyle = 'rgba(155,80,84,.6)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(297, 68); ctx.quadraticCurveTo(301, 72, 297, 74); ctx.stroke();

    // 嘴
    const my = 84;
    if (s.phase === 'digest') {
      ctx.beginPath(); ctx.ellipse(300, my, 6.5, 8.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#6b2c3c';
      ctx.fill();
      ctx.beginPath(); ctx.ellipse(300, my + 3.5, 4, 3.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#e2707c';
      ctx.fill();
    } else if (stressed) {
      ctx.beginPath();
      ctx.moveTo(287, my - 1);
      ctx.quadraticCurveTo(293, my - 5, 300, my - 1);
      ctx.quadraticCurveTo(307, my + 3, 313, my - 1);
      ctx.strokeStyle = '#5a2a3c';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (s.phase === 'done') {
      ctx.beginPath();
      ctx.moveTo(283, my - 2);
      ctx.quadraticCurveTo(300, my + 13, 317, my - 2);
      ctx.closePath();
      ctx.fillStyle = '#6b2c3c';
      ctx.fill();
      ctx.beginPath(); ctx.ellipse(300, my + 5, 6, 3.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ec8a8f';
      ctx.fill();
      ctx.strokeStyle = '#5a2a3c';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(283, my - 2); ctx.quadraticCurveTo(300, my + 13, 317, my - 2); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(300, my - 4, 11, Math.PI * .18, Math.PI * .82);
      ctx.strokeStyle = '#5a2a3c';
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }

    // 头发（短发 + 斜刘海 + 两侧鬓角）
    ctx.beginPath();
    ctx.moveTo(258, 76);
    ctx.bezierCurveTo(250, 46, 268, 11, 300, 11);
    ctx.bezierCurveTo(332, 11, 350, 46, 342, 76);
    ctx.bezierCurveTo(340, 62, 336, 50, 330, 44);
    ctx.bezierCurveTo(318, 30, 292, 28, 276, 38);
    ctx.bezierCurveTo(268, 46, 262, 60, 258, 76);
    ctx.closePath();
    const hairG = ctx.createLinearGradient(260, 12, 342, 76);
    hairG.addColorStop(0, '#4c375a');
    hairG.addColorStop(.55, C.hair);
    hairG.addColorStop(1, '#2e2038');
    ctx.fillStyle = hairG;
    ctx.fill();
    ctx.strokeStyle = '#2b1d33';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(140,108,160,.5)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(272, 36); ctx.quadraticCurveTo(284, 24, 302, 21); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(278, 45); ctx.quadraticCurveTo(292, 34, 310, 32); ctx.stroke();
    // 青柠色发夹
    ctx.save();
    ctx.translate(331, 40);
    ctx.rotate(.55);
    ctx.beginPath(); ctx.roundRect(-7, -2.5, 14, 5, 2.5);
    ctx.fillStyle = '#d9f26a';
    ctx.fill();
    ctx.strokeStyle = '#6f8a2e';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // 高腹压时太阳穴冒冷汗
    if (s.pressure >= 68 && s.phase !== 'done') {
      const dropY = 34 + (reduceMotion ? 0 : Math.sin(time * 3.2) * 2.5);
      ctx.beginPath();
      ctx.moveTo(351, dropY);
      ctx.bezierCurveTo(358, dropY + 9, 358, dropY + 16, 351, dropY + 16);
      ctx.bezierCurveTo(344, dropY + 16, 344, dropY + 9, 351, dropY);
      ctx.closePath();
      ctx.fillStyle = '#8fdcf2';
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,120,150,.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  /* ---------- 内脏 ---------- */
  function cavityPath() {
    ctx.beginPath();
    ctx.moveTo(300, 128);
    ctx.bezierCurveTo(270, 128, 250, 140, 241, 160);
    ctx.bezierCurveTo(229, 182, 221, 206, 220, 236);
    ctx.bezierCurveTo(219, 264, 223, 294, 221, 320);
    ctx.bezierCurveTo(218, 350, 222, 382, 250, 398);
    ctx.bezierCurveTo(264, 410, 282, 424, 300, 424);
    ctx.bezierCurveTo(318, 424, 336, 410, 350, 398);
    ctx.bezierCurveTo(378, 382, 382, 350, 379, 320);
    ctx.bezierCurveTo(377, 294, 381, 264, 380, 236);
    ctx.bezierCurveTo(379, 206, 371, 182, 359, 160);
    ctx.bezierCurveTo(350, 140, 330, 128, 300, 128);
    ctx.closePath();
  }

  function drawRibs() {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,208,190,.1)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const y = 150 + i * 17;
      ctx.beginPath();
      ctx.moveTo(290 - i * 2, y - 4);
      ctx.bezierCurveTo(272, y - 2, 246, y + 2, 228 + i * 1.5, y + 14);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(310 + i * 2, y - 4);
      ctx.bezierCurveTo(328, y - 2, 354, y + 2, 372 - i * 1.5, y + 14);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLung(mirror) {
    ctx.save();
    if (mirror) { ctx.translate(600, 0); ctx.scale(-1, 1); }
    ctx.beginPath();
    ctx.moveTo(296, 152);
    ctx.bezierCurveTo(288, 136, 256, 134, 242, 156);
    ctx.bezierCurveTo(230, 176, 231, 204, 240, 220);
    ctx.bezierCurveTo(249, 233, 274, 231, 286, 218);
    ctx.bezierCurveTo(295, 206, 298, 184, 298, 164);
    ctx.bezierCurveTo(298, 158, 297, 154, 296, 152);
    ctx.closePath();
    const g = ctx.createLinearGradient(240, 140, 296, 230);
    g.addColorStop(0, '#dd959b');
    g.addColorStop(1, '#b2606f');
    ctx.fillStyle = g;
    ctx.globalAlpha = .88;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(92,42,62,.55)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110,52,72,.35)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(294, 162); ctx.quadraticCurveTo(276, 168, 262, 180); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(276, 170); ctx.quadraticCurveTo(270, 186, 260, 196); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(270, 172); ctx.quadraticCurveTo(258, 166, 246, 166); ctx.stroke();
    ctx.restore();
  }

  function drawTrachea() {
    // 气管
    const pts = sampleRange(sample(P.trachea), 0, 1);
    stroke(pts, 'rgba(110,55,70,.42)', 10);
    stroke(pts, '#e9b2b0', 7.5);
    ctx.save();
    ctx.strokeStyle = 'rgba(140,75,85,.4)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (const tk of tracheaTicks) {
      ctx.beginPath();
      ctx.moveTo(tk.x - 3.2, tk.y);
      ctx.lineTo(tk.x + 3.2, tk.y);
      ctx.stroke();
    }
    ctx.restore();
    // 支气管
    for (const branch of [P.bronchusL, P.bronchusR]) {
      stroke(branch, 'rgba(110,55,70,.4)', 7);
      stroke(branch, '#e3a9ab', 4.6);
    }
  }

  function drawHeart(time) {
    const pulse = reduceMotion ? 1 : 1 + Math.sin(time * 5.2) * .035;
    ctx.save();
    ctx.translate(326, 155);
    ctx.scale(.72 * pulse, .72 * pulse);
    // 主动脉弓与上腔静脉
    stroke([[2,-4],[1,-13],[7,-18],[13,-16]], '#8c3e50', 8);
    stroke([[2,-4],[1,-13],[7,-18],[13,-16]], '#e17c80', 5.2);
    stroke([[-6,-2],[-9,-10],[-7,-16]], '#8c3e50', 6.6);
    stroke([[-6,-2],[-9,-10],[-7,-16]], '#d9767c', 4);
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-2, -6, -14, -8, -14, 2);
    ctx.bezierCurveTo(-14, 10, -4, 15, 0, 20);
    ctx.bezierCurveTo(4, 15, 14, 10, 14, 2);
    ctx.bezierCurveTo(14, -8, 2, -6, 0, 4);
    ctx.closePath();
    ctx.fillStyle = '#e17c80';
    ctx.fill();
    ctx.strokeStyle = '#8c3e50';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-5, 2, 3.6, 5.4, -.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,225,215,.4)'; ctx.fill();
    ctx.restore();
  }

  function drawLiver() {
    const g = ctx.createLinearGradient(232, 168, 300, 230);
    g.addColorStop(0, '#d68a76');
    g.addColorStop(.55, '#c06a66');
    g.addColorStop(1, '#9c4a5b');
    ctx.beginPath();
    ctx.moveTo(231, 178);
    ctx.bezierCurveTo(246, 164, 280, 162, 300, 172);
    ctx.bezierCurveTo(310, 178, 308, 196, 299, 207);
    ctx.bezierCurveTo(288, 221, 266, 228, 250, 220);
    ctx.bezierCurveTo(236, 212, 226, 196, 231, 178);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(256, 180, 16, 6, -.35, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,225,205,.22)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(274, 170); ctx.quadraticCurveTo(284, 196, 290, 218);
    ctx.strokeStyle = 'rgba(110,50,66,.45)'; ctx.lineWidth = 2; ctx.stroke();
    // 胆囊
    ctx.beginPath(); ctx.ellipse(286, 226, 6.2, 9.5, -.3, 0, Math.PI * 2);
    ctx.fillStyle = '#8cab6c';
    ctx.fill();
    ctx.strokeStyle = '#4f6a42';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawPancreasSpleen() {
    // 脾脏（胃底后外方）
    ctx.save();
    ctx.beginPath(); ctx.ellipse(366, 206, 8, 13, -.35, 0, Math.PI * 2);
    ctx.fillStyle = '#96607f';
    ctx.fill();
    ctx.strokeStyle = '#5d3656';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    // 胰腺
    const p = sample([[302, 251], [318, 253], [334, 251], [349, 247], [359, 241]]);
    tracePath(p);
    ctx.strokeStyle = '#9c6f38';
    ctx.lineWidth = 11.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    tracePath(p);
    ctx.strokeStyle = '#f1c97d';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.save();
    ctx.strokeStyle = 'rgba(150,100,45,.35)';
    ctx.lineWidth = 1.3;
    for (let t = .1; t < .95; t += .09) {
      const [x,y] = along(p, t);
      ctx.beginPath(); ctx.moveTo(x, y - 3.4); ctx.lineTo(x, y + 3.4); ctx.stroke();
    }
    ctx.restore();
  }

  function drawEsophagus() {
    tracePath(esoPath);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = 16;
    ctx.stroke();
    tracePath(esoPath);
    ctx.strokeStyle = '#e0898c';
    ctx.lineWidth = 12;
    ctx.stroke();
    tracePath(esoPath);
    ctx.strokeStyle = '#ffc8bc';
    ctx.lineWidth = 4.6;
    ctx.stroke();
  }

  function drawStomach() {
    ctx.beginPath();
    ctx.moveTo(316, 172);
    ctx.bezierCurveTo(326, 164, 344, 164, 354, 174);
    ctx.bezierCurveTo(364, 186, 364, 200, 358, 210);
    ctx.bezierCurveTo(352, 222, 340, 230, 326, 230);
    ctx.bezierCurveTo(318, 230, 308, 226, 310, 219);
    ctx.bezierCurveTo(318, 215, 328, 208, 331, 199);
    ctx.bezierCurveTo(334, 189, 328, 178, 316, 172);
    ctx.closePath();
    const g = ctx.createLinearGradient(322, 166, 356, 232);
    g.addColorStop(0, '#f9b092');
    g.addColorStop(.55, '#e58476');
    g.addColorStop(1, '#d96e6c');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = 2.8;
    ctx.stroke();
    // 高光与胃粘膜皱襞
    ctx.beginPath(); ctx.ellipse(342, 185, 7, 11, .5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,240,225,.35)'; ctx.fill();
    ctx.strokeStyle = 'rgba(165,68,74,.32)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(325, 220); ctx.quadraticCurveTo(334, 210, 333, 196); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(336, 222); ctx.quadraticCurveTo(348, 212, 350, 196); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(347, 218); ctx.quadraticCurveTo(355, 208, 355, 198); ctx.stroke();
    // 幽门括约肌
    ctx.beginPath(); ctx.ellipse(311, 219, 3.2, 5.4, -.45, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(110,44,60,.55)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  function drawSmallIntestine() {
    // 外层描边 → 肠壁 → 内腔高光
    tracePath(smallPath);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#55293f';
    ctx.lineWidth = 15;
    ctx.stroke();
    tracePath(smallPath);
    ctx.strokeStyle = '#f29f86';
    ctx.lineWidth = 10.6;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    smallPath.points.forEach(([x,y], i) => i ? ctx.lineTo(x - 1.6, y - 2) : ctx.moveTo(x - 1.6, y - 2));
    ctx.strokeStyle = 'rgba(255,214,188,.42)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();
    // 环状襞刻痕
    ctx.strokeStyle = 'rgba(120,45,62,.32)';
    ctx.lineWidth = 1.6;
    smallTicks.forEach((tk, i) => {
      const tx = Math.cos(tk.ang), ty = Math.sin(tk.ang);
      const nx = -ty, ny = tx;
      const sgn = i % 2 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(tk.x + nx * 5.2 * sgn, tk.y + ny * 5.2 * sgn);
      ctx.quadraticCurveTo(tk.x + tx * 1.4, tk.y + ty * 1.4, tk.x - nx * 2.4 * sgn, tk.y - ny * 2.4 * sgn);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawRectum() {
    // 直肠壶腹与肛管（先画，由结肠末端圆帽自然盖住接缝）
    tracePath(rectumPath);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#4f253b';
    ctx.lineWidth = 21.5;
    ctx.stroke();
    tracePath(rectumPath);
    ctx.strokeStyle = '#ea8785';
    ctx.lineWidth = 17;
    ctx.stroke();
    // 壶腹膨大
    ctx.beginPath(); ctx.ellipse(302, 404, 9.6, 12.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ea8785';
    ctx.fill();
    ctx.strokeStyle = 'rgba(79,37,59,.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 内腔高光
    ctx.save();
    ctx.beginPath();
    rectumPath.points.forEach(([x,y], i) => i ? ctx.lineTo(x - 1.6, y - .6) : ctx.moveTo(x - 1.6, y - .6));
    ctx.strokeStyle = 'rgba(255,214,190,.3)';
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    // 肛门环
    ctx.beginPath(); ctx.ellipse(302, 420, 6, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#b9556b';
    ctx.fill();
    ctx.strokeStyle = '#4f253b';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawColon() {
    // 阑尾
    tracePath(appendixPath);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#55293f';
    ctx.lineWidth = 7.8;
    ctx.stroke();
    tracePath(appendixPath);
    ctx.strokeStyle = '#e98d88';
    ctx.lineWidth = 4.2;
    ctx.stroke();
    // 盲肠
    ctx.beginPath();
    ctx.ellipse(238, 350, 13.5, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#4f253b';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(238, 350, 11.2, 9.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ec8b86';
    ctx.fill();
    // 结肠主体：描边 → 肠壁
    tracePath(colonBodyPath);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#4f253b';
    ctx.lineWidth = 22.5;
    ctx.stroke();
    tracePath(colonBodyPath);
    ctx.strokeStyle = '#ec8b86';
    ctx.lineWidth = 18.5;
    ctx.stroke();
    // 内腔高光
    ctx.save();
    ctx.beginPath();
    colonBodyPath.points.forEach(([x,y], i) => i ? ctx.lineTo(x - 2, y - 2.4) : ctx.moveTo(x - 2, y - 2.4));
    ctx.strokeStyle = 'rgba(255,222,200,.3)';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.stroke();
    // 结肠袋刻痕
    ctx.strokeStyle = 'rgba(118,44,62,.4)';
    ctx.lineWidth = 2;
    for (const tk of colonTicks) {
      const tx = Math.cos(tk.ang), ty = Math.sin(tk.ang);
      const nx = -ty, ny = tx;
      ctx.beginPath();
      ctx.moveTo(tk.x + nx * 9.2, tk.y + ny * 9.2);
      ctx.quadraticCurveTo(tk.x + tx * 5.4, tk.y + ty * 5.4, tk.x - nx * 9.2, tk.y - ny * 9.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCavity(time) {
    // 剖面窗口
    cavityPath();
    const g = ctx.createLinearGradient(0, 128, 0, 410);
    g.addColorStop(0, C.cavityTop);
    g.addColorStop(.55, C.cavityMid);
    g.addColorStop(1, C.cavityBot);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    cavityPath();
    ctx.clip();
    drawRibs();
    drawLung(false);
    drawLung(true);
    drawTrachea();
    drawHeart(time);
    drawLiver();
    drawPancreasSpleen();
    drawEsophagus();
    drawRectum();
    drawSmallIntestine();
    drawColon();
    drawStomach();
    ctx.restore();
    // 窗口描边
    cavityPath();
    ctx.strokeStyle = 'rgba(70,30,45,.55)';
    ctx.lineWidth = 4;
    ctx.stroke();
    cavityPath();
    ctx.strokeStyle = 'rgba(255,226,210,.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  /* ---------- 标签与引线 ---------- */
  const LABELS = [
    { key:'stomach', num:'01', title:'胃',   x:456, y:150, anchor:[356, 194], side:'right' },
    { key:'small',   num:'02', title:'小肠', x:20,  y:288, anchor:[280, 300], side:'left'  },
    { key:'colon',   num:'03', title:'大肠', x:456, y:264, anchor:[374, 290], side:'right' },
    { key:'rectum',  num:'04', title:'直肠', x:20,  y:378, anchor:[293, 402], side:'left'  },
    { key:'liver',   num:'',   title:'肝脏', x:20,  y:174, anchor:[250, 200], side:'left', small:true }
  ];

  function drawLabels(time, active) {
    const activeKey = ({ 1:'stomach', 2:'small', 3:'colon', 4:'rectum' })[active] || '';
    for (const lb of LABELS) {
      const on = lb.key === activeKey;
      const size = lb.small ? 15 : 19;
      ctx.save();
      ctx.textBaseline = 'alphabetic';
      ctx.font = `900 ${size}px system-ui, "Microsoft YaHei", sans-serif`;
      const tw = ctx.measureText(lb.title).width;
      const textCol = on ? C.labelLineActive : (lb.small ? '#7d5b52' : C.labelText);
      const lineCol = on ? 'rgba(173,66,59,.9)' : 'rgba(170,125,112,.78)';
      const numCol = on ? C.labelLineActive : '#9c7163';
      // 引线：文字侧 → 折点 → 锚点
      const sx = lb.side === 'left' ? lb.x + Math.max(tw, 26) + 12 : lb.x - Math.max(tw, 26) - 12;
      const sy = lb.y - 6;
      const [ax, ay] = lb.anchor;
      const elbowX = sx + (ax - sx) * .55;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(elbowX, sy);
      ctx.lineTo(ax, ay);
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = on ? 1.8 : 1.3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      // 锚点与激活光环
      ctx.beginPath();
      ctx.arc(ax, ay, on ? 3.6 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = lineCol;
      ctx.fill();
      if (on) {
        const pr = 6 + (reduceMotion ? 0 : (Math.sin(time * 5) + 1) * 1.8);
        ctx.beginPath();
        ctx.arc(ax, ay, pr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(173,66,59,.5)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ax, ay, pr + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(173,66,59,.22)';
        ctx.stroke();
      }
      // 文字
      ctx.textAlign = lb.side === 'left' ? 'left' : 'right';
      if (lb.num) {
        ctx.font = '800 10.5px ui-monospace, monospace';
        ctx.fillStyle = numCol;
        ctx.fillText(lb.num, lb.x, lb.y - 15);
      }
      ctx.font = `900 ${size}px system-ui, "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = textCol;
      ctx.fillText(lb.title, lb.x, lb.y + 6);
      if (on) {
        const ulW = lb.side === 'left' ? tw : tw;
        const ux = lb.side === 'left' ? lb.x : lb.x - ulW;
        ctx.beginPath();
        ctx.roundRect(ux, lb.y + 11, ulW, 3, 1.5);
        ctx.fillStyle = 'rgba(173,66,59,.55)';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ---------- 马桶与排出导引 ---------- */
  function twinkle(x, y, time, phase) {
    const a = clamp(.5 + .5 * Math.sin(time * 3 + phase));
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = .35 + a * .55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 1.4 : 4.4;
      const ang = i * Math.PI / 4;
      const px = Math.cos(ang) * r, py = Math.sin(ang) * r;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawToilet(time) {
    const clean = state.phase === 'done';
    // 排出导引虚线
    ctx.save();
    ctx.lineCap = 'round';
    ctx.setLineDash([2.5, 6]);
    ctx.lineDashOffset = reduceMotion ? 0 : -time * 16;
    tracePath(exitPath);
    ctx.strokeStyle = clean ? 'rgba(72,150,172,.7)' : 'rgba(160,105,95,.55)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.save();
    ctx.translate(508, 404);
    // 光影
    ctx.beginPath(); ctx.ellipse(0, 34, 30, 6, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(120,70,60,.16)'; ctx.fill();
    // 水箱
    ctx.beginPath(); ctx.roundRect(12, -22, 22, 28, 4);
    ctx.fillStyle = '#dcebf3';
    ctx.fill();
    ctx.strokeStyle = '#4f647e';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16, -13); ctx.lineTo(30, -13); ctx.strokeStyle = 'rgba(79,100,126,.5)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.roundRect(19, -19, 8, 3.2, 1.6); ctx.fillStyle = '#9ec6d8'; ctx.fill();
    // 底座
    ctx.beginPath(); ctx.moveTo(-11, 17); ctx.lineTo(11, 17); ctx.lineTo(17, 32); ctx.lineTo(-17, 32); ctx.closePath();
    ctx.fillStyle = '#d5e6ef';
    ctx.fill();
    ctx.strokeStyle = '#4f647e';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // 碗体
    ctx.beginPath();
    ctx.moveTo(-25, -2);
    ctx.bezierCurveTo(-26, 14, -16, 24, 0, 24);
    ctx.bezierCurveTo(16, 24, 26, 14, 25, -2);
    ctx.closePath();
    ctx.fillStyle = '#f2faf9';
    ctx.fill();
    ctx.stroke();
    // 座圈
    ctx.beginPath(); ctx.ellipse(0, -3, 27, 9.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fbfefd';
    ctx.fill();
    ctx.stroke();
    // 水面
    ctx.beginPath(); ctx.ellipse(0, -3, 19, 5.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = clean ? '#62c4d9' : '#a8bbc5';
    ctx.fill();
    ctx.beginPath(); ctx.ellipse(-5, -4.4, 6, 1.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fill();
    if (clean) {
      const t = clamp(state.age / .55);
      if (t < 1) {
        ctx.beginPath(); ctx.ellipse(0, -3, 12 + t * 28, 4 + t * 7.5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(98,196,217,${(1 - t) * .9})`;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
      twinkle(-34, -26, time, 0);
      twinkle(38, -30, time, 1.7);
      twinkle(26, -42, time, 3.3);
    }
    ctx.restore();
  }

  /* ---------- 整体插图 ---------- */
  function drawIllustration(time) {
    const s = state;
    drawBody();
    drawCavity(time);
    drawHead(time);
    const active = s.phase === 'digest' ? (s.age < 2.05 ? 1 : s.age < 3.55 ? 2 : 3) : stage[s.phase] >= 4 ? 4 : stage[s.phase] >= 2 ? 3 : 0;
    drawLabels(time, active);
    if (stage[s.phase] >= 4) drawToilet(time);
  }

  function spawnSplash() {
    if (reduceMotion) return;
    const colors = ['#74cbdc','#bfe9f2','#ffffff'];
    for (let i = 0; i < 20; i++) {
      const angle = -Math.PI * (.15 + Math.random() * .7);
      const speed = 70 + Math.random() * 130;
      particles.push({
        x:508 + (Math.random() - .5) * 24, y:398, vx:Math.cos(angle) * speed, vy:Math.sin(angle) * speed,
        life:.45 + Math.random() * .4, color:colors[i % 3]
      });
    }
  }

  function drawCargo(time) {
    const s = state;
    if (s.phase === 'feed' || (s.phase === 'done' && s.age > .46)) return;
    const [x,y] = cargo();
    if (s.phase === 'digest' && s.age < 2.05) {
      ctx.font = `${s.age < .9 ? 25 : 19}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText(s.file.icon,x,y + 6);
      return;
    }
    const progress = s.phase === 'digest' ? clamp((s.age - 2.05) / (digestTime - 2.05)) : 1;
    const r = 8 + progress * 11;
    const squish = s.phase === 'push' && !reduceMotion ? 1 + Math.sin(time * 10) * .08 : 1;
    ctx.save();
    const tremor = s.held !== null && !reduceMotion ? Math.sin(time * 54) * s.marker * 4 : 0;
    ctx.translate(x + tremor,y);
    ctx.scale(squish,1 / squish);
    ellipse(0,2,r + 2,r,'#562e42');
    ellipse(0,0,r,r - 1, progress > .77 ? '#9f5538' : '#ffad5a');
    ellipse(-r * .31,-r * .34,r * .4,r * .18, progress > .77 ? '#df9457' : '#ffda90');
    if (progress > .77) {
      ellipse(-r * .31,0,3.4,4.3,'#fff4d4');
      ellipse(r * .31,0,3.4,4.3,'#fff4d4');
      ellipse(-r * .31 + 1,1,1.6,2.3,'#392b33');
      ellipse(r * .31 + 1,1,1.6,2.3,'#392b33');
      stroke([[-4,9],[0,7],[4,9]],'#502b35',1.8);
      if (s.cracks) stroke([[-7,-16],[-1,-11],[-4,-7],[1,-3]],'#4c2933',2);
      if (s.cracks > 1) stroke([[16,6],[10,7],[12,11],[7,14]],'#4c2933',2);
    }
    ctx.restore();

    if (s.phase === 'tune') {
      const matched = Number(ui.dial.value) === s.hz;
      ctx.fillStyle = '#283343';
      ctx.beginPath();
      ctx.roundRect(x - 40,y + 24,80,22,6);
      ctx.fill();
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = matched ? '#e1ff82' : '#ffb3a0';
      ctx.fillText((matched ? '✓ ' : '') + s.hz + ' Hz', x, y + 40);
    }
    if (s.held !== null && !reduceMotion) {
      ctx.beginPath();
      ctx.arc(x,y,r + 7 + s.marker * 17,0,Math.PI * 2);
      const [lo,hi] = targetWindow();
      const inZone = s.marker >= lo && s.marker <= hi;
      const matched = s.phase !== 'tune' || Number(ui.dial.value) === s.hz;
      ctx.strokeStyle = !matched ? '#ff7a66' : (inZone ? '#ebff9e' : '#ffd38d');
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    if (s.phase === 'push') {
      const [lo,hi] = targetWindow();
      const inZone = s.marker >= lo && s.marker <= hi;
      ctx.beginPath();
      ctx.arc(x,y,r + 8 + (inZone && !reduceMotion ? 3 + Math.sin(time * 16) * 2 : 0),0,Math.PI * 2);
      ctx.strokeStyle = inZone ? '#e1ff82' : 'rgba(58,40,52,.4)';
      ctx.lineWidth = inZone ? 3.5 : 2;
      ctx.stroke();
      // 推进进度点
      const total = s.file.pushes;
      const pillW = total * 12 + 12;
      ctx.beginPath();
      ctx.roundRect(x - pillW / 2, y + r + 13, pillW, 18, 9);
      ctx.fillStyle = 'rgba(30,20,30,.6)';
      ctx.fill();
      for (let i = 0; i < total; i++) {
        ctx.beginPath();
        ctx.arc(x - (total - 1) * 6 + i * 12, y + r + 22, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = i < s.progress ? '#e1ff82' : 'rgba(255,255,255,.32)';
        ctx.fill();
      }
    }
    if (s.pulse > 0 && !reduceMotion) {
      ctx.beginPath();
      ctx.arc(x,y,r + (.55 - s.pulse) * 85,0,Math.PI * 2);
      ctx.strokeStyle = `rgba(255,227,120,${s.pulse})`;
      ctx.lineWidth = 5;
      ctx.stroke();
    }
  }

  function drawScope(time) {
    if (scope.canvas.offsetWidth === 0) return;
    const s = state;
    const { width,height } = scope.canvas;
    scope.clearRect(0,0,width,height);
    scope.beginPath();
    for (let x = 12; x < width; x += 24) {
      scope.moveTo(x,25);
      scope.lineTo(x,height - 11);
    }
    for (let y = 28; y < height - 8; y += 12) {
      scope.moveTo(10,y);
      scope.lineTo(width - 10,y);
    }
    scope.strokeStyle = '#30425a';
    scope.lineWidth = 1;
    scope.stroke();
    scope.fillStyle = '#b3c3d4';
    scope.font = 'bold 12px system-ui';
    scope.fillText(s.phase === 'tune' ? '扬声器波形' : '肠壁运动波形',12,17);
    scope.beginPath();
    const heightGain = s.held !== null ? 5 + s.marker * 24 : 4 + s.pressure * .21;
    const clock = reduceMotion ? 0 : time * 5;
    const rate = s.phase === 'tune' ? Number(ui.dial.value) * .004 : .031;
    for (let x = 10; x <= width - 10; x += 2) {
      const y = 61 + Math.sin(x * rate - clock) * Math.sin(x * .012 + clock * .43) * heightGain;
      if (x === 10) scope.moveTo(x,y);
      else scope.lineTo(x,y);
    }
    scope.strokeStyle = s.pressure >= 70 ? '#ff977e' : '#e1ff82';
    scope.lineWidth = 2.3;
    scope.stroke();
  }

  function frame(timestamp) {
    const dt = lastFrame ? clamp((timestamp - lastFrame) / 1000,0,.05) : 0;
    lastFrame = timestamp;
    tick(dt);
    const time = timestamp / 1000;
    if (window.ComicScene) {
      ctx.save();
      ctx.scale(ui.body.width / 600, ui.body.height / 640);
      if (!reduceMotion) ctx.translate(Math.sin(time * 97) * state.shake * .4, Math.sin(time * 71) * state.shake * .2);
      window.ComicScene.draw(ctx, state, {
        time, reduceMotion, paths:{esophagus:esoPath,small:smallPath,colon:colonBodyPath,rectum:rectumPath},
        position:cargo(), zone:targetWindow(), hz:Number(ui.dial.value), particles
      });
      ctx.restore();
    } else {
      backdrop();
      drawScope(time);
      ctx.save();
      if (!reduceMotion) ctx.translate(Math.sin(time * 97) * state.shake,Math.sin(time * 71) * state.shake * .5);
      drawIllustration(time);
      drawCargo(time);
      for (const p of particles) ellipse(p.x,p.y,3.1,3.1,p.color);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }

  /* ---------- 交互 ---------- */
  function isHoldPhase() {
    return state.phase === 'tune' || state.phase === 'exit';
  }

  ui.action.addEventListener('pointerdown',event => {
    suppressPointerClick = event.button === 0 && ui.report.hidden && startHold(event.pointerId);
    if (!suppressPointerClick) return;
    ui.action.setPointerCapture(event.pointerId);
  });
  ui.action.addEventListener('pointerup',event => release(event.pointerId));
  for (const type of ['pointercancel','lostpointercapture']) {
    ui.action.addEventListener(type,event => {
      if (state.held === event.pointerId) {
        state.held = null;
        state.marker = 0;
        endHoldFeedback();
      }
    });
  }
  ui.action.addEventListener('click',event => {
    if (!ui.report.hidden) return;
    if (event.detail > 0 && suppressPointerClick) return;
    if (!isHoldPhase()) perform();
    else if (event.detail === 0) {
      if (state.held === 'assist') release('assist');
      else startHold('assist');
    }
  });

  document.addEventListener('keydown',event => {
    if (!ui.report.hidden) return;
    if (!ui['help-panel'].hidden) {
      if (event.code === 'Escape') { event.preventDefault(); hideHelp(); ui['help-toggle'].focus(); }
      return;
    }
    const t = event.target;
    const isField = t instanceof Element && !!t.closest('input,textarea,select');
    const inControl = t instanceof Element && !!t.closest('input,button,a,textarea,select');
    const otherControl = t !== ui.action && inControl;
    if (['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(event.code) && !isField && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (state.phase === 'tune') {
        event.preventDefault();
        stepHz((event.code === 'ArrowLeft' || event.code === 'KeyA') ? -2 : 2);
      }
      return;
    }
    if (event.code === 'KeyH' && !isField && !(t instanceof Element && t.closest('a')) && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      toggleHelp();
      return;
    }
    const actionKey = event.code === 'Space' || (event.code === 'Enter' && t === ui.action);
    if (!actionKey || otherControl || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (event.repeat) return;
    if (isHoldPhase()) startHold(event.code);
    else perform();
  });
  document.addEventListener('keyup',event => {
    if (state.held !== event.code) return;
    event.preventDefault();
    release(event.code);
  });
  window.addEventListener('blur',() => {
    state.held = null;
    state.marker = 0;
    endHoldFeedback();
  });

  ui.dial.addEventListener('input',() => {
    const v = clamp(Math.round(Number(ui.dial.value) || 8), 4, 26);
    if (v === lastHzValue) { updateTuner(); return; }
    const prev = lastHzValue;
    lastHzValue = v;
    ui.dial.value = String(v);
    updateTuner();
    dialFeel(prev, v);
  });
  // Native range drags can suppress the next compatibility click on Android.
  // Activate frequency buttons on a completed pointer gesture; detail=0 keeps
  // keyboard/assistive activation, without counting the synthetic click twice.
  function bindFrequencyButton(button, delta) {
    let pointer = null;
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      pointer = event.pointerId;
      button.setPointerCapture(pointer);
    });
    button.addEventListener('pointerup', event => {
      if (pointer !== event.pointerId) return;
      pointer = null;
      const bounds = button.getBoundingClientRect();
      if (event.clientX >= bounds.left && event.clientX <= bounds.right &&
          event.clientY >= bounds.top && event.clientY <= bounds.bottom) {
        stepHz(delta);
        pulseClass(button, 'step-pop', 260);
      }
    });
    for (const type of ['pointercancel','lostpointercapture']) button.addEventListener(type, () => { pointer = null; });
    button.addEventListener('click', event => {
      if (event.detail === 0) { stepHz(delta); pulseClass(button, 'step-pop', 260); }
    });
  }
  bindFrequencyButton(ui['hz-down'], -2);
  bindFrequencyButton(ui['hz-up'], 2);
  ui['water-btn'].addEventListener('click',() => { haptic(8); drink(); });
  ui.restart.addEventListener('click',() => { playSound('tap'); haptic(10); reset(state.index); });

  function toggleHelp(force) {
    const show = force === undefined ? ui['help-panel'].hidden : force;
    ui['help-panel'].hidden = !show;
    ui['help-toggle'].setAttribute('aria-expanded', String(show));
    if (show) ui['help-close'].focus({ preventScroll:true });
    else if (document.activeElement === ui['help-close']) ui['help-toggle'].focus({ preventScroll:true });
  }
  function hideHelp() {
    ui['help-panel'].hidden = true;
    ui['help-toggle'].setAttribute('aria-expanded', 'false');
  }
  ui['help-toggle'].addEventListener('click',() => { playSound('tap'); toggleHelp(); });
  ui['help-close'].addEventListener('click',() => { hideHelp(); ui['help-toggle'].focus(); });
  document.addEventListener('pointerdown',event => {
    if (ui['help-panel'].hidden) return;
    if (event.target instanceof Element && event.target.closest('#help-panel, #help-toggle')) return;
    hideHelp();
  });

  ui['report-next'].addEventListener('click',() => {
    const last = state.index === cases.length - 1;
    hideReport();
    playSound('tap');
    if (last) reset(0);
    else reset(state.index + 1);
  });
  ui['report-restart'].addEventListener('click',() => {
    hideReport();
    playSound('tap');
    reset(state.index);
  });

  ui.sound.addEventListener('click',() => {
    muted = !muted;
    if (muted) stopChargeTone();
    else if (state.held !== null) startChargeTone();
    ui.sound.textContent = muted ? '🔇 静音' : '🔊 音效';
    ui.sound.setAttribute('aria-pressed', String(muted));
    if (!muted) playSound('tap');
  });

  reset(0);
  requestAnimationFrame(frame);
})();
