/* Makes a real PDF on the phone. window.print() does nothing when the app is opened from an iPhone home screen,
   so the pages are drawn here (A4, with the phone's own fonts, so Chinese works) and packed into a PDF file.
   CFGReport.build(blocks, {footer, logo}) -> Promise<{pdf: Blob, pages: [Blob]}>
   Blocks: {k: 'title'|'h2'|'h3'|'p'|'small'|'li', t: text or [[text, bold], ...]}, {k: 'gap'},
   {k: 'head', code, chips: [[text, tone]], facts: [[label, value]], score}, {k: 'table', head, rows: [{label, cells, tone, top}]},
   {k: 'bar', cur, ideal}. */
(function () {
  var W = 1240, H = 1754, M = 96, FOOT = 70, INK = '#2a2118', SOFT = '#5e5140', RULE = '#c9b78f', PEN = '#23395b', STAMP = '#7b1f2b';
  var FAMILY = 'Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", "Noto Serif CJK SC", SimSun, serif';
  var STYLE = {title: [46, 1, PEN, 10], h2: [32, 1, PEN, 12], h3: [26, 1, PEN, 8], p: [24, 0, INK, 10], small: [20, 0, SOFT, 8], li: [24, 0, INK, 6]};
  var TONE = {strong: ['#e4ecdc', '#2f5d46'], in: ['#e4ecdc', '#2f5d46'], explore: ['#f8ecd0', '#7a4e0c'], pending: ['#f8ecd0', '#7a4e0c'], low: ['#e6dcc6', SOFT], out: ['#f8e3dc', '#9c1c1c']};

  function build(blocks, opt) {
    var pages = [], g, y;
    function font(size, bold) { return (bold ? '700 ' : '400 ') + size + 'px ' + FAMILY; }
    function newPage() {
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
      pages.push(c); y = M;
    }
    function need(h) { if (y + h > H - M - FOOT) newPage(); }

    // words for Latin text, single characters for Chinese; punctuation stays with the character before it
    function tokens(t) {
      var out = [];
      (typeof t === 'string' ? [[t, false]] : t).forEach(function (s) {
        (String(s[0]).match(/\s+|[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+/g) || []).forEach(function (w) {
          if (/^[，。、；：？！）」』”’》;,.:!?)]+$/.test(w) && out.length) out[out.length - 1].t += w; else out.push({t: w, b: !!s[1]});
        });
      });
      return out;
    }
    function lines(t, size, bold, width) {
      var rows = [], row = [], used = 0;
      function push() { rows.push(row); row = []; used = 0; }
      tokens(t).forEach(function (w) {
        g.font = font(size, bold || w.b);
        var n = g.measureText(w.t).width;
        if (used + n > width && used && !/^\s+$/.test(w.t)) push();
        while (n > width) {   // a link or a word longer than the line
          var k = w.t.length; while (k > 1 && g.measureText(w.t.slice(0, k)).width > width) k--;
          row.push({t: w.t.slice(0, k), b: w.b, x: 0}); push(); w = {t: w.t.slice(k), b: w.b}; n = g.measureText(w.t).width;
        }
        if (!used && /^\s+$/.test(w.t)) return;
        row.push({t: w.t, b: w.b, x: used}); used += n;
      });
      if (row.length) push();
      return rows;
    }
    function text(t, style, indent, bullet) {
      var size = style[0], lh = Math.round(size * 1.45), rows = lines(t, size, style[1], W - 2 * M - (indent || 0));
      if (style === STYLE.h2 || style === STYLE.h3) need(lh + 110);   // a heading never sits alone at the foot of a page
      rows.forEach(function (r, i) {
        need(lh); y += lh; g.fillStyle = style[2];
        if (bullet && !i) { g.beginPath(); g.arc(M + 12, y - size * .34, 4.5, 0, 7); g.fill(); }
        r.forEach(function (w) { g.font = font(size, style[1] || w.b); g.fillText(w.t, M + (indent || 0) + w.x, y); });
      });
      y += style[3];
    }
    function hexagon(s, cx, cy, r, mark) {
      var ring = 'RIASEC'.split('');
      function path(f) { g.beginPath(); ring.forEach(function (t, i) { var a = (-90 + i * 60) * Math.PI / 180, k = f(t); g[i ? 'lineTo' : 'moveTo'](cx + r * k * Math.cos(a), cy + r * k * Math.sin(a)); }); g.closePath(); }
      g.lineWidth = 1.5; g.strokeStyle = RULE;
      [.25, .5, .75, 1].forEach(function (k) { path(function () { return k; }); g.stroke(); });
      path(function (t) { return Math.max(.03, s.types[t].pct / 100); });
      g.fillStyle = 'rgba(123,31,43,.2)'; g.fill(); g.lineWidth = 3; g.strokeStyle = STAMP; g.stroke();
      g.textAlign = 'center'; g.font = font(20, 1);
      ring.forEach(function (t, i) { var a = (-90 + i * 60) * Math.PI / 180; g.fillStyle = (mark || 'ESC').indexOf(t) < 0 ? SOFT : STAMP; g.fillText(t + ' ' + s.types[t].pct + '%', cx + r * 1.27 * Math.cos(a), cy + r * 1.2 * Math.sin(a) + 7); });
      g.textAlign = 'left';
    }
    function head(b) {
      need(380);
      var top = y; hexagon(b.score, W - M - 200, top + 190, 130, b.mark);
      y = top + 76; g.font = font(60, 1); g.fillStyle = INK; g.fillText(b.code, M, y);
      var x = M; y += 26;
      (b.chips || []).forEach(function (c) {
        g.font = font(20, 1); var w = g.measureText(c[0]).width + 32, tone = TONE[c[1]] || TONE.low;
        g.fillStyle = tone[0]; g.fillRect(x, y, w, 38); g.fillStyle = tone[1]; g.fillText(c[0], x + 16, y + 26); x += w + 12;
      });
      y += 74;
      (b.facts || []).forEach(function (f) {
        g.font = font(22); g.fillStyle = SOFT; g.fillText(f[0], M, y); g.font = font(22, 1); g.fillStyle = INK; g.fillText(String(f[1]), M + 290, y);
        g.fillStyle = RULE; g.fillRect(M, y + 14, 620, 1); y += 46;
      });
      y = Math.max(y, top + 390);
    }
    function table(b) {
      var first = 380, w = (W - 2 * M - first) / b.head.length, rh = 46;
      need(rh * Math.min(b.rows.length + 1, 12));
      function row(label, cells, bold, fill, top) {
        need(rh);
        if (fill) { g.fillStyle = fill; g.fillRect(M, y, W - 2 * M, rh); }
        g.font = font(21, bold); g.fillStyle = INK; g.fillText(label, M + 10, y + 31); g.textAlign = 'center';
        cells.forEach(function (c, i) {
          if (top && top[i]) { g.fillStyle = '#cfe0c4'; g.fillRect(M + first + i * w, y, w, rh); }
          g.fillStyle = INK; g.fillText(String(c), M + first + (i + .5) * w, y + 31);
        });
        g.textAlign = 'left'; g.fillStyle = RULE; g.fillRect(M, y + rh - 1, W - 2 * M, 1); y += rh;
      }
      row('', b.head, 1);
      b.rows.forEach(function (r) { row(r.label, r.cells, r.tone === 'total' || r.tone === 'sub', r.tone === 'sub' ? '#f0e6cf' : '', r.top); });
      y += 14;
    }
    function bar(b) {
      need(44);
      [[b.cur, SOFT], [b.ideal, STAMP]].forEach(function (v) {
        g.fillStyle = '#e6dcc6'; g.fillRect(M, y + 4, W - 2 * M, 13); g.fillStyle = v[1]; g.fillRect(M, y + 4, (W - 2 * M) * v[0] / 10, 13); y += 19;
      });
      y += 6;
    }

    return loadLogo(opt.logo).then(function (logo) {
      newPage();
      if (logo) { var lh = 92; g.drawImage(logo, M, M - 30, lh * logo.width / logo.height, lh); y = M + lh - 10; }
      blocks.forEach(function (b) {
        if (b.k === 'gap') { y += 20; return; }
        if (b.k === 'head') return head(b);
        if (b.k === 'table') return table(b);
        if (b.k === 'bar') return bar(b);
        if (b.k === 'li') return text(b.t, STYLE.li, 32, true);
        if (b.k === 'h2') { y += 16; text(b.t, STYLE.h2); g.fillStyle = RULE; g.fillRect(M, y - 6, W - 2 * M, 2); y += 10; return; }
        text(b.t, STYLE[b.k]);
      });
      pages.forEach(function (c, i) {
        var f = c.getContext('2d'), t = opt.footer + '   ' + (i + 1) + ' / ' + pages.length;
        f.fillStyle = RULE; f.fillRect(M, H - M - 18, W - 2 * M, 1); f.font = font(18); f.fillStyle = SOFT; f.textAlign = 'left'; f.fillText(t, M, H - M + 14);
      });
      return Promise.all(pages.map(function (c) { return new Promise(function (ok, no) { c.toBlob(function (b) { c.width = c.height = 0; b ? ok(b) : no(new Error('page')); }, 'image/jpeg', .88); }); }));
    }).then(function (blobs) {
      return pack(blobs).then(function (pdf) { return {pdf: pdf, pages: blobs}; });
    });
  }

  function loadLogo(src) {
    return new Promise(function (ok) { if (!src) return ok(null); var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = src; });
  }

  /* the smallest PDF that works everywhere: one full-page picture on each A4 page */
  function pack(blobs) {
    return Promise.all(blobs.map(function (b) { return b.arrayBuffer(); })).then(function (bufs) {
      var parts = [], at = 0, offs = [], enc = new TextEncoder();
      function put(v) { if (typeof v === 'string') v = enc.encode(v); parts.push(v); at += v.byteLength; }
      function obj(n, body) { offs[n] = at; put(n + ' 0 obj\n' + body + '\nendobj\n'); }
      put('%PDF-1.4\n');
      obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
      obj(2, '<< /Type /Pages /Count ' + bufs.length + ' /Kids [' + bufs.map(function (b, i) { return (3 + i * 3) + ' 0 R'; }).join(' ') + '] >>');
      bufs.forEach(function (buf, i) {
        var n = 3 + i * 3, draw = 'q 595 0 0 842 0 0 cm /P Do Q';
        obj(n, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /P ' + (n + 2) + ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>');
        obj(n + 1, '<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream');
        offs[n + 2] = at;
        put((n + 2) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + W + ' /Height ' + H + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + buf.byteLength + ' >>\nstream\n');
        put(new Uint8Array(buf)); put('\nendstream\nendobj\n');
      });
      var start = at, count = 3 + bufs.length * 3;
      put('xref\n0 ' + count + '\n0000000000 65535 f \n');
      for (var i = 1; i < count; i++) put(('000000000' + offs[i]).slice(-10) + ' 00000 n \n');
      put('trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n');
      return new Blob(parts, {type: 'application/pdf'});
    });
  }
  /* The candidate's own copy: the same things as result.html and nothing more.
     Never add the fit band, agent match, assessment, Qualified / Disqualified, comments, notes or contact details here:
     those are for the team only. Always bilingual, whatever language the team app is set to. */
  function candidate(name, answers, nbri, agent) {
    var out = [], add = function (k, t) { out.push({k: k, t: t}); };
    add('title', name);
    add('small', 'Your Career Finding Guide results · 你的职涯探索结果');
    if (agent) add('small', 'Shared with you by ' + agent + ' · 由 ' + agent + ' 分享给你');
    if (answers) {
      var s = cfgScore(answers, CFG_ITEMS), top = s.order.slice(0, 3);
      add('h2', 'Your Holland code · 你的霍兰德代码');
      out.push({k: 'head', code: s.code, score: s, mark: top.join('')});
      add('small', 'Your three strongest interest types, in order. They show what kind of work tends to energise you.');
      add('small', '你最强的三个兴趣类型（依次排列），显示哪类工作较能带给你动力。');
      top.forEach(function (t, i) {
        var n = CFG_NAMES[t], p = CFG_PUBLIC[t];
        add('h3', (i + 1) + '. ' + n[0] + ' (' + t + ') ' + n[1]);
        add('p', p[0]); add('p', p[1]);
        out.push({k: 'small', t: [['Careers people like you often enjoy: ', true], [p[2], false]]});
        out.push({k: 'small', t: [['与你相似的人常喜欢的职业：', true], [p[3], false]]});
        out.push({k: 'gap'});
      });
      add('small', 'This shows your interests and how you see your strengths. It is not a test you pass or fail.');
      add('small', '这反映你的兴趣和你如何看待自己的强项，并不是考试，没有及格或不及格。');
    }
    var w = nbri ? nbriSummary(nbri) : null;
    if (w) {
      add('h2', 'What matters most to you · 对你最重要的事');
      w.rows.forEach(function (r) {
        out.push({k: 'p', t: [['#' + r.rank + ' ' + r.label[0] + (r.label[1] !== r.label[0] ? ' ' + r.label[1] : '') + '  ', true],
          ['Today 现在 ' + r.cur + ' / 10 → Your ideal 你的理想 ' + r.ideal + ' / 10', false]]});
        out.push({k: 'bar', cur: r.cur, ideal: r.ideal});
        if (r.ten) add('small', '“' + r.ten + '”');
        out.push({k: 'gap'});
      });
      add('small', 'The gap between today and your ideal is worth talking about. Your next conversation can start there.');
      add('small', '现在与理想之间的差距值得好好聊聊，下一次对谈可以从这里开始。');
    }
    return out;
  }
  window.CFGReport = {build: build, candidate: candidate};

})();
