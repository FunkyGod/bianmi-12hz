// Real CDP touch input, DOM observations only: no state injection or auto-win hooks.
// Run: node tests/mobile-flow.cjs
const {main,sleep}=require('./cdp.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
const out=path.resolve(__dirname,'../screenshots/mobile-comic');
(async()=>{
 const c=await main();
 try{
  const value=sel=>c.evaluate(`document.querySelector(${JSON.stringify(sel)}).textContent.trim()`);
  const phase=()=>c.evaluate('document.body.dataset.phase');
  const rect=sel=>c.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,cx:r.x+r.width/2,cy:r.y+r.height/2}})()`);
  const touch=(type,p)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x:p.cx,y:p.cy,id:1,radiusX:3,radiusY:3,force:1}]});
  const tap=async sel=>{const p=await rect(sel);await touch('touchStart',p);await sleep(25);await touch('touchEnd');await sleep(75);};
  const wait=async(fn,ms=10000,label='condition')=>{const start=Date.now();while(Date.now()-start<ms){if(await fn())return;await sleep(20);}throw new Error('Timeout '+label+' at '+await phase());};
  const shot=async name=>{await c.shot(path.join(out,name+'.png'));console.log('Screenshot:',name);};
  const fit=async(label)=>{
    const dims=await c.evaluate('({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight})');
    assert.ok(dims.sw<=dims.w+1 && dims.sh<=dims.h+1,label+' overflow '+JSON.stringify(dims));
    for(const sel of ['#action','#water-btn','#body','.metrics','.timeline']){
      const r=await rect(sel);assert.ok(r.x>=-1 && r.right<=dims.w+1 && r.y>=-1 && r.bottom<=dims.h+1 && r.height>0,label+': '+sel+' outside viewport '+JSON.stringify(r));
    }
    for(const sel of ['#action','#water-btn','#hz-up','#hz-down']){
      if(await c.evaluate(`!document.querySelector(${JSON.stringify(sel)}).closest('[hidden]')`)){
        const r=await rect(sel);assert.ok(r.width>=44&&r.height>=44,label+' target smaller than 44px: '+sel+' '+JSON.stringify(r));
      }
    }
    console.log('Layout PASS:',label,JSON.stringify(dims));
  };
  const zone=()=>c.evaluate(`(()=>{const s=document.getElementById('sweet');const lo=parseFloat(s.style.left)/100;return [lo,lo+parseFloat(s.style.width)/100]})()`);
  const needle=()=>c.evaluate('parseFloat(document.getElementById("needle").style.left)/100');
  const waitZone=async()=>{const [lo,hi]=await zone();await wait(async()=>{const n=await needle();return n>lo+.06&&n<hi-.05;},5000,'green zone');};
  const hold=async(beforeRelease,wrongFrequency=false)=>{
    await touch('touchStart',await rect('#action'));
    await waitZone();
    assert.equal(await c.evaluate('document.body.dataset.holding'),'true');
    assert.equal(await c.evaluate('document.body.dataset.inZone'),'true');
    assert.match(await value('#action'),wrongFrequency?/调准频率/:/松手/);
    if(beforeRelease)await beforeRelease();
    await touch('touchEnd');await sleep(90);
  };
  await c.setViewport(390,844,true,2);await c.navigate(url);
  assert.equal(await phase(),'feed');
  await fit('390x844 feed');await shot('01-feed');
  await tap('#action');assert.equal(await phase(),'digest');
  await sleep(1150);assert.match(await value('#organ'),/胃/);await shot('02-stomach');
  await sleep(1200);assert.match(await value('#organ'),/小肠/);await shot('03-small-intestine');
  await sleep(1600);assert.match(await value('#organ'),/大肠/);await shot('04-colon');
  await wait(async()=>await phase()==='tune');
  // Actual horizontal touch drag to the slider minimum, then step from 4 to 12Hz.
  const dial=await rect('#dial');
  const from={cx:dial.cx,cy:dial.cy};const to={cx:dial.x+2,cy:dial.cy};
  await touch('touchStart',from);await touch('touchMove',to);await touch('touchEnd');await sleep(90);
  assert.equal(await c.evaluate('document.getElementById("dial").value'),'4');
  for(let i=0;i<4;i++){
    await tap('#hz-up');
    console.log('Frequency touch step',i+1,await value('#frequency'));
  }
  assert.match(await value('#frequency'),/12 Hz/);assert.match(await value('#lock'),/共振锁定/);
  await fit('390x844 tune');await shot('05-frequency-locked');
  await hold(()=>shot('06-hold-green'));assert.equal(await value('#score'),'150');
  assert.match(await value('#result'),/开裂 1\/2/);assert.match(await value('#impact'),/咔/);
  await shot('07-first-crack');
  await hold();assert.equal(await phase(),'push');assert.equal(await value('#score'),'300');
  await fit('390x844 push');
  for(let i=0;i<3;i++){
    await waitZone();await tap('#action');
    if(i===0){assert.match(await value('#result'),/推进 1\/3/);await shot('08-push');}
  }
  assert.equal(await phase(),'exit');assert.equal(await value('#score'),'675');await shot('09-exit');
  await fit('390x844 exit');await hold();assert.equal(await phase(),'done');
  await shot('10-flush');await wait(()=>c.evaluate('!document.getElementById("report").hidden'),3000);
  assert.equal(await value('#report-grade'),'S');assert.equal(await value('#report-score'),'975');assert.equal(await value('#report-miss'),'0');
  await shot('11-report');const report=await rect('.report-card');assert.ok(report.x>=0&&report.right<=390&&report.y>=0&&report.bottom<=844);
  console.log('FIRST_CASE_TOUCH_PASS: S / 975 / 0 misses');

  await tap('#report-restart');assert.equal(await phase(),'feed');assert.equal(await value('#score'),'0');
  await tap('#action');await wait(async()=>await phase()==='tune');
  // Wrong frequency, early release, cancellation, hydration, and help on mobile.
  await hold(undefined,true);assert.match(await value('#result'),/频率偏了/);assert.equal(await value('#score'),'0');
  await tap('#hz-up');await tap('#hz-up');
  await touch('touchStart',await rect('#action'));await sleep(70);await touch('touchEnd');await sleep(100);
  assert.match(await value('#result'),/松早了/);
  const before=await value('#pressure');
  await touch('touchStart',await rect('#action'));await sleep(140);await touch('touchCancel');await sleep(120);
  assert.equal(await c.evaluate('document.body.dataset.holding'),'false');assert.equal(await value('#pressure'),before);
  await tap('#water-btn');assert.ok(Number(await value('#pressure'))<Number(before));assert.match(await value('#water-btn'),/1 次/);
  await tap('#help-toggle');assert.equal(await c.evaluate('document.getElementById("help-panel").hidden'),false);
  const hp=await rect('#help-panel');assert.ok(hp.x>=0&&hp.right<=390&&hp.bottom<=844);
  await tap('#help-close');assert.equal(await c.evaluate('document.getElementById("help-panel").hidden'),true);
  console.log('TOUCH_ERROR_BRANCHES_PASS: wrong Hz, early release, cancel, water, help');

  for(const [w,h] of [[320,568],[360,640],[375,667],[412,915],[430,932],[844,390]]){
    await c.setViewport(w,h,true,2);await sleep(180);await fit(w+'x'+h+' tune');
    await shot(`layout-${w}x${h}`);
    // Complete the same real-touch actions with no reload at each screen size.
    await hold();assert.match(await value('#result'),/开裂 1\/2/);
    await hold();assert.equal(await phase(),'push');await fit(w+'x'+h+' push');
    for(let i=0;i<3;i++){await waitZone();await tap('#action');}
    assert.equal(await phase(),'exit');await fit(w+'x'+h+' exit');await hold();
    await wait(()=>c.evaluate('!document.getElementById("report").hidden'),3000);
    const r=await rect('.report-card');assert.ok(r.x>=0&&r.right<=w&&r.y>=0&&r.bottom<=h,'report out of bounds');
    const restartRect=await rect('#report-restart');
    assert.ok(restartRect.y>=r.y&&restartRect.bottom<=r.bottom,'report restart clipped');
    await tap('#report-restart');await tap('#action');await wait(async()=>await phase()==='tune');
    await tap('#hz-up');await tap('#hz-up');
    console.log('FULL_TOUCH_FLOW_PASS:',w+'x'+h);
  }
  await c.setViewport(1366,768,false,1);await sleep(180);await fit('desktop 1366x768');await shot('desktop-tune');
  // Reduced motion keeps gameplay functional; its indicator remains visible.
  await c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await c.navigate(url);assert.equal(await phase(),'feed');
  assert.deepEqual(c.errors,[]);console.log('CONSOLE_ERRORS:',JSON.stringify(c.errors));
  console.log('MOBILE_COMIC_ALL_PASS');
 }finally{await c.close();}
})().catch(error=>{console.error('MOBILE_COMIC_FAIL',error);process.exitCode=1;});
