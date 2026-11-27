// The photographs and sharing controls also work on devices without WebGL 2.
(() => {
  const byId = id => document.getElementById(id);
  const info = {entry:['entry','A6 入口街景'],all:['all','长江智谷园区鸟瞰'],top:['top','长江智谷总平面']};
  let active = 'entry', waitTimer, toastTimer, ready = false, fallback = false, stills = false;
  const api = window.parkUI = {};
  function toast(message) {
    clearTimeout(toastTimer);
    byId('notice').textContent = message;
    toastTimer = setTimeout(() => byId('notice').textContent = '', 4200);
  }
  function updateButtons() {
    document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed',button.dataset.view === active));
    byId('scene').classList.toggle('stills',stills || fallback);
    byId('gallery').textContent = stills ? '回到漫游' : '看图片';
    byId('gallery').setAttribute('aria-pressed',stills);
    byId('trees').disabled = !ready || stills || fallback;
    byId('building').disabled = !ready || stills || fallback;
    byId('hint').textContent = fallback || stills ? '可切换下方三个视角查看园区实景渲染' : '拖动旋转 · 滚动或双指缩放';
  }
  function showView(key, save) {
    if (!(key in info) && (fallback || stills)) key = 'entry';
    active = key;
    const base = info[key] || info.entry;
    byId('phonePhoto').srcset = './img/' + base[0] + '-mobile.jpg';
    byId('photo').src = './img/' + base[0] + '.jpg';
    byId('photo').alt = base[1];
    byId('building').value = key in info ? '' : key;
    if (save && decodeURIComponent(location.hash.slice(1)) !== key) history.replaceState(null,'','#' + encodeURIComponent(key));
    if (ready && !fallback) window.parkScene.setView(key);
    updateButtons();
  }
  api.ready = () => {
    ready = true;
    clearTimeout(waitTimer);
    byId('loading').textContent = '';
    byId('scene').classList.add('live');
    byId('gallery').disabled = false;
    showView(decodeURIComponent(location.hash.slice(1)) || active,false);
  };
  api.fail = message => {
    clearTimeout(waitTimer); fallback = true;
    byId('loading').textContent = message || '当前设备以图片方式浏览';
    byId('gallery').hidden = true;
    byId('trees').hidden = true;
    showView(active,false);
  };
  api.progress = msg => {if (!fallback) byId('loading').textContent = msg;};
  api.restore = () => {fallback = false; byId('gallery').hidden = byId('trees').hidden = false;};
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => showView(b.dataset.view,true));
  byId('building').onchange = e => showView(e.target.value || 'entry',true);
  byId('trees').onclick = e => e.currentTarget.setAttribute('aria-pressed',window.parkScene.toggleTrees());
  byId('gallery').onclick = () => {stills = !stills; if (stills && !(active in info)) showView('entry',true); updateButtons();};
  byId('share').onclick = async () => {
    if (navigator.share) {
      try {await navigator.share({title:document.title,url:location.href}); return;}
      catch (error) {if(error.name === 'AbortError') return;}
    }
    try {await navigator.clipboard.writeText(location.href);toast('链接已复制，可粘贴给微信好友');}
    catch {toast(/MicroMessenger/i.test(navigator.userAgent) ? '请使用微信右上角菜单发送给朋友' : '可复制地址栏中的链接分享');}
  };
  window.addEventListener('hashchange',() => showView(decodeURIComponent(location.hash.slice(1)) || 'entry',false));
  showView(decodeURIComponent(location.hash.slice(1)) || 'entry',false);
  waitTimer = setTimeout(() => {if (!ready) {byId('loading').textContent='模型仍在载入，可先切换视角看图';}}, 20000);
  window.dispatchEvent(new Event('park-ui-ready'));
})();
