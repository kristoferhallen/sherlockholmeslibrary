/* Map of the Holmes universe (Sherlock Meets).
   Reads the JSON written by layouts/partials/meets-map.html and draws a
   network: figures (portraits) linked to the books they appear in.
   Figures that share books form the big web at the top, laid out by a
   small force simulation with a fixed seed (same map on every visit).
   Figures that only appear in their own books get a tidy row below.
   No libraries. */
(function () {
  var host = document.getElementById('meets-map');
  var dataEl = document.getElementById('meets-map-data');
  if (!host || !dataEl) return;
  var data;
  try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }

  var NS = 'http://www.w3.org/2000/svg';

  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  // Shorter book labels: drop the "Sherlock Holmes and the" that most titles share.
  function shortTitle(t) {
    // "Holmes and Count Dracula" rather than "Count Dracula", so a book is not mistaken for the figure.
    var s = t.replace(/^Sherlock Holmes:\s+/i, '')
             .replace(/^Sherlock Holmes\b/i, 'Holmes')
             .replace(/Adventure of the /i, '')
             .replace(/^The Strange Case of the /i, '');
    return s.length > 30 ? s.slice(0, 28).replace(/\s+\S*$/, '') + '…' : s;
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

  function build() {
    // Draw at the real size of the box, so labels keep the size set in the CSS.
    var W = Math.max(300, host.clientWidth);
    var narrow = W < 640;
    var R = narrow ? 20 : 25;            // portrait radius
    var seed = 7;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

    // ---- Graph ----
    var nodes = [], byId = {}, links = [];
    data.figures.forEach(function (f) {
      var n = { id: 'f:' + f.name, kind: 'figure', f: f, r: R, adj: [] };
      nodes.push(n); byId[n.id] = n;
    });
    data.books.forEach(function (b) {
      var n = { id: 'b:' + b.id, kind: 'book', b: b, deg: 0, adj: [], label: shortTitle(b.title) };
      nodes.push(n); byId[n.id] = n;
    });
    data.figures.forEach(function (f) {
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
    var web = comp[0];
    var islands = comp.slice(1);

    // ---- Lay out the web ----
    var webW = W, webH = Math.round(narrow ? W * 1.6 : W * 0.85);
    var cx = webW / 2, cy = webH / 2;
    var webLinks = links.filter(function (l) { return web.indexOf(l.s) >= 0; });

    function overlap(a, b) {
      // How far two nodes' rectangles of room overlap, as a push vector.
      var dx = b.x - a.x, dy = b.y - a.y;
      var ox = a.rx + b.rx - Math.abs(dx), oy = a.ry + b.ry - Math.abs(dy);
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
          var len = l.t.deg === 1 ? 55 : 95;   // a book with one figure stays close to it
          var k = (d - len) * 0.09 * alpha;
          l.s.vx += dx / d * k; l.s.vy += dy / d * k;
          l.t.vx -= dx / d * k; l.t.vy -= dy / d * k;
        });
      }
      web.forEach(function (n) {
        if (!collideOnly) {
          n.vx += (cx - n.x) * 0.004 * alpha;
          n.vy += (cy - n.y) * 0.01 * alpha;
        }
        n.x += n.vx * 0.5; n.y += n.vy * 0.5;
        n.vx *= 0.5; n.vy *= 0.5;
        // Keep inside the frame
        n.x = Math.max(n.rx + 4, Math.min(webW - n.rx - 4, n.x));
        n.y = Math.max(n.ry + 8, Math.min(webH - n.ry - 4, n.y));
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
    var best = null, bestScore = Infinity;
    for (var attempt = 0; attempt < 16; attempt++) {
      web.forEach(function (n) {
        // Figures start on a ring, books in the middle.
        var ang = rand() * Math.PI * 2, rad = n.kind === 'figure' ? 0.42 : 0.15 * rand();
        n.x = cx + Math.cos(ang) * webW * rad;
        n.y = cy + Math.sin(ang) * webH * rad;
        n.vx = n.vy = 0;
      });
      for (var it = 0, alpha = 1; it < 500; it++, alpha *= 0.992) step(alpha, false);
      for (it = 0; it < 300; it++) step(0, true);
      var sc = score();
      if (sc < bestScore) { bestScore = sc; best = web.map(function (n) { return [n.x, n.y]; }); }
    }
    web.forEach(function (n, i) { n.x = best[i][0]; n.y = best[i][1]; });

    // ---- Lay out the single meetings in a grid below ----
    var cellW = narrow ? W / 2 : W / 4;
    var top = webH + 34;
    var cellH = 0;
    islands.forEach(function (c) {
      var books = c.filter(function (n) { return n.kind === 'book'; });
      cellH = Math.max(cellH, R * 2 + 40 + books.length * 34);
    });
    islands.forEach(function (c, i) {
      var col = i % (narrow ? 2 : 4), row = Math.floor(i / (narrow ? 2 : 4));
      var x = cellW * (col + 0.5), y = top + row * cellH + R + 6;
      var fig = c.filter(function (n) { return n.kind === 'figure'; });
      var books = c.filter(function (n) { return n.kind === 'book'; });
      fig.forEach(function (n, k) { n.x = x + (k - (fig.length - 1) / 2) * 90; n.y = y; });
      books.forEach(function (n, k) { n.x = x; n.y = y + R + 42 + k * 34; });
    });
    var rows = Math.ceil(islands.length / (narrow ? 2 : 4));
    var H = islands.length ? top + rows * cellH : webH;

    // ---- Draw ----
    host.textContent = '';
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'meets-map-svg' }, host);
    var defs = el('defs', {}, svg);
    el('circle', { r: R }, el('clipPath', { id: 'mm-clip' }, defs));
    if (islands.length) {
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
    var current = null;
    function focus(node) {
      current = node;
      var on = {};
      on[node.id] = true;
      node.adj.forEach(function (o) { on[o.id] = true; });
      links.forEach(function (l) { l.el.classList.toggle('is-on', l.s === node || l.t === node); });
      svg.classList.add('has-focus');
      nodes.forEach(function (n) { n.el.classList.toggle('is-on', !!on[n.id]); });
    }
    function blur() {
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
        if (current !== n) { e.preventDefault(); focus(n); }
      }, { passive: false });
    });
  }

  build();
  var lastW = host.clientWidth;
  window.addEventListener('resize', function () {
    if (Math.abs(host.clientWidth - lastW) > 40) { lastW = host.clientWidth; build(); }
  });
})();
