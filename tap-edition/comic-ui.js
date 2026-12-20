// Keep the existing gameplay IDs; compose the mobile stage independently of its rules.
(() => {
  const workspace = document.querySelector('.workspace');
  workspace.prepend(document.querySelector('.metrics'), document.querySelector('.timeline'));
  const top = document.querySelector('.top');
  top.insertBefore(document.querySelector('.case-card'), document.querySelector('.top-right'));
  document.querySelector('.brand').innerHTML = '<span class="comic-logo">12Hz<small>肠道律动实验室</small></span>';
  const restart = document.getElementById('restart');
  restart.textContent = '↻';
  restart.setAttribute('aria-label', '重开当前实验');
  document.querySelector('.top-right').prepend(restart);
  document.getElementById('sound').setAttribute('aria-label', '切换音效');
  document.querySelector('.view').append(document.getElementById('result'));
  const canvas = document.getElementById('body');
  const density = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = 600 * density;
  canvas.height = 640 * density;
  canvas.setAttribute('aria-label', '可爱漫画人体透视窗，食物沿胃、小肠、大肠到达出口；目标圈标记当前结团位置');
})();
