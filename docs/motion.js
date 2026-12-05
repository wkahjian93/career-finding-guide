/* iPhone feel: screen changes slide or fade (View Transitions; older browsers just switch at once),
   a pill slides behind the chosen tab, and taps show the press-down look on iPhone. Layout and wording are untouched. */
(function () {
  var reduced = function () { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); };
  // kind: 'push' (going deeper), 'back' (returning) or 'fade' (sibling tabs)
  window.motion = function (kind, fn) {
    if (!document.startViewTransition || reduced() || document.hidden || !kind) return fn();
    var de = document.documentElement; de.dataset.nav = kind;
    try {
      var vt = document.startViewTransition(function () { fn(); });
      vt.ready.catch(function () {}); vt.updateCallbackDone.catch(function () {});
      vt.finished.then(function () { if (de.dataset.nav === kind) delete de.dataset.nav; }, function () { delete de.dataset.nav; });
    } catch (e) { delete de.dataset.nav; fn(); }
  };
  /* the pill behind the selected tab of each tab row; it starts where the last one was, then slides */
  var SEGX = {};
  function segPills() {
    document.querySelectorAll('.tabs[role=tablist], .tabs.seg').forEach(function (seg, i) {
      var on = seg.querySelector(':scope > .tab[aria-selected="true"]'), pill = seg.querySelector(':scope > .seg-pill');
      var first = seg.querySelector(':scope > .tab') || {dataset: {}}, key = i + ':' + Object.keys(first.dataset).join(',');
      if (!on) { if (pill) pill.remove(); seg.classList.remove('pilled'); delete SEGX[key]; return; }
      var box = {x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight};
      if (!box.w) return;
      var fresh = !pill;
      if (fresh) { pill = document.createElement('i'); pill.className = 'seg-pill'; pill.setAttribute('aria-hidden', 'true'); seg.insertBefore(pill, seg.firstChild); seg.classList.add('pilled'); }
      var last = SEGX[key], place = function (b, anim) { pill.style.transition = anim ? '' : 'none'; pill.style.width = b.w + 'px'; pill.style.height = b.h + 'px'; pill.style.transform = 'translate3d(' + b.x + 'px,' + b.y + 'px,0)'; };
      if (fresh && last && (last.x !== box.x || last.y !== box.y) && !reduced()) { place(last, false); void pill.offsetWidth; place(box, true); }
      else place(box, !fresh);
      SEGX[key] = box;
    });
  }
  var queued = false;
  function queue() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; segPills(); }); }
  function watch() { var app = document.getElementById('app'); if (app && window.MutationObserver) new MutationObserver(queue).observe(app, {childList: true}); queue(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  window.addEventListener('resize', function () { SEGX = {}; document.querySelectorAll('.seg-pill').forEach(function (p) { p.remove(); }); queue(); });
  document.addEventListener('touchstart', function () {}, {passive: true});   // lets iPhone show :active (the press-down look)
})();
