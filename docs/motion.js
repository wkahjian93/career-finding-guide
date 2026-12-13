/* iPhone feel without the wait: a new screen is drawn at once, then its first cards ease in (style.css).
   A pill slides behind the chosen tab, and taps show the press-down look on iPhone. */
(function () {
  var timer = 0;
  // kind: 'push' (going deeper), 'back' (returning), 'fade' (sibling tabs) or '' (no movement)
  window.motion = function (kind, fn) {
    var app = document.getElementById('app');
    if (app && kind) app.dataset.nav = kind;
    fn();
    clearTimeout(timer);
    timer = setTimeout(function () { if (app) delete app.dataset.nav; }, 220);   // later redraws do not move
  };
  /* the pill behind the selected tab of each tab row; it starts where the last one was, then slides */
  var SEGX = {};
  function segPills() {
    var rows = [].slice.call(document.querySelectorAll('.tabs[role=tablist], .tabs.seg')).map(function (seg, i) {
      var on = seg.querySelector(':scope > .tab[aria-selected="true"]'), first = seg.querySelector(':scope > .tab') || {dataset: {}};
      return {seg: seg, key: i + ':' + Object.keys(first.dataset).join(','), box: on && {x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight}};
    });   // measure everything first, then draw, so the browser lays the page out once
    rows.forEach(function (r) {
      var pill = r.seg.querySelector(':scope > .seg-pill'), last = SEGX[r.key];
      if (!r.box || !r.box.w) { if (pill) pill.remove(); r.seg.classList.remove('pilled'); delete SEGX[r.key]; return; }
      if (!pill) { pill = document.createElement('i'); pill.className = 'seg-pill'; pill.setAttribute('aria-hidden', 'true'); r.seg.insertBefore(pill, r.seg.firstChild); r.seg.classList.add('pilled'); }
      var at = function (b) { return 'translate3d(' + b.x + 'px,' + b.y + 'px,0)'; };
      pill.style.width = r.box.w + 'px'; pill.style.height = r.box.h + 'px';
      if (last && last.x !== r.box.x) { pill.style.transform = at(last); requestAnimationFrame(function () { pill.style.transform = at(r.box); }); }
      else pill.style.transform = at(r.box);
      SEGX[r.key] = r.box;
    });
  }
  var queued = false;
  function queue() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; segPills(); }); }
  function watch() { var app = document.getElementById('app'); if (app && window.MutationObserver) new MutationObserver(queue).observe(app, {childList: true}); queue(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  window.addEventListener('resize', function () { SEGX = {}; queue(); });
  document.addEventListener('touchstart', function () {}, {passive: true});   // lets iPhone show :active (the press-down look)
})();
