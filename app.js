(() => {
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), stack = $('stack'), q = $('q'), results = $('results');
  const poems = window.POEMS.map((p) => ({
    title: p.title || '', author: p.author || '', text: p.text,
    lines: p.text.replace(/^\n+|\s+$/g, '').split('\n').map((l) => l.trimEnd())
  }));
  const tilt = [-0.7, 2.2, -2.6, 1.5, -1.4, 2.8, -2.1];
  let pages = [], sheets = [], index = 0, size = { w: 0, h: 0, aside: 0, px: 0 }, marked = { p: -1, words: [] };

  const norm = (s) => s.toLowerCase().replace(/ё/g, 'е');
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };

  // Текст с подсветкой найденных слов
  function fill(node, text, words) {
    const low = norm(text), hit = new Array(text.length).fill(false);
    words.forEach((w) => {
      for (let at = low.indexOf(w); at >= 0; at = low.indexOf(w, at + w.length)) hit.fill(true, at, at + w.length);
    });
    node.textContent = '';
    for (let a = 0, b = 1; b <= text.length; b++) {
      if (b < text.length && hit[b] === hit[a]) continue;
      const part = text.slice(a, b);
      node.append(hit[a] ? el('mark', '', part) : part);
      a = b;
    }
  }

  // Повторяемый случай: у каждого листка свои кляксы
  const random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const spots = [[72, 7], [18, 90], [88, 46], [12, 9], [80, 92], [8, 60]];
  const lazy = (cls, src) => {
    const img = el('img', cls);
    img.alt = '';
    img.draggable = false;
    img.dataset.src = src;
    return img;
  };

  // Картинки грузятся строго по порядку листков: сначала для первого, потом для второго и так до последнего.
  // Листок показывается и на него можно перелистнуть, только когда всё для него загружено.
  const ready = new Set(), queued = new Set();
  let queue = [], busy = false, redraw = 0;
  const later = () => { if (!redraw) redraw = requestAnimationFrame(() => { redraw = 0; render(); }); };
  function preload() {
    sheets.forEach((sheet) => sheet.srcs.forEach((src) => {
      if (!queued.has(src)) { queued.add(src); queue.push(src); }
    }));
    if (!busy) next();
  }
  function next() {
    const src = queue.shift();
    if (!src) { busy = false; return; }
    busy = true;
    const im = new Image();
    im.src = src;
    const done = () => { ready.add(src); later(); next(); };
    (im.decode ? im.decode() : Promise.reject()).catch(() => new Promise((ok) => {
      if (im.complete) ok(); else im.onload = im.onerror = ok;
    })).then(done);
  }
  const isReady = (k) => !sheets[k] || sheets[k].srcs.every((src) => ready.has(src));
  const shown = (k) => isReady(k) && [...sheets[k].querySelectorAll('img')].every((img) => img.complete && img.src);

  // Содержимое одного листка: часть стихотворения со строки from до to
  function content(box, pg) {
    const poem = poems[pg.p];
    box.textContent = '';
    if (pg.part === 0 && poem.title) box.append(el('h2'));
    else if (pg.part === 0) box.append(el('div', 'start', '* * *'));
    for (let n = pg.from; n < pg.to; n++) box.append(el('div', 'line'));
    if (pg.to === poem.lines.length && poem.author) box.append(el('p', 'author', poem.author));
  }

  function write(k) {
    const pg = pages[k], poem = poems[pg.p], box = sheets[k].querySelector('.poem');
    const words = marked.p === pg.p ? marked.words : [];
    const h2 = box.querySelector('h2');
    if (h2) fill(h2, poem.title, words);
    box.querySelectorAll('.line').forEach((node, i) => {
      fill(node, poem.lines[pg.from + i], words);
    });
  }


  // Делим длинные стихи на листки, по возможности между строфами
  function paginate() {
    const probe = el('div', 'page'), box = el('div', 'poem');
    probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${size.w * 0.78}px;height:${size.h * 0.82}px;font-size:${size.px}px`;
    probe.append(box);
    stage.append(probe);
    const over = () => box.offsetHeight > probe.clientHeight;
    const out = [];
    poems.forEach((poem, p) => {
      const n = poem.lines.length;
      let from = 0, part = 0;
      while (from < n) {
        box.textContent = '';
        if (part === 0 && poem.title) box.append(el('h2', '', poem.title));
        else if (part === 0) box.append(el('div', 'start', '* * *'));
        let to = from;
        while (to < n) {
          box.append(el('div', 'line', poem.lines[to] || ' '));
          if (to + 1 === n && poem.author) box.append(el('p', 'author', poem.author));
          if (over() && to > from) break;
          to++;
        }
        if (to < n) {
          let cut = to;
          for (let b = to; b > from + (to - from) * 0.4; b--) if (!poem.lines[b]) { cut = b; break; }
          to = cut;
        }
        out.push({ p, from, to, part });
        from = to;
        while (from < n && !poem.lines[from]) from++;
        part++;
      }
      out.filter((pg) => pg.p === p).forEach((pg) => { pg.parts = part; });
    });
    probe.remove();
    return out;
  }

  function build() {
    stack.textContent = '';
    sheets = pages.map((pg, k) => {
      const rnd = random(pg.p * 97 + pg.part * 13 + 5), v = ((pg.p + pg.part) % 4) + 1;
      const sheet = el('article', 'sheet');
      const page = el('div', 'page'), box = el('div', 'poem');
      page.style.fontSize = size.px + 'px';
      content(box, pg);
      page.append(box);
      const blots = el('div', 'blots');
      const used = new Set();
      for (let n = 1 + Math.floor(rnd() * 2); n > 0; n--) {
        let s = Math.floor(rnd() * spots.length);
        while (used.has(s)) s = (s + 1) % spots.length;
        used.add(s);
        const blot = lazy('blot', `img/blot${1 + Math.floor(rnd() * 3)}.webp`);
        blot.style.cssText = `left:${spots[s][0] + rnd() * 6 - 3}%;top:${spots[s][1] + rnd() * 4 - 2}%;width:${7 + rnd() * 7}%;transform:translate(-50%,-50%) rotate(${rnd() * 360}deg);opacity:${0.5 + rnd() * 0.3}`;
        blots.append(blot);
      }
      sheet.append(lazy('paper', `img/paper${v}.webp`), page, blots);
      if (pg.parts > 1) {
        const no = el('div', 'pageno', `${pg.part + 1} / ${pg.parts}`);
        no.style.fontSize = size.px * 0.85 + 'px';
        sheet.append(no);
      }
      sheet.append(lazy('light', `img/light${v}.webp`));
      sheet.srcs = [...new Set([...sheet.querySelectorAll('img')].map((img) => img.dataset.src))];
      stack.append(sheet);
      return sheet;
    });
    pages.forEach((_, k) => write(k));
    preload();
  }

  // Все листки лежат плоско на одном столе; наклоняется весь стол целиком, поэтому листки не пересекаются
  const place = (sheet, x, y, r, s = 1) => {
    sheet.style.transform = `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`;
  };
  const jit = (k, salt) => (((k * 9301 + salt * 49297 + 233) % 233280) / 233280) * 2 - 1;
  const DEEP = 7;   // сколько листков пачки видно под верхним и в отложенной стопке

  function render(drag = 0) {
    const total = pages.length;
    if (drag < 0 && index + 1 < total && !isReady(index + 1)) drag = Math.max(drag, -24);
    const mx = index > 0 ? size.main : 0;
    sheets.forEach((sheet, k) => {
      const depth = k - index;
      const near = depth >= -DEEP && depth <= DEEP;
      if (near && isReady(k)) sheet.querySelectorAll('img:not([src])').forEach((img) => {
        img.onload = later;
        img.src = img.dataset.src;
      });
      sheet.style.visibility = near && shown(k) ? '' : 'hidden';
      sheet.inert = depth !== 0;
      sheet.classList.toggle('far', Math.abs(depth) > 1);
      sheet.style.zIndex = depth < 0 ? total + k : total - depth;
      sheet.classList.toggle('drag', drag !== 0 && ((drag < 0 && depth === 0) || (drag > 0 && (depth === -1 || (index === 0 && depth === 0)))));
      if (depth < 0) {
        const d = Math.min(-depth, DEEP);
        let x = size.aside + jit(k, 1) * 10, y = jit(k, 2) * 8 + d * 1.5, r = -3 + jit(k, 3) * 4;
        if (depth === -1 && drag > 0) {
          const t = Math.min(drag / 260, 1);
          x += (mx - x) * t * 0.7;
          r *= 1 - t;
        }
        place(sheet, x, y, r, depth === -1 && drag > 0 ? 1.02 : 1);
      } else if (depth === 0) {
        let x = mx;
        if (drag < 0) x += drag;
        else if (index === 0) x += drag * 0.15;
        place(sheet, x, 0, -0.5 + (x - mx) / 40, drag < 0 ? 1.02 : 1);
      } else {
        const d = Math.min(depth, DEEP);
        place(sheet, mx + jit(k, 4) * 9, d * 2.2 + 2, tilt[k % tilt.length] * 0.8);
      }
    });
    const pg = pages[index];
    $('empty').hidden = index !== total;
    $('aside').hidden = index === 0;
    $('prev').disabled = index === 0;
    $('next').disabled = index === total;
    $('counter').textContent = !pg ? '' : shown(index) ? `${pg.p + 1} / ${poems.length}` : 'загрузка…';
  }

  const pageOf = (p, line) => {
    const k = pages.findIndex((pg) => pg.p === p && line < pg.to);
    return k < 0 ? pages.findIndex((pg) => pg.p === p) : k;
  };

  function layout() {
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const phone = sw < 720;
    let h = Math.min(sh - 40, 760);
    let w = h * 0.657;
    if (w > sw - 40) w = sw - 40;
    h = Math.min(h, w / 0.657);
    const keep = pages[index] ? { p: pages[index].p, line: pages[index].from } : null;
    // На широком экране отложенная стопка лежит целиком рядом с основной, на узком выглядывает с края
    const gap = Math.min(70, w * 0.15), wide = sw >= 2 * w + gap + 60;
    const main = wide ? (w + gap) / 2 : 0;
    const aside = wide ? main - (w + gap) : -((sw + w) / 2 - 14);
    size = { w, h, main, aside, px: Math.max(15, Math.min(21, w * 0.041)) };
    stage.style.setProperty('--w', w + 'px');
    stage.style.setProperty('--h', h + 'px');
    stage.style.setProperty('--tilt', (phone ? 9 : 14) + 'deg');
    const btn = $('aside').style;
    btn.left = (wide ? sw / 2 + aside - w / 2 : 0) + 'px';
    btn.width = (wide ? w : 20) + 'px';
    const atEnd = pages.length && index === pages.length;
    pages = paginate();
    build();
    index = atEnd ? pages.length : keep ? pageOf(keep.p, keep.line) : 0;
    render();
  }

  function unmark() {
    if (marked.p < 0) return;
    const p = marked.p;
    marked = { p: -1, words: [] };
    pages.forEach((pg, k) => { if (pg.p === p) write(k); });
  }

  function go(to) {
    to = Math.max(0, Math.min(pages.length, to));
    if (to > index && to < pages.length && !isReady(to)) { render(); return; }
    if (to !== index && marked.p >= 0 && pages[to]?.p !== marked.p) unmark();
    index = to;
    render();
  }

  // Свайпы мышью и пальцем
  let start = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('button')) return;
    closeResults();
    q.blur();
    start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, on: false };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.on) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      start.on = true;
      stage.setPointerCapture(e.pointerId);
    }
    render(dx);
  });
  function release(e) {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, speed = Math.abs(dx) / (performance.now() - start.t);
    const swiped = start.on && e.type === 'pointerup' && (Math.abs(dx) > 90 || (speed > 0.5 && Math.abs(dx) > 30));
    start = null;
    if (swiped) go(index + (dx < 0 ? 1 : -1));
    else render();
  }
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  // Свайп двумя пальцами по тачпаду
  let wheel = 0, locked = false, quiet;
  stage.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    clearTimeout(quiet);
    quiet = setTimeout(() => { wheel = 0; locked = false; }, 160);
    if (locked) return;
    wheel += e.deltaX;
    if (Math.abs(wheel) > 70) {
      locked = true;
      go(index + (wheel > 0 ? 1 : -1));
      wheel = 0;
    }
  }, { passive: false });

  $('next').onclick = () => go(index + 1);
  $('prev').onclick = $('aside').onclick = () => go(index - 1);
  $('restart').onclick = () => go(0);
  document.addEventListener('keydown', (e) => {
    if (e.target === q || results.contains(e.target)) return;
    if (e.key === 'ArrowRight') go(index + 1);
    if (e.key === 'ArrowLeft') go(index - 1);
  });

  // Поиск
  let found = [], cursor = 0;
  function closeResults() { results.hidden = true; }
  function open(item) {
    unmark();
    marked = { p: item.p, words: item.words };
    pages.forEach((pg, k) => { if (pg.p === item.p) write(k); });
    q.value = '';
    closeResults();
    q.blur();
    index = pageOf(item.p, item.line);
    render();
  }
  function search() {
    const words = norm(q.value).split(/[^a-zа-я0-9]+/).filter(Boolean);
    found = [];
    cursor = 0;
    results.textContent = '';
    results.hidden = !words.length;
    if (!words.length) return;
    poems.forEach((p, k) => {
      const all = norm([p.title, p.author, p.text].join(' '));
      if (!words.every((w) => all.includes(w))) return;
      let line = p.lines.findIndex((l) => words.some((w) => norm(l).includes(w)));
      if (line < 0) line = 0;
      const item = { p: k, line, words };
      const button = el('button'), title = el('b'), sub = el('span');
      button.type = 'button';
      fill(title, p.title || p.lines[0], words);
      fill(sub, line === 0 && !p.title ? p.lines[1] || '' : p.lines[line], words);
      button.append(title, sub);
      button.onclick = () => open(item);
      results.append(button);
      found.push(item);
    });
    if (!found.length) results.append(el('p', '', 'Ничего не нашлось. Попробуйте часть слова, например «люб».'));
    else select(0);
  }
  function select(n) {
    cursor = (n + found.length) % found.length;
    [...results.children].forEach((b, i) => b.setAttribute('aria-selected', i === cursor));
    results.children[cursor].scrollIntoView({ block: 'nearest' });
  }
  q.addEventListener('input', search);
  q.addEventListener('focus', search);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { q.value = ''; closeResults(); }
    if (!found.length) return;
    if (e.key === 'Enter') open(found[cursor]);
    if (e.key === 'ArrowDown') { e.preventDefault(); select(cursor + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); select(cursor - 1); }
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.search')) closeResults(); });

  let resizing;
  window.addEventListener('resize', () => {
    clearTimeout(resizing);
    resizing = setTimeout(layout, 120);
  });
  layout();
  document.fonts.ready.then(layout);
})();
