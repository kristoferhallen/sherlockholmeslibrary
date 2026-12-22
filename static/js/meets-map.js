/* Map of the Holmes universe (Sherlock Meets).
   Reads the JSON written by layouts/partials/meets-map.html and shows it in
   two views:
   - Network: figures (portraits) linked to the books they appear in. Figures
     that share books form the web at the top, laid out by a small force
     simulation with a fixed seed (same map on every visit). Figures that only
     appear in their own books get a tidy row below.
   - Table: figures as rows, books as columns, a dot where they meet.
   Filters (group, rating 8+), a random pick and a "case file" card work in
   both views. No libraries. */
(function () {
  var host = document.getElementById('meets-map');
  var dataEl = document.getElementById('meets-map-data');
  if (!host || !dataEl) return;
  var data;
  try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var root = host.closest('.meets-map');
  var matrixHost = document.getElementById('meets-matrix');
  var card = document.getElementById('meets-card');
  var cardHint = card ? card.innerHTML : '';

  var NS = 'http://www.w3.org/2000/svg';
  var groupTitle = {};
  (data.groups || []).forEach(function (g) { groupTitle[g.id] = g.title; });
  var bookById = {};
  data.books.forEach(function (b) { bookById[b.id] = b; });

  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function h(tag, attrs, parent, text) {
    var n = document.createElement(tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }

  // Shorter book labels: drop the "Sherlock Holmes and the" that most titles share.
  function shortTitle(t, max) {
    max = max || 30;
    // "Holmes and Count Dracula" rather than "Count Dracula", so a book is not mistaken for the figure.
    var s = t.replace(/^Sherlock Holmes:\s+/i, '')
             .replace(/^Sherlock Holmes\b/i, 'Holmes')
             .replace(/Adventure of the /i, '')
             .replace(/^The Strange Case of the /i, '');
    return s.length > max ? s.slice(0, max - 2).replace(/\s+\S*$/, '') + '…' : s;
  }
  function gradeClass(g) {
    return g >= 10 ? 'grade-top' : g >= 7 ? 'grade-high' : g < 5 ? 'grade-low' : 'grade-mid';
  }

  // Portraits show Holmes on the left and the figure on the right, but where
  // the figure stands varies. Find it (dark pixels in the right part of the
  // image) and centre the circle on its head and shoulders.
  var fits = {};
  function measure(src, done) {
    if (fits[src]) { if (fits[src].ready) done(fits[src]); else fits[src].wait.push(done); return; }
    var f = fits[src] = { wait: [done] };
    var im = new Image();
    im.onload = function () {
      var w = im.naturalWidth, h = im.naturalHeight;
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var ctx = c.getContext('2d');
      ctx.drawImage(im, 0, 0);
      var px;
      try { px = ctx.getImageData(0, 0, w, h).data; } catch (e) { return; }
      var x0 = Math.floor(w * 0.5), top = h, bottom = -1;
      function dark(x, y) {
        var i = (y * w + x) * 4;
        return px[i + 3] > 128 && px[i] + px[i + 1] + px[i + 2] < 300;
      }
      for (var y = 0; y < h; y++) for (var x = x0; x < w; x++) {
        if (dark(x, y)) { if (y < top) top = y; bottom = y; break; }
      }
      if (bottom < 0) return;
      var figH = bottom - top;
      // Mean x of dark pixels in the upper third: the head and chest, not an outstretched arm.
      var sx = 0, n = 0, lim = top + figH * 0.35;
      for (y = top; y < lim; y++) for (x = x0; x < w; x++) if (dark(x, y)) { sx += x; n++; }
      if (!n) return;
      f.w = w; f.h = h; f.cx = sx / n; f.top = top; f.figH = figH; f.ready = true;
      f.wait.forEach(function (cb) { cb(f); });
    };
    im.src = src;
  }
  function fitPortrait(img, src, R) {
    measure(src, function (f) {
      // The circle shows the top 55 % of the figure.
      var s = (2 * R) / (f.figH * 0.55);
      var cy = f.top + f.figH * 0.26;
      img.setAttribute('preserveAspectRatio', 'none');
      img.setAttribute('width', (f.w * s).toFixed(1));
      img.setAttribute('height', (f.h * s).toFixed(1));
      img.setAttribute('x', (-f.cx * s).toFixed(1));
      img.setAttribute('y', (-cy * s).toFixed(1));
    });
  }

  // ---- Filters ----
  var state = { view: 'network', groups: {}, minGrade: 0 };
  (data.groups || []).forEach(function (g) { state.groups[g.id] = true; });

  // The figures and books left after the filters. A figure whose books are
  // all filtered out is dropped too.
  function visible() {
    var books = {}, figures = [];
    data.figures.forEach(function (f) {
      if (!state.groups[f.group]) return;
      var ids = f.books.filter(function (id) {
        var b = bookById[id];
        return b && b.grade >= state.minGrade;
      });
      if (!ids.length) return;
      figures.push({ name: f.name, group: f.group, href: f.href, image: f.image, books: ids });
      ids.forEach(function (id) { books[id] = bookById[id]; });
    });
    var list = [];
    for (var id in books) list.push(books[id]);
    return { figures: figures, books: list };
  }

  // ---- Case file card ----
  function bookFigures(id, v) {
    return v.figures.filter(function (f) { return f.books.indexOf(id) >= 0; });
  }
  function showFigure(f, v) {
    if (!card) return;
    card.textContent = '';
    h('p', { class: 'mm-card-kicker mm-card-kicker--' + f.group }, card, groupTitle[f.group] || '');
    var t = h('h2', { class: 'mm-card-title' }, card);
    h('a', { href: f.href }, t, f.name);
    var all = (data.figures.filter(function (x) { return x.name === f.name; })[0] || f).books;
    h('p', { class: 'mm-card-meta' }, card, 'Meets Holmes in ' + all.length + (all.length === 1 ? ' book' : ' books'));
    var ul = h('ul', { class: 'mm-card-books' }, card);
    all.forEach(function (id) {
      var b = bookById[id]; if (!b) return;
      var li = h('li', {}, ul);
      var a = h('a', { href: b.url }, li);
      if (b.cover) h('img', { src: b.cover, alt: '', width: 24, loading: 'lazy' }, a);
      h('span', {}, a, b.title);
      if (b.grade) h('b', { class: 'mm-card-grade ' + gradeClass(b.grade) }, a, String(b.grade));
    });
    h('a', { class: 'mm-card-more', href: f.href }, card, 'Read about ' + f.name + ' →');
  }
  function showBook(b, v) {
    if (!card) return;
    card.textContent = '';
    h('p', { class: 'mm-card-kicker' }, card, 'Book');
    var head = h('div', { class: 'mm-card-book' }, card);
    if (b.cover) h('img', { src: b.cover, alt: '', width: 56, loading: 'lazy' }, head);
    var txt = h('div', {}, head);
    var t = h('h2', { class: 'mm-card-title' }, txt);
    h('a', { href: b.url }, t, b.title);
    var meta = [b.author, b.year || ''].filter(Boolean).join(', ');
    if (meta) h('p', { class: 'mm-card-meta' }, txt, meta);
    if (b.series) h('p', { class: 'mm-card-meta' }, txt, b.series);
    if (b.grade) h('p', { class: 'mm-card-meta' }, txt, 'Rated ').appendChild(
      h('b', { class: 'mm-card-grade ' + gradeClass(b.grade) }, null, b.grade + '/10'));
    var figs = data.figures.filter(function (f) { return f.books.indexOf(b.id) >= 0; });
    h('p', { class: 'mm-card-meta mm-card-label' }, card, 'Holmes meets');
    var ul = h('ul', { class: 'mm-card-figs' }, card);
    figs.forEach(function (f) {
      var li = h('li', { class: 'mm-card-fig--' + f.group }, ul);
      h('a', { href: f.href }, li, f.name);
    });
    h('a', { class: 'mm-card-more', href: b.url }, card, 'Read the review →');
  }
  function clearCard() { if (card) card.innerHTML = cardHint; }

  // ---- Network view ----
  var net = null;   // { nodes, focus(id), blur() } for the current drawing

  function buildNetwork(v) {
    var W = Math.max(300, host.clientWidth);
    var narrow = W < 640;
    var R = narrow ? 20 : 25;            // portrait radius
    var seed = 7;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

    host.textContent = '';
    if (!v.figures.length) {
      h('p', { class: 'mm-empty' }, host, 'No crossovers match these filters.');
      net = null;
      return;
    }

    // ---- Graph ----
    var nodes = [], byId = {}, links = [];
    v.figures.forEach(function (f) {
      var n = { id: 'f:' + f.name, kind: 'figure', f: f, r: R, adj: [] };
      nodes.push(n); byId[n.id] = n;
    });
    v.books.forEach(function (b) {
      var n = { id: 'b:' + b.id, kind: 'book', b: b, deg: 0, adj: [], label: shortTitle(b.title) };
      nodes.push(n); byId[n.id] = n;
    });
    v.figures.forEach(function (f) {
      f.books.forEach(function (id) {
        var s = byId['f:' + f.name], t = byId['b:' + id];
        if (!s || !t) return;
        links.push({ s: s, t: t }); t.deg++; s.adj.push(t); t.adj.push(s);
      });
    });
    nodes.forEach(function (n) {
      if (n.kind === 'book') n.r = 5 + Math.min(n.deg, 6) * 1.6;
      // Room around each node: portrait and name, or dot and label.
      n.rx = n.kind === 'figure' ? Math.max(R + 10, n.f.name.length * (narrow ? 3.4 : 3.7)) : Math.max(n.r + 10, n.label.length * 3.2);
      n.ry = n.kind === 'figure' ? R + 22 : n.r + 17;
    });

    // ---- Split into the shared web and the single meetings ----
    var comp = [], seen = {};
    nodes.forEach(function (n) {
      if (seen[n.id]) return;
      var c = [], stack = [n]; seen[n.id] = true;
      while (stack.length) {
        var m = stack.pop(); c.push(m);
        m.adj.forEach(function (o) { if (!seen[o.id]) { seen[o.id] = true; stack.push(o); } });
      }
      comp.push(c);
    });
    comp.sort(function (a, b) { return b.length - a.length; });
    // A "web" needs at least two figures; otherwise everything goes in the row.
    var web = comp[0].filter(function (n) { return n.kind === 'figure'; }).length > 1 ? comp[0] : [];
    var islands = web.length ? comp.slice(1) : comp;

    // ---- Lay out the web ----
    // The start height is a guess; the real height comes from where the nodes end up.
    var webW = W, guessH = Math.round(narrow ? W * 1.6 : W * 0.6);
    var cx = webW / 2, cy = guessH / 2;
    var webLinks = links.filter(function (l) { return web.indexOf(l.s) >= 0; });
    var PAD = 6;

    function overlap(a, b) {
      // How far two nodes' rectangles of room overlap, as a push vector.
      var dx = b.x - a.x, dy = b.y - a.y;
      var ox = a.rx + b.rx + PAD - Math.abs(dx), oy = a.ry + b.ry + PAD - Math.abs(dy);
      if (ox <= 0 || oy <= 0) return null;
      return ox < oy ? { x: (dx < 0 ? -1 : 1) * ox, y: 0 } : { x: 0, y: (dy < 0 ? -1 : 1) * oy };
    }

    function step(alpha, collideOnly) {
      for (var i = 0; i < web.length; i++) {
        var a = web[i];
        for (var j = i + 1; j < web.length; j++) {
          var b = web[j];
          if (!collideOnly) {
            var dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy || 0.01, d = Math.sqrt(d2);
            var f = 4000 * alpha / d2;
            a.vx -= dx / d * f; a.vy -= dy / d * f; b.vx += dx / d * f; b.vy += dy / d * f;
          }
          var o = overlap(a, b);
          if (o) {
            var k = collideOnly ? 0.9 : 0.15;
            a.vx -= o.x * k; a.vy -= o.y * k; b.vx += o.x * k; b.vy += o.y * k;
          }
        }
      }
      if (!collideOnly) {
        webLinks.forEach(function (l) {
          var dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
          var len = l.t.deg === 1 ? 60 : 110;   // a book with one figure stays close to it
          var k = (d - len) * 0.09 * alpha;
          l.s.vx += dx / d * k; l.s.vy += dy / d * k;
          l.t.vx -= dx / d * k; l.t.vy -= dy / d * k;
        });
      }
      web.forEach(function (n) {
        if (!collideOnly) {
          n.vx += (cx - n.x) * 0.003 * alpha;
          n.vy += (cy - n.y) * 0.01 * alpha;
        }
        n.x += n.vx * 0.5; n.y += n.vy * 0.5;
        n.vx *= 0.5; n.vy *= 0.5;
        // Keep inside the width. The height has a soft edge: nodes are pulled
        // back towards the frame but never crushed against it, and the
        // drawing grows to fit wherever they end up.
        n.x = Math.max(n.rx + 4, Math.min(webW - n.rx - 4, n.x));
        var lo = n.ry + 8, hi = guessH - n.ry - 4;
        if (n.y < lo) n.vy += (lo - n.y) * 0.08;
        else if (n.y > hi) n.vy -= (n.y - hi) * 0.08;
      });
    }
    // Lines that cross make the web hard to read. Try a few starting points
    // and keep the layout with the fewest crossings and shortest lines.
    function cross(p, q, r, s) {
      function o(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
      if (p === r || p === s || q === r || q === s) return false;
      return o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0;
    }
    function score() {
      var c = 0, len = 0;
      for (var i = 0; i < webLinks.length; i++) {
        var a = webLinks[i];
        len += Math.hypot(a.t.x - a.s.x, a.t.y - a.s.y);
        for (var j = i + 1; j < webLinks.length; j++) {
          var b = webLinks[j];
          if (cross(a.s, a.t, b.s, b.t)) c++;
        }
      }
      var lap = 0;
      for (i = 0; i < web.length; i++) for (j = i + 1; j < web.length; j++) if (overlap(web[i], web[j])) lap++;
      return lap * 2000 + c * 400 + len;
    }
    var webH = 0;
    if (web.length) {
      var best = null, bestScore = Infinity;
      for (var attempt = 0; attempt < 16; attempt++) {
        web.forEach(function (n) {
          // Figures start on a ring, books in the middle.
          var ang = rand() * Math.PI * 2, rad = n.kind === 'figure' ? 0.42 : 0.15 * rand();
          n.x = cx + Math.cos(ang) * webW * rad;
          n.y = cy + Math.sin(ang) * guessH * rad;
          n.vx = n.vy = 0;
        });
        for (var it = 0, alpha = 1; it < 500; it++, alpha *= 0.992) step(alpha, false);
        for (it = 0; it < 300; it++) step(0, true);
        var sc = score();
        if (sc < bestScore) { bestScore = sc; best = web.map(function (n) { return [n.x, n.y]; }); }
      }
      web.forEach(function (n, i) { n.x = best[i][0]; n.y = best[i][1]; });
      // Move the web to the top and make the drawing as tall as it needs.
      var minY = Infinity, maxY = -Infinity;
      web.forEach(function (n) { minY = Math.min(minY, n.y - n.ry); maxY = Math.max(maxY, n.y + n.ry); });
      web.forEach(function (n) { n.y += 14 - minY; });
      webH = Math.round(maxY - minY + 24);
    }

    // ---- Lay out the single meetings in a grid below ----
    var cols = narrow ? 2 : Math.max(4, Math.floor(W / 200));
    var cellW = W / cols;
    var top = web.length ? webH + 34 : 10;
    var cellH = 0;
    islands.forEach(function (c) {
      var books = c.filter(function (n) { return n.kind === 'book'; });
      cellH = Math.max(cellH, R * 2 + 40 + books.length * 34);
    });
    islands.forEach(function (c, i) {
      var col = i % cols, row = Math.floor(i / cols);
      var x = cellW * (col + 0.5), y = top + row * cellH + R + 6;
      var fig = c.filter(function (n) { return n.kind === 'figure'; });
      var books = c.filter(function (n) { return n.kind === 'book'; });
      fig.forEach(function (n, k) { n.x = x + (k - (fig.length - 1) / 2) * 90; n.y = y; });
      books.forEach(function (n, k) { n.x = x; n.y = y + R + 42 + k * 34; });
    });
    var rows = Math.ceil(islands.length / cols);
    var H = islands.length ? top + rows * cellH : webH;

    // ---- Draw ----
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'meets-map-svg' }, host);
    var defs = el('defs', {}, svg);
    el('circle', { r: R }, el('clipPath', { id: 'mm-clip' }, defs));
    if (islands.length && web.length) {
      el('line', { x1: 16, x2: W - 16, y1: webH + 6, y2: webH + 6, class: 'mm-divider' }, svg);
      el('text', { x: W / 2, y: webH + 24, 'text-anchor': 'middle', class: 'mm-caption' }, svg)
        .textContent = 'Met in their own books';
    }
    var gLinks = el('g', {}, svg);
    var gNodes = el('g', {}, svg);

    links.forEach(function (l) {
      l.el = el('line', { x1: l.s.x, y1: l.s.y, x2: l.t.x, y2: l.t.y, class: 'mm-link' }, gLinks);
    });

    nodes.forEach(function (n) {
      var a = el('a', { class: 'mm-node mm-' + n.kind + (n.f ? ' mm-' + n.f.group : ''),
                        transform: 'translate(' + n.x.toFixed(1) + ',' + n.y.toFixed(1) + ')' }, gNodes);
      n.el = a;
      if (n.kind === 'figure') {
        a.setAttribute('href', n.f.href);
        el('title', {}, a).textContent = n.f.name;
        el('circle', { r: R + 3, class: 'mm-ring' }, a);
        el('circle', { r: R, class: 'mm-face' }, a);
        if (n.f.image) {
          // Portraits are wide (Holmes left, the figure right): show the figure.
          var ih = R * 3.4, iw = ih * 16 / 9;
          var img = el('image', { href: n.f.image, x: -iw * 0.63, y: -ih * 0.5, width: iw, height: ih,
                        'clip-path': 'url(#mm-clip)', preserveAspectRatio: 'xMidYMid slice' }, a);
          fitPortrait(img, n.f.image, R);
        } else {
          el('text', { class: 'mm-initial', 'text-anchor': 'middle', dy: '0.35em' }, a).textContent = '?';
        }
        el('text', { class: 'mm-label mm-label-figure', 'text-anchor': 'middle', y: R + 16 }, a).textContent = n.f.name;
      } else {
        a.setAttribute('href', n.b.url);
        el('title', {}, a).textContent = n.b.title + (n.b.grade ? ' (' + n.b.grade + '/10)' : '');
        el('circle', { r: n.r, class: 'mm-dot' }, a);
        el('text', { class: 'mm-label mm-label-book', 'text-anchor': 'middle', y: n.r + 13 }, a).textContent = n.label;
      }
    });

    // ---- Highlight a node and everything linked to it ----
    var current = null, pinned = null;
    function focus(node) {
      current = node;
      var on = {};
      on[node.id] = true;
      node.adj.forEach(function (o) { on[o.id] = true; });
      links.forEach(function (l) { l.el.classList.toggle('is-on', l.s === node || l.t === node); });
      svg.classList.add('has-focus');
      nodes.forEach(function (n) { n.el.classList.toggle('is-on', !!on[n.id]); });
      if (node.kind === 'figure') showFigure(node.f, v); else showBook(node.b, v);
    }
    function blur() {
      if (pinned) { focus(pinned); return; }
      current = null;
      svg.classList.remove('has-focus');
      links.forEach(function (l) { l.el.classList.remove('is-on'); });
      nodes.forEach(function (n) { n.el.classList.remove('is-on'); });
    }
    nodes.forEach(function (n) {
      n.el.addEventListener('mouseenter', function () { focus(n); });
      n.el.addEventListener('focus', function () { focus(n); });
      n.el.addEventListener('mouseleave', blur);
      n.el.addEventListener('blur', blur);
      // On touch screens the first tap shows the links, the second follows the link.
      n.el.addEventListener('touchstart', function (e) {
        if (current !== n) { e.preventDefault(); pinned = n; focus(n); }
      }, { passive: false });
    });

    net = {
      nodes: nodes,
      pin: function (id) {
        var n = byId[id]; if (!n) return;
        pinned = n; focus(n);
        var r = n.el.getBoundingClientRect();
        if (r.top < 80 || r.bottom > window.innerHeight) n.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
  }

  // ---- Table view ----
  var sortBy = 'figures';
  var mat = null;

  function buildMatrix(v) {
    matrixHost.textContent = '';
    if (!v.figures.length) {
      h('p', { class: 'mm-empty' }, matrixHost, 'No crossovers match these filters.');
      mat = null;
      return;
    }
    var count = {};
    v.books.forEach(function (b) { count[b.id] = bookFigures(b.id, v).length; });
    var books = v.books.slice().sort(function (a, b) {
      var d = sortBy === 'grade' ? b.grade - a.grade || count[b.id] - count[a.id]
                                 : count[b.id] - count[a.id] || b.grade - a.grade;
      return d || a.title.localeCompare(b.title);
    });

    var bar = h('div', { class: 'mm-sort' }, matrixHost);
    h('span', {}, bar, 'Order books by ');
    [['figures', 'most figures'], ['grade', 'rating']].forEach(function (o) {
      var btn = h('button', { type: 'button', class: 'mm-pill' + (sortBy === o[0] ? ' is-on' : ''),
                              'aria-pressed': String(sortBy === o[0]) }, bar, o[1]);
      btn.addEventListener('click', function () { sortBy = o[0]; buildMatrix(visible()); });
    });

    var wrap = h('div', { class: 'mm-table-wrap' }, matrixHost);
    var table = h('table', { class: 'mm-table' }, wrap);
    h('caption', { class: 'visually-hidden' }, table, 'Which figures appear in which books');
    var thead = h('thead', {}, table);
    var hr = h('tr', {}, thead);
    h('th', { scope: 'col', class: 'mm-corner' }, hr);
    var colHead = {};
    books.forEach(function (b) {
      var th = h('th', { scope: 'col', class: 'mm-col', 'data-book': b.id }, hr);
      var a = h('a', { href: b.url, title: b.title }, th);
      h('span', { class: 'mm-col-title' }, a, shortTitle(b.title, 34));
      if (b.grade) h('b', { class: 'mm-card-grade ' + gradeClass(b.grade) }, th, String(b.grade));
      colHead[b.id] = th;
    });
    var tbody = h('tbody', {}, table);
    var rowEl = {};
    (data.groups || []).forEach(function (g) {
      var figs = v.figures.filter(function (f) { return f.group === g.id; });
      if (!figs.length) return;
      var gr = h('tr', { class: 'mm-group-row' }, tbody);
      h('th', { scope: 'rowgroup', colspan: books.length + 1, class: 'mm-group mm-group--' + g.id }, gr, g.title);
      figs.sort(function (a, b) { return b.books.length - a.books.length || a.name.localeCompare(b.name); });
      figs.forEach(function (f) {
        var tr = h('tr', { 'data-figure': f.name }, tbody);
        var th = h('th', { scope: 'row', class: 'mm-row mm-row--' + f.group }, tr);
        h('a', { href: f.href }, th, f.name);
        books.forEach(function (b) {
          var td = h('td', { 'data-book': b.id }, tr);
          if (f.books.indexOf(b.id) >= 0) {
            h('span', { class: 'mm-cell mm-cell--' + f.group, role: 'img', 'aria-label': f.name + ' in ' + b.title }, td);
          }
        });
        rowEl[f.name] = tr;
        tr.addEventListener('mouseenter', function () { showFigure(f, v); });
      });
    });
    // Highlight the column under the pointer and show its book.
    table.addEventListener('mouseover', function (e) {
      var cell = e.target.closest('[data-book]');
      table.querySelectorAll('.is-col').forEach(function (c) { c.classList.remove('is-col'); });
      if (!cell) return;
      var id = cell.getAttribute('data-book');
      table.querySelectorAll('[data-book="' + id + '"]').forEach(function (c) { c.classList.add('is-col'); });
      if (cell.tagName === 'TH') showBook(bookById[id], v);
    });
    table.addEventListener('mouseleave', function () {
      table.querySelectorAll('.is-col').forEach(function (c) { c.classList.remove('is-col'); });
    });

    mat = {
      pin: function (id) {
        table.querySelectorAll('.is-pick').forEach(function (c) { c.classList.remove('is-pick'); });
        if (id.indexOf('f:') === 0) {
          var tr = rowEl[id.slice(2)]; if (!tr) return;
          tr.classList.add('is-pick');
          showFigure(v.figures.filter(function (f) { return 'f:' + f.name === id; })[0], v);
          tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else {
          var bid = id.slice(2);
          table.querySelectorAll('[data-book="' + bid + '"]').forEach(function (c) { c.classList.add('is-pick'); });
          showBook(bookById[bid], v);
          colHead[bid].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
        }
      }
    };
  }

  // ---- Wiring ----
  function render() {
    var v = visible();
    clearCard();
    if (state.view === 'network') buildNetwork(v); else buildMatrix(v);
  }
  function setView(name) {
    state.view = name;
    root.classList.toggle('is-matrix', name === 'matrix');
    root.querySelectorAll('.mm-view').forEach(function (b) {
      var on = b.getAttribute('data-view') === name;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', String(on));
    });
    host.hidden = name !== 'network';
    matrixHost.hidden = name !== 'matrix';
    render();
  }
  root.querySelectorAll('.mm-view').forEach(function (b) {
    b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
  });
  root.querySelectorAll('.mm-pill[data-group]').forEach(function (b) {
    b.addEventListener('click', function () {
      var g = b.getAttribute('data-group');
      state.groups[g] = !state.groups[g];
      b.classList.toggle('is-on', state.groups[g]);
      b.setAttribute('aria-pressed', String(state.groups[g]));
      render();
    });
  });
  root.querySelectorAll('.mm-pill[data-grade]').forEach(function (b) {
    b.addEventListener('click', function () {
      var g = +b.getAttribute('data-grade');
      state.minGrade = state.minGrade === g ? 0 : g;
      b.classList.toggle('is-on', state.minGrade === g);
      b.setAttribute('aria-pressed', String(state.minGrade === g));
      render();
    });
  });
  var lastPick = null;
  root.querySelectorAll('[data-random]').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = visible();
      var ids = v.figures.map(function (f) { return 'f:' + f.name; })
        .concat(v.books.map(function (x) { return 'b:' + x.id; }))
        .filter(function (id) { return id !== lastPick; });
      if (!ids.length) return;
      lastPick = ids[Math.floor(Math.random() * ids.length)];
      if (state.view === 'network' && net) net.pin(lastPick);
      if (state.view === 'matrix' && mat) mat.pin(lastPick);
    });
  });

  render();
  var lastW = host.clientWidth;
  window.addEventListener('resize', function () {
    if (state.view === 'network' && Math.abs(host.clientWidth - lastW) > 40) { lastW = host.clientWidth; render(); }
  });
})();
