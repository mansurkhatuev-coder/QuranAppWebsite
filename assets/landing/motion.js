(() => {
  'use strict';
  const $ = (sel) => document.querySelector(sel),
    all = (sel) => [...document.querySelectorAll(sel)];
  const root = document.documentElement,
    story = $('.story'),
    frame = $('.frame'),
    show = $('.show'),
    watch = $('#watch'),
    dialog = $('dialog');
  const calm = matchMedia('(prefers-reduced-motion: reduce)'),
    fine = matchMedia('(pointer:fine)');
  const parts = all('[data-when]'),
    controls = all('[data-go]'),
    lines = all('.line');
  const names = ['Утро. Чтение Корана', 'День. Время намаза', 'Вечер. Азкары'];
  let current = 0,
    motionId = 0,
    scrolled = 0,
    auto = 0,
    elapsed = 0,
    start = 0,
    timer = 0,
    locked = -1,
    ready = false;
  const clamp = (x) => Math.min(1, Math.max(0, x));
  let seed = 317;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 42; i++) {
    const el = document.createElement('i');
    el.style.cssText =
      'left:' +
      (i % 2 ? 70 + rand() * 43 : -13 + rand() * 43) +
      '%;top:' +
      (rand() * 77 + 19) +
      '%;--brightness:' +
      (rand() * 0.65 + 0.12) +
      ';--delay:' +
      rand() * 1.5 +
      's;--speed:' +
      (1.9 + rand() * 1.45) +
      's;scale:' +
      (rand() * 1.3 + 0.32);
    $('.dust').append(el);
  }
  const travel = () => Math.max(1, story.offsetHeight - frame.offsetHeight);
  const progress = () => clamp(-story.getBoundingClientRect().top / travel());
  const land = (n) => story.offsetTop + Math.round((travel() * n) / 2);
  function switchTo(i) {
    if (i === current) return;
    const past = current;
    current = i;
    root.dataset.scene = i;
    parts.forEach((item) => {
      const active = +item.dataset.when === i;
      item.classList.toggle('on', active);
      if (!item.classList.contains('horizon'))
        item.setAttribute(
          'aria-hidden',
          String(!active || (item.classList.contains('screen') && root.dataset.app === 'light')),
        );
    });
    controls.forEach((c, j) => c.setAttribute('aria-pressed', String(j === i)));
    lines.forEach((l, j) => l.classList.toggle('done', j < i));
    $('.sr').textContent = names[i];
    $('.next span').textContent = i === 2 ? 'Возможности' : 'Листайте ниже';
    transition(past, i);
  }
  function scrollState() {
    scrolled = 0;
    let p = progress();
    if (story.getBoundingClientRect().bottom <= 0) stopSound();
    if (locked < 0 && !auto) {
      const n = Math.max(0, Math.min(2, Math.round(p * 2)));
      if ((n > current && p * 2 > current + 0.55) || (n < current && p * 2 < current - 0.55)) switchTo(n);
    }
    if (!calm.matches && p > 0 && p < 1) {
      $('.land').style.transform =
        'scale(' +
        (1 + 0.018 * Math.sin(p * Math.PI * 2) ** 2) +
        ') translateY(' +
        Math.sin(p * Math.PI * 2) * 0.6 +
        '%)';
    } else $('.land').style.transform = '';
  }
  function schedule() {
    if (document.body.classList.contains('reading')) return;
    if (!scrolled) scrolled = requestAnimationFrame(scrollState);
  }
  function go(n, instant = false) {
    clearTimeout(timer);
    locked = n;
    switchTo(n);
    const target = land(n);
    if (auto || instant || calm.matches) {
      window.scrollTo({ top: target, behavior: 'instant' });
      locked = -1;
    } else {
      window.scrollTo({ top: target, behavior: 'smooth' });
      timer = setTimeout(() => {
        locked = -1;
        schedule();
      }, 1020);
    }
  }
  const short = matchMedia('(max-width: 760px)');
  const label = () => (short.matches ? 'Обзор · 15 с' : 'Смотреть обзор');
  const bar = $('.watch .track'),
    verb = $('.verb'),
    play = $('.watchicon use');
  function pause(reset = false) {
    if (auto) cancelAnimationFrame(auto);
    auto = 0;
    if (reset) {
      elapsed = 0;
      bar.style.strokeDashoffset = '1';
    }
    verb.textContent = elapsed ? (short.matches ? 'Далее' : 'Продолжить') : label();
    watch.setAttribute('aria-label', elapsed ? 'Продолжить обзор' : 'Смотреть обзор за 15 секунд');
    play.setAttribute('href', '#play');
  }
  function tick(t) {
    if (!auto) return;
    elapsed = Math.max(0, t - start);
    if (elapsed >= 15000) {
      pause(true);
      return;
    }
    let idx = Math.floor(elapsed / 5000);
    if (current !== idx) go(idx, true);
    bar.style.strokeDashoffset = 1 - elapsed / 15000;
    auto = requestAnimationFrame(tick);
  }
  verb.textContent = label();
  short.addEventListener('change', () => {
    if (!auto && !elapsed) verb.textContent = label();
  });
  watch.addEventListener('click', () => {
    if (auto) {
      pause();
      return;
    }
    stopSound();
    auto = requestAnimationFrame(tick);
    start = performance.now() - elapsed;
    go(Math.floor(elapsed / 5000), true);
    verb.textContent = 'Пауза';
    watch.setAttribute('aria-label', 'Пауза');
    play.setAttribute('href', '#pause');
  });
  function interrupt() {
    if (auto || elapsed) pause(true);
    clearTimeout(timer);
    locked = -1;
  }
  controls.forEach((c, j) => {
    c.addEventListener('click', () => {
      interrupt();
      go(j);
    });
    c.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (j + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
      controls[n].focus({ preventScroll: true });
      controls[n].click();
    });
  });
  function link(target) {
    stopSound();
    interrupt();
    $(target).scrollIntoView({ behavior: calm.matches ? 'instant' : 'smooth', block: 'start' });
  }
  $('.next').addEventListener('click', () => {
    interrupt();
    if (current === 2) link('#details');
    else go(current + 1);
  });
  all('a[href="#story"],a[href="#details"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      link(a.hash);
      if (a.hash === '#details') $('.faq summary').focus({ preventScroll: true });
      else $('.mast .brand').focus({ preventScroll: true });
    }),
  );
  const choice = $('#options').cloneNode(true);
  choice.removeAttribute('id');
  choice.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  choice.className = 'choices';
  $('.choices').replaceWith(choice);
  all('[data-install]').forEach((a) =>
    a.addEventListener('click', (e) => {
      if (typeof dialog.showModal !== 'function') return;
      e.preventDefault();
      stopSound();
      if (auto) pause();
      dialog.showModal();
    }),
  );
  dialog.addEventListener('click', (event) => {
    const box = dialog.getBoundingClientRect();
    if (
      event.target === dialog &&
      (event.clientX < box.left ||
        event.clientY < box.top ||
        event.clientX > box.right ||
        event.clientY > box.bottom)
    )
      dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.querySelectorAll('details').forEach((el) => (el.open = false));
  });
  for (const type of ['wheel', 'touchmove']) window.addEventListener(type, interrupt, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && auto) pause();
    if (
      ['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(e.key) &&
      !e.target.closest('button,a,summary')
    )
      interrupt();
  });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  let x = 0,
    y = 0,
    tx = 0,
    ty = 0;
  function step() {
    x += (tx - x) * 0.095;
    y += (ty - y) * 0.095;
    show.style.setProperty('--px', x.toFixed(3));
    show.style.setProperty('--py', y.toFixed(3));
    if (Math.abs(x - tx) + Math.abs(y - ty) > 0.005) motionId = requestAnimationFrame(step);
    else motionId = 0;
  }
  function point(a, b) {
    tx = a;
    ty = b;
    if (!motionId) motionId = requestAnimationFrame(step);
  }
  frame.addEventListener('pointermove', (e) => {
    if (lite || calm.matches || !fine.matches || e.pointerType !== 'mouse' || !ready) return;
    point((2 * e.clientX) / innerWidth - 1, (2 * e.clientY) / innerHeight - 1);
  });
  frame.addEventListener('pointerleave', () => {
    if (tx || ty) point(0, 0);
  });
  setTimeout(() => {
    ready = true;
  }, 1300);
  calm.addEventListener('change', () => {
    interrupt();
    point(0, 0);
    schedule();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && auto) pause();
    if (document.hidden) stopSound();
  });

  // The light travels outwards from the handset. Its edge and the background reveal share one radius.
  const sky = $('#sky'),
    ink = sky.getContext('2d'),
    layers = all('.horizon'),
    slot = $('.device'),
    phone = $('.phone'),
    audioEl = $('#audio');
  const TAU = Math.PI * 2,
    PI = Math.PI,
    sin = Math.sin,
    cos = Math.cos,
    pow = Math.pow;
  let ww = 0,
    hh = 0,
    dx = 0,
    dy = 0,
    unit = 0,
    dpr = 1,
    reach = 0,
    t0 = 0,
    previous = -1,
    drawJob = 0;
  let counter = 0,
    slide = { from: 0, to: 0, time: -2000 },
    sounds = null,
    analyser = null,
    signal = null,
    peak = 0,
    loading = false;
  let lastFrame = 0,
    slowFrames = 0,
    lite = false;
  const smooth = (k) => {
    k = clamp(k);
    return k * k * (3 - 2 * k);
  };
  const windowEase = (a, b, t) => smooth((t - a) / (b - a));
  const easeOut = (k) => 1 - pow(1 - clamp(k), 3);
  function surface(sz) {
    const e = document.createElement('canvas');
    e.width = e.height = sz;
    return e;
  }
  function makeGlow() {
    const c = surface(180),
      g = c.getContext('2d'),
      r = g.createRadialGradient(90, 90, 0, 90, 90, 90);
    [
      [0, '#ffffeb'],
      [0.038, '#fff3c9'],
      [0.1, '#fed584c0'],
      [0.25, '#fe98224f'],
      [0.56, '#ffa63f18'],
      [1, '#f7982000'],
    ].forEach(([p, color]) => r.addColorStop(p, color));
    g.fillStyle = r;
    g.fillRect(0, 0, 180, 180);
    return c;
  }
  const bloom = makeGlow();
  function gleam(x, y, r, alpha = 1, flat = 1) {
    ink.save();
    ink.globalAlpha *= clamp(alpha);
    ink.drawImage(bloom, x - r, y - r * flat, 2 * r, 2 * r * flat);
    ink.restore();
  }
  const sparks = Array.from({ length: 220 }, () => ({
    a: rand() * TAU,
    r: rand(),
    length: rand(),
    phase: rand() * TAU,
    swirl: rand() - 0.5,
  }));
  function corona() {
    const im = surface(1420),
      g = im.getContext('2d');
    g.translate(710, 710);
    let grad = g.createRadialGradient(0, 0, 0, 0, 0, 710);
    for (const [p, a] of [
      [0, 0],
      [0.36, 0.06],
      [0.55, 0.18],
      [0.65, 0.27],
      [0.71, 0.56],
      [0.733, 0.87],
      [0.742, 0.55],
      [0.75, 0.28],
      [0.82, 0.05],
      [1, 0],
    ])
      grad.addColorStop(p, 'rgba(255,182,79,' + a + ')');
    g.fillStyle = grad;
    g.fillRect(-710, -710, 1420, 1420);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 800; i++) {
      const a = rand() * TAU,
        len = rand() ** 3 * 246 + 32,
        rad = 522 + 7 * rand(),
        width = rand() * 2.2 + 0.22;
      g.save();
      g.rotate(a);
      let r = g.createLinearGradient(rad - len, 0, rad + len * 0.5, 0);
      r.addColorStop(0, 'rgba(242,154,40,0)');
      r.addColorStop(0.68, 'rgba(255,197,97,' + (0.03 + rand() * 0.28) + ')');
      r.addColorStop(1, 'rgba(242,132,40,0)');
      g.fillStyle = r;
      g.fillRect(rad - len, -width / 2, len * 1.5, width);
      g.restore();
    }
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      for (let j = 0; j <= 540; j++) {
        const a = (j / 540) * TAU,
          r = 522 + i * 1.3 + sin(7 * a + i) * 0.93 + sin(25 * a + i) * rand() * 3.8;
        g.lineTo(cos(a) * r, sin(a) * r);
      }
      g.closePath();
      g.strokeStyle = i === 3 ? '#ffecb9' : '#ffb35557';
      g.lineWidth = i === 3 ? 2.45 : 0.73;
      g.stroke();
    }
    return im;
  }
  const ring = corona();
  function makeBead(gold) {
    const e = surface(166),
      g = e.getContext('2d');
    g.translate(83, 83);
    const orb = g.createRadialGradient(-23, -29, 1, 1, -1, 64);
    const colors = gold
      ? ['#fff2bc', '#e8af58', '#785325', '#ecb358', '#4d2e16', '#fae6ab']
      : ['#ffe6b5', '#987244', '#4a3522', '#211b16', '#745438', '#e0b064'];
    [0, 0.16, 0.41, 0.69, 0.935, 1].forEach((v, i) => orb.addColorStop(v, colors[i]));
    g.shadowColor = '#030807c7';
    g.shadowBlur = 10;
    g.shadowOffsetY = 6;
    g.beginPath();
    g.arc(0, 0, 63, 0, TAU);
    g.fillStyle = orb;
    g.fill();
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    g.clip();
    for (let i = 0; i < 26; i++) {
      g.beginPath();
      let y = rand() * 150 - 75;
      g.moveTo(-70, y);
      g.bezierCurveTo(-52, y - 23, -17, y + 56, 74, y + rand() * 24 - 31);
      g.strokeStyle = i % 2 ? '#ffdd9821' : '#2a140937';
      g.lineWidth = rand() * 2;
      g.stroke();
    }
    g.lineCap = 'round';
    g.beginPath();
    g.arc(1, 1, 58, 0.08, 1.9);
    g.strokeStyle = '#ffbc5f86';
    g.lineWidth = 3.7;
    g.stroke();
    g.beginPath();
    g.ellipse(-22, -28, 20, 7, -0.52, 0, TAU);
    g.fillStyle = '#fffbdd88';
    g.fill();
    g.beginPath();
    g.arc(-33, -17, 4, 0, TAU);
    g.fillStyle = '#fff6d896';
    g.fill();
    return e;
  }
  const gems = [makeBead(false), makeBead(true)];
  function measure() {
    let rect = frame.getBoundingClientRect(),
      box = slot.getBoundingClientRect();
    ww = rect.width;
    hh = rect.height;
    // Never magnify a subpixel effects buffer. Bound its area on dense displays.
    const pixelBudget = lite && !calm.matches ? 2300000 : 4600000;
    dpr = Math.min(devicePixelRatio || 1, 3, Math.max(1, Math.sqrt(pixelBudget / (ww * hh))));
    if (sky.width !== Math.round(ww * dpr)) sky.width = Math.round(ww * dpr);
    if (sky.height !== Math.round(hh * dpr)) sky.height = Math.round(hh * dpr);
    dx = box.x - rect.x + box.width * 0.5;
    dy = box.y - rect.y + box.height * 0.47;
    unit = box.height;
    reach = Math.hypot(Math.max(dx, ww - dx), Math.max(dy, hh - dy)) + 4;
    ink.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function pushLight(t) {
    let k = clamp(t / 1550),
      f = (1 - cos(PI * k)) / 2,
      r = reach * (0.025 + 0.985 * f);
    const front = layers[current],
      back = layers[previous];
    if (k >= 1 || calm.matches) {
      front.style.clipPath = '';
      front.style.opacity = '';
      if (back && previous !== current) back.style.opacity = '';
      return;
    }
    if (lite) {
      front.style.clipPath = '';
      if (previous >= 0) front.style.opacity = String(windowEase(0, 1050, t));
    } else
      front.style.clipPath =
        'circle(' + r.toFixed(2) + 'px at ' + dx.toFixed(2) + 'px ' + dy.toFixed(2) + 'px)';
    ink.save();
    ink.translate(dx, dy);
    ink.globalCompositeOperation = 'lighter';
    const opacity = windowEase(0.04, 0.31, k) * (1 - windowEase(0.43, 0.88, k));
    if (opacity < 0.003) {
      ink.restore();
      return;
    }
    ink.globalAlpha = 0.68 * opacity;
    const d = (r * 710) / 526;
    ink.drawImage(ring, -d, -d, 2 * d, 2 * d);
    for (let i = 0; i < 2; i++) {
      const a = PI * 0.72 - i * PI + 0.2 * sin(t * 0.004),
        xx = r * cos(a),
        yy = r * sin(a);
      gleam(xx, yy, r * 0.34, 0.98);
      gleam(xx, yy, r * 0.58, 0.86, 0.021);
    }
    ink.restore();
  }
  function rays(t) {
    if (t > 3050 || calm.matches) return;
    const q = windowEase(130, 603, t) * (1 - windowEase(790, 3000, t));
    ink.save();
    ink.globalCompositeOperation = 'lighter';
    ink.translate(dx, dy);
    const p = unit * (0.68 + easeOut(t / 1300) * 0.64);
    for (const s of sparks) {
      if (lite && s.r > 0.37) continue;
      const k = clamp((t - s.r * 450) / 1920),
        r = unit * (0.1 + (0.5 + s.length) * easeOut(k)),
        angle = s.a + s.swirl * pow(1 - k, 2);
      const a = angle + (0.4 + 0.26 * s.r) * sin(t * 0.00077 + s.phase);
      ink.globalAlpha = q * (0.022 + 0.05 * s.length);
      ink.strokeStyle = s.r < 0.52 ? '#ffb863' : '#ffebc5';
      ink.beginPath();
      ink.moveTo(0, 0);
      ink.lineTo(p * cos(a) * s.length, p * sin(a) * s.length);
      ink.lineWidth = 1.6 * s.r + 0.2;
      ink.stroke();
      const x = r * cos(angle),
        y = r * sin(angle) * 0.77;
      ink.globalAlpha = q * (1 - s.r * 0.78) * (1 - k * 0.7);
      const trail = unit * 0.059 * (1 - k);
      ink.lineWidth = 0.6 + s.r;
      ink.beginPath();
      ink.moveTo(x, y);
      ink.lineTo(x - trail * cos(angle), y - trail * sin(angle) * 0.77);
      ink.stroke();
      if (s.length > 0.69) gleam(x, y, 6 + 12 * s.r, 0.96);
    }
    gleam(-unit * 0.23, -unit * 0.14, unit * 0.39, q * 0.93);
    gleam(unit * 0.23, -unit * 0.14, unit * 0.37, q * 0.83);
    ink.restore();
  }
  function dial(t, alpha) {
    const p = easeOut((t - 250) / 1900),
      r = Math.min(unit * (0.46 + 0.062 * p), ww * 0.439);
    ink.save();
    ink.globalAlpha = alpha;
    ink.translate(dx, dy);
    ink.rotate((1 - p) * -0.93);
    ink.strokeStyle = '#ffdf9aaa';
    ink.lineWidth = 1;
    for (let f of [0.83, 0.947, 1, 1.028]) {
      ink.beginPath();
      ink.arc(0, 0, r * f, 0, TAU);
      ink.globalAlpha = alpha * (f === 1 ? 0.96 : 0.44);
      ink.stroke();
    }
    ink.fillStyle = '#ffeab7';
    ink.globalAlpha = alpha;
    for (let i = 0; i < 180; i += lite && !calm.matches ? 3 : 1) {
      const a = (i / 180) * TAU;
      ink.save();
      ink.rotate(a);
      const size = i % 15 === 0 ? 0.058 : i % 3 === 0 ? 0.03 : 0.014;
      ink.fillStyle = i % 3 === 0 ? '#ffe6ad' : '#fbe1b395';
      ink.fillRect(-0.65, r * (0.984 - size), i % 15 === 0 ? 2.4 : 1.15, r * size);
      if (i % 15 === 0) {
        ink.translate(0, r * 0.878);
        ink.rotate(PI * 0.25);
        ink.beginPath();
        ink.rect(-3.2, -3.2, 6.4, 6.4);
        ink.fill();
      }
      ink.restore();
    }
    if (!calm.matches) {
      const a = PI * (1.02 + 0.97 * windowEase(520, 4340, t));
      ink.globalCompositeOperation = 'lighter';
      let x = cos(a) * r,
        y = sin(a) * r;
      gleam(x, y, r * 0.2, 0.87);
      gleam(x, y, r * 0.45, 0.68, 0.024);
    }
    ink.restore();
  }
  function strand(t, alpha) {
    let turn = slide.from + (slide.to - slide.from) * easeOut((performance.now() - slide.time) / 570);
    const phase = windowEase(40, 2670, t);
    const r = Math.min(unit * (0.46 + 0.063 * phase), ww * 0.426),
      count = 33;
    ink.save();
    ink.globalAlpha = alpha;
    ink.translate(dx, dy);
    const loc = (j) => {
      const u = (TAU * (j + turn - 4 * (1 - phase))) / count,
        a = u - 0.125 * cos(u - 0.39),
        depth = sin(u - 0.39) * 0.125;
      const x = r * cos(a) * 0.996,
        y = r * sin(a) * 0.98;
      return { x: x * 0.962 - y * 0.271, y: y * 0.962 + x * 0.271, z: depth, a };
    };
    ink.lineWidth = Math.max(1.7, unit * 0.005);
    ink.strokeStyle = '#f9c469';
    ink.beginPath();
    for (let j = 0; j <= count * 4; j++) {
      let v = loc(j * 0.25);
      ink.lineTo(v.x, v.y);
    }
    ink.closePath();
    ink.stroke();
    for (let j = 0; j < count; j++) {
      const v = loc(j),
        special = j % 11 === 0;
      const after = loc(j + 1),
        before = loc(j - 1);
      let diameter =
        (special ? 0.993 : 0.924) *
        Math.min(Math.hypot(v.x - after.x, v.y - after.y), Math.hypot(v.x - before.x, v.y - before.y));
      const rad = (diameter * 0.5 * 166) / 126;
      ink.drawImage(gems[+special], v.x - rad, v.y - rad, 2 * rad, 2 * rad);
      if (special) {
        ink.save();
        ink.globalCompositeOperation = 'lighter';
        gleam(v.x - rad * 0.33, v.y - rad * 0.48, rad, 0.84);
        ink.restore();
      }
    }
    ink.restore();
  }
  function currents(t, alpha) {
    if (alpha < 0.005) return;
    const focus = calm.matches ? 0 : peak;
    ink.save();
    ink.translate(dx, dy);
    ink.globalCompositeOperation = 'lighter';
    const wide = Math.min(unit * 0.94, ww * 0.54),
      n = lite && !calm.matches ? 8 : 18;
    for (let side of [-1, 1]) {
      const g = ink.createLinearGradient(0, 0, side * wide, 0);
      g.addColorStop(0, '#d58a26');
      g.addColorStop(0.38, '#fcd789');
      g.addColorStop(0.65, '#efad5d75');
      g.addColorStop(1, '#de9d4200');
      ink.strokeStyle = g;
      for (let j = 0; j < n; j++) {
        ink.beginPath();
        const f = j / (n - 1);
        for (let z = 0; z <= 100; z += n < 10 ? 2 : 1) {
          const u = z / 100,
            y =
              unit * 0.08 +
              unit * (u - 0.48) * side * -0.24 +
              unit * (0.049 + focus * 0.097) * sin((u * 2.9 + f * 0.79 - t * 0.00035) * PI) * sin(u * PI) +
              unit * (f - 0.5) * 0.064;
          ink.lineTo(side * wide * u, y);
        }
        ink.globalAlpha = (0.15 + 0.09 * sin(f * PI) + focus * 0.06) * alpha;
        ink.lineWidth = j % 5 === 0 ? 1.2 : 0.67;
        ink.stroke();
      }
    }
    ink.restore();
  }
  function paint(ms) {
    let t = calm.matches ? 6500 : ms;
    ink.clearRect(0, 0, ww, hh);
    pushLight(t);
    const mix = windowEase(250, 1100, t);
    const blend = (i) => (i === current ? mix : i === previous ? 1 - mix : 0);
    const isAudio = !audioEl.paused && !audioEl.ended;
    if (blend(1) > 0.001) dial(current === 1 ? t : 5000, blend(1));
    if (blend(2) > 0.001) strand(current === 2 ? t : 5000, blend(2));
    if (blend(0) > 0.001)
      currents(
        isAudio && !calm.matches ? audioEl.currentTime * 1000 + 4300 : Math.min(t, 4300),
        blend(0) * (isAudio ? 1 : 0.5),
      );
    rays(t);
  }
  function tickLights(now) {
    if (document.body.classList.contains('reading')) {
      drawJob = 0;
      lastFrame = 0;
      return;
    }
    drawJob = 0;
    if (document.hidden) {
      lastFrame = 0;
      return;
    }
    const t = Math.max(0, now - t0),
      delta = lastFrame ? now - lastFrame : 0;
    if (!lite && !calm.matches && t < 3000) {
      slowFrames = delta > 46 ? slowFrames + (delta > 110 ? 2 : 1) : Math.max(0, slowFrames - 1);
      if (slowFrames >= 4) {
        lite = true;
        frame.classList.add('lite');
        measure();
      }
    }
    sampleAudio();
    paint(t);
    if (!calm.matches && (t < (current === 2 ? 3050 : 4380) || now - slide.time < 630 || !audioEl.paused)) {
      lastFrame = now;
      drawJob = requestAnimationFrame(tickLights);
    } else lastFrame = 0;
  }
  function wake() {
    if (!drawJob) drawJob = requestAnimationFrame(tickLights);
  }
  function transition(old, i) {
    previous = old;
    lastFrame = 0;
    stopSound();
    t0 = performance.now();
    frame.classList.remove('starting');
    layers.forEach((el, k) => {
      el.style.zIndex = k === i ? 2 : 1;
      el.style.opacity = k === previous && !calm.matches ? '1' : '';
      el.style.clipPath = '';
    });
    if (!calm.matches) {
      for (const a of phone.getAnimations()) if (!a.animationName) a.cancel();
      const dir = i > old ? 1 : -1;
      if (!lite)
        phone.animate(
          [
            { transform: 'translateZ(0) rotateY(0)' },
            {
              transform: 'translate3d(0,0,-80px) rotateY(' + dir * -29 + 'deg) rotateX(-3deg)',
              offset: 0.28,
            },
            { transform: 'translate3d(0,-1%,66px) rotateY(' + dir * 9 + 'deg) rotateX(1deg)', offset: 0.65 },
            { transform: 'translateZ(0) rotateY(0)' },
          ],
          { duration: 1420, easing: 'cubic-bezier(.33,.1,.21,1)' },
        );
      if (i === 0)
        for (const a of show.getAnimations({ subtree: true })) {
          if (['shimmer', 'spark', 'streak', 'shine', 'trace'].includes(a.animationName)) {
            a.currentTime = 0;
            a.playbackRate = 1.18;
            a.play();
          }
        }
    }
    paint(0);
    wake();
  }
  const add = $('.add'),
    reset = $('.reset');
  function count(n) {
    if (current !== 2) return;
    interrupt();
    const now = performance.now(),
      k = easeOut((now - slide.time) / 570);
    const prev = slide.from + (slide.to - slide.from) * k;
    slide = { from: prev, to: n === 0 ? 0 : counter + 1, time: calm.matches ? now - 900 : now };
    counter = n;
    $('#value').textContent = String(counter);
    wake();
  }
  add.addEventListener('click', () => count(counter + 1));
  reset.addEventListener('click', () => count(0));
  const player = $('.listen'),
    song = $('.record strong'),
    reader = $('.record small'),
    waves = [];
  for (let i = 0; i < 23; i++) {
    const bar = document.createElement('i');
    bar.dataset.s = String(0.17 + rand() * 0.7);
    bar.style.transform = 'scaleY(' + bar.dataset.s + ')';
    waves.push(bar);
    $('.wave').append(bar);
  }
  function status(s) {
    const playing = s === 'on',
      waiting = s === 'wait';
    player.setAttribute('aria-pressed', String(playing));
    player.setAttribute(
      'aria-label',
      playing ? 'Приостановить чтение' : waiting ? 'Отменить загрузку' : 'Слушать суру Аль-Фатиха',
    );
    $('.listen-icon use').setAttribute('href', playing || waiting ? '#pause' : '#play');
    reader.textContent = waiting ? 'Загрузка…' : s === 'failed' ? 'Повторить загрузку' : 'Мишари Аль-Афаси';
    loading = waiting;
    if (!playing) {
      peak = 0;
      for (let b of waves) b.style.transform = 'scaleY(' + b.dataset.s + ')';
    }
    wake();
  }
  function sampleAudio() {
    if (audioEl.paused || !analyser || calm.matches) return;
    analyser.getByteFrequencyData(signal);
    let level = 0;
    for (let i = 0; i < 23; i++) {
      let x = signal[i + 1] / 255;
      level += x;
      waves[i].style.transform = 'scaleY(' + (x * 0.89 + 0.11) + ')';
    }
    peak = peak * 0.76 + (level * 0.24) / 23;
  }
  function stopSound() {
    if (!audioEl.paused || loading) audioEl.pause();
    status('off');
  }
  audioEl.addEventListener('timeupdate', () => {
    $('.timeRing').style.strokeDashoffset = audioEl.duration ? 1 - audioEl.currentTime / audioEl.duration : 1;
  });
  audioEl.addEventListener('playing', () => status('on'));
  audioEl.addEventListener('ended', () => {
    status('off');
    $('.timeRing').style.strokeDashoffset = 1;
  });
  audioEl.addEventListener('pause', () => status('off'));
  audioEl.addEventListener('error', () => status('failed'));
  player.addEventListener('click', async () => {
    if (!audioEl.paused || loading) {
      stopSound();
      return;
    }
    interrupt();
    status('wait');
    if (!audioEl.src || audioEl.error)
      audioEl.src = 'https://audio-cdn.tarteel.ai/quran/surah/alafasy/murattal/mp3/001.mp3';
    if (!sounds && window.AudioContext) {
      try {
        sounds = new AudioContext();
        analyser = sounds.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.74;
        signal = new Uint8Array(analyser.frequencyBinCount);
        const src = sounds.createMediaElementSource(audioEl);
        src.connect(analyser);
        analyser.connect(sounds.destination);
      } catch {
        analyser = null;
      }
    }
    if (sounds && sounds.state !== 'running') sounds.resume().catch(() => {});
    try {
      await audioEl.play();
    } catch (e) {
      if (e.name !== 'AbortError') status('failed');
    }
  });
  measure();
  frame.classList.add('starting');
  t0 = performance.now();
  layers[0].style.zIndex = 2;
  paint(0);
  wake();
  window.addEventListener(
    'resize',
    () => {
      measure();
      wake();
    },
    { passive: true },
  );
  calm.addEventListener('change', () => {
    measure();
    wake();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wake();
  });
  schedule();
  // An independent reading mode. No microphone, analytics or media request on entry.
  {
    const items = [
      {
        n: 1,
        ar: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
        ru: 'Во имя Аллаха, Милостивого, Милосердного!',
        ce: 'Ша сов къинхетаме а‚ къинхетаме а волчу Делан цIарца.',
      },
      {
        n: 2,
        ar: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ',
        ru: 'Хвала Аллаху, Господу миров,',
        ce: 'Хастам бу Далла – Iаламийн Дена ,',
      },
      {
        n: 3,
        ar: 'ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
        ru: 'Милостивому, Милосердному,',
        ce: 'Ша сов къинхетаме‚ къинхетаме волчу,',
      },
      {
        n: 4,
        ar: 'مَـٰلِكِ يَوْمِ ٱلدِّينِ',
        ru: 'Властелину Дня воздаяния!',
        ce: 'Шен долахь бекхаман де долчу.',
      },
      {
        n: 5,
        ar: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
        ru: 'Тебе одному мы поклоняемся и Тебя одного молим о помощи.',
        ce: 'Хьуна Iибадат до оха‚ Хьоьга гIо а доьху .',
      },
      {
        n: 6,
        ar: 'ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ',
        ru: 'Веди нас прямым путем,',
        ce: 'Нисде Ахь тхо нийсачу новкъа ,',
      },
      {
        n: 7,
        ar: 'صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ',
        ru: 'путем тех, кого Ты облагодетельствовал, не тех, на кого пал гнев, и не заблудших.',
        ce: 'Ахь шайна ниIмат деллачеран новкъа, Хьо шайна оьгIаз ца ваханчеран а‚ тила ца беллачеран а новкъа.',
      },
    ];
    const fol = $('#folio'),
      goBack = $('.leave'),
      get = $('.getapp'),
      startingEl = $('.openbook'),
      hints = $('.tip');
    const view = $('.study'),
      textOut = $('#meaning'),
      nameOut = $('#translator'),
      indexOut = $('#refno'),
      langs = all('[data-lng]'),
      rows = all('.verse'),
      mark = $('.litrow');
    const recall = $('.recall'),
      reveal = $('.expose'),
      playBtn = $('.fplay'),
      audio = $('.verseAudio'),
      prev = $('.prev'),
      next = $('.nextone'),
      repeat = $('.loopone'),
      say = $('#readingStatus'),
      track = $('.clockring'),
      action = $('#actionText');
    const bg = all('body > main,body > footer,body > .skip');
    const compact = matchMedia('(max-width:829px),(max-aspect-ratio:9/10),(max-height:525px)');
    const words = rows.map((row) => [...row.querySelectorAll('.aw')]);
    let v = 0,
      lng = 'ru',
      learn = false,
      seen = 0,
      loop = false,
      caller = null,
      sequence = 0,
      waiting = false,
      want = false,
      loaded = -1,
      finishTimer = 0,
      waitingTimer = 0;
    const pressed = (el, state) => el.setAttribute('aria-pressed', String(state));
    const hidden = () => fol.hidden;
    const animations = new Set();
    const emit = (el, frames, opts) => {
      if (calm.matches || hidden() || !el.animate) return;
      const anim = el.animate(frames, opts);
      animations.add(anim);
      anim.oncancel = anim.onfinish = () => animations.delete(anim);
    };
    const tell = (s) => {
      say.textContent = s;
    };
    const label = (i) => 'Аят ' + (i + 1) + ' из 7';
    function shine() {
      if (hidden()) return;
      const r = rows[v];
      mark.style.height = r.offsetHeight + 'px';
      mark.style.transform = 'translateY(' + r.offsetTop + 'px)';
    }
    function updateWords() {
      const showMore = learn && seen < words[v].length;
      rows.forEach((row, i) => {
        const here = i === v;
        pressed(row, here);
        const reading =
          learn && here
            ? words[i]
                .slice(0, seen)
                .map((s) => s.textContent)
                .join(' ')
            : items[i].ar;
        row.setAttribute(
          'aria-label',
          label(i) + (reading ? ', ' + reading : '') + (here && showMore ? ', открыть следующее слово' : ''),
        );
        words[i].forEach((w, k) => {
          const blank = learn && here && k >= seen;
          w.classList.toggle('masked', blank);
          if (blank) w.setAttribute('aria-hidden', 'true');
          else w.removeAttribute('aria-hidden');
        });
      });
      reveal.hidden = !learn;
      reveal.textContent = showMore ? 'Открыть слово' : v < 6 ? 'Следующий аят' : 'Сначала';
      pressed(recall, learn);
      recall.querySelector('span').textContent = learn ? 'Готово' : 'По памяти';
      recall.querySelector('use').setAttribute('href', learn ? '#fmCheck' : '#fmBlind');
      hints.textContent = learn
        ? showMore
          ? 'Вспомните аят и проверьте себя по словам'
          : 'Аят открыт целиком'
        : 'Выберите аят на соседней странице';
      fol.classList.toggle('learning', learn);
    }
    function updateText(motion = true) {
      for (const a of animations) a.cancel();
      indexOut.textContent = label(v);
      textOut.textContent = items[v][lng];
      textOut.lang = lng;
      textOut.classList.toggle('tall', v === 6);
      nameOut.textContent = lng === 'ru' ? 'Перевод Э. Кулиева' : 'Перевод М. Магомедова';
      langs.forEach((b) => pressed(b, b.dataset.lng === lng));
      if (motion)
        emit(
          textOut,
          [
            { opacity: 0.04, transform: 'translateY(7px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 330, easing: 'cubic-bezier(.25,.68,.22,1)' },
        );
      updateWords();
      shine();
    }
    function exposeWord() {
      if (seen >= words[v].length) {
        select((v + 1) % 7, false);
        return;
      }
      const item = words[v][seen++];
      updateWords();
      tell(item.textContent + (seen === words[v].length ? '. Аят открыт целиком' : ''));
    }
    function showPlay(state) {
      const on = state === 'active' || state === 'wait';
      waiting = state === 'wait';
      playBtn.classList.toggle('busy', waiting);
      pressed(playBtn, on);
      playBtn.querySelector('use').setAttribute('href', on ? '#pause' : '#play');
      const label =
        state === 'failed'
          ? 'Повторить'
          : waiting
            ? 'Загрузка…'
            : on
              ? 'Пауза'
              : state === 'paused'
                ? 'Продолжить'
                : loop
                  ? 'Слушать аят'
                  : v === 0
                    ? 'Слушать суру'
                    : (v === 1 ? 'Со ' : 'С ') + (v + 1) + '-го аята';
      playBtn.setAttribute('aria-label', (waiting ? 'Отменить загрузку' : label) + ' · Мишари Аль-Афаси');
      action.textContent =
        state === 'failed' ? 'Нет записи. Повторить' : on && !waiting ? 'Аят ' + (v + 1) + ' из 7' : label;
      if (!waiting) clearTimeout(waitingTimer);
    }
    function ringProgress() {
      const n = audio.duration && loaded === v ? audio.currentTime / audio.duration : 0;
      track.style.strokeDashoffset = String(1 - (Number.isFinite(n) ? clamp(n) : 0));
    }
    function halt(clear = false) {
      ++sequence;
      want = false;
      clearTimeout(waitingTimer);
      audio.pause();
      if (clear || waiting) {
        if (audio.hasAttribute('src')) {
          audio.removeAttribute('src');
          audio.load();
        }
        loaded = -1;
      }
      showPlay(loaded === v && audio.currentTime > 0 && !audio.ended ? 'paused' : 'off');
      ringProgress();
    }
    function select(i, keep = want) {
      halt(true);
      v = (i + 7) % 7;
      seen = 0;
      updateText();
      showPlay('off');
      if (keep) begin();
    }
    function url(i, n) {
      const basename = '001' + String(i + 1).padStart(3, '0') + '.mp3';
      return (
        [
          'https://verses.quran.com/Alafasy/mp3/',
          'https://everyayah.com/data/Alafasy_128kbps/',
          'https://verses.quran.foundation/Alafasy/mp3/',
        ][n] + basename
      );
    }
    function begin(source = 0) {
      if (hidden() || document.hidden || dialog.open) return;
      stopSound();
      const id = ++sequence;
      want = true;
      showPlay('wait');
      if (loaded !== v || source || audio.error) {
        loaded = v;
        audio.src = url(v, source);
      }
      if (audio.ended) audio.currentTime = 0;
      clearTimeout(waitingTimer);
      const retry = () => {
        if (id !== sequence || !want) return;
        if (source < 2) {
          begin(source + 1);
          return;
        }
        halt(true);
        showPlay('failed');
        tell('Запись недоступна. Проверьте подключение к интернету.');
      };
      waitingTimer = setTimeout(retry, 9000);
      audio
        .play()
        .then(() => {
          if (id === sequence && want) showPlay('active');
        })
        .catch((e) => {
          if (id !== sequence) return;
          if (e.name === 'NotAllowedError') {
            halt();
            tell('Нажмите воспроизведение ещё раз');
            return;
          }
          retry();
        });
    }
    function toggleRead() {
      if (want) halt();
      else begin();
    }
    audio.addEventListener('timeupdate', ringProgress);
    audio.addEventListener('error', () => {
      if (want && !waiting && audio.error) {
        halt(true);
        showPlay('failed');
      }
    });
    audio.addEventListener('ended', () => {
      if (!want || hidden()) return;
      if (loop) {
        const currentId = sequence;
        setTimeout(() => {
          if (!want || currentId !== sequence || hidden()) return;
          halt(true);
          begin();
        }, 60);
      } else if (v === 6) {
        halt(true);
        tell('Сура прочитана');
        action.textContent = 'Ещё раз';
        playBtn.setAttribute('aria-label', 'Слушать суру сначала');
      } else select(v + 1, true);
    });
    const startPlayback = () => {
      if (action.textContent === 'Ещё раз' && !want) {
        select(0, true);
        return;
      }
      toggleRead();
    };
    playBtn.addEventListener('click', startPlayback);
    $('.reciter').addEventListener('click', startPlayback);
    repeat.addEventListener('click', () => {
      loop = !loop;
      pressed(repeat, loop);
      repeat.querySelector('span').textContent = loop ? 'Повтор включён' : 'Повтор аята';
      if (!want) showPlay(loaded === v ? 'paused' : 'off');
      tell(loop ? 'Аят будет повторяться' : 'Повтор выключен');
    });
    prev.addEventListener('click', () => select(v - 1));
    next.addEventListener('click', () => select(v + 1));
    rows.forEach((r, i) =>
      r.addEventListener('click', () => {
        if (learn && i === v) {
          exposeWord();
          return;
        }
        if (v !== i) select(i);
        else {
          updateText();
          tell(label(v));
        }
      }),
    );
    langs.forEach((b) =>
      b.addEventListener('click', () => {
        if (lng === b.dataset.lng) return;
        lng = b.dataset.lng;
        updateText();
      }),
    );
    recall.addEventListener('click', () => {
      learn = !learn;
      seen = 0;
      if (learn) halt(true);
      updateWords();
      tell(learn ? 'Аят скрыт. Нажмите «Открыть слово», чтобы проверить себя.' : 'Аят открыт');
    });
    reveal.addEventListener('click', exposeWord);
    for (let i = 0; i < 56; i++) {
      const fleck = document.createElement('i');
      fleck.style.cssText =
        'left:' +
        (i % 2 === 0 ? rand() * 24 : 76 + rand() * 24) +
        '%;top:' +
        (rand() * 87 + 10) +
        '%;--o:' +
        (rand() * 0.47 + 0.08) +
        ';--lag:' +
        rand() * 1.25 +
        's;--time:' +
        (2 + rand() * 3.5) +
        's;scale:' +
        (rand() * 0.85 + 0.28);
      $('.flecks').append(fleck);
    }
    function finish() {
      clearTimeout(finishTimer);
      fol.classList.remove('playing-in');
    }
    function openFolio(from) {
      if (!hidden()) return;
      caller = from || startingEl;
      interrupt();
      stopSound();
      document.body.classList.add('reading');
      bg.forEach((el) => (el.inert = true));
      fol.hidden = false;
      view.scrollTop = 0;
      fol.classList.toggle('playing-in', !calm.matches);
      updateText(false);
      showPlay('off');
      fol.focus({ preventScroll: true });
      if (!calm.matches) finishTimer = setTimeout(finish, 2300);
      requestAnimationFrame(shine);
    }
    function closeFolio() {
      setMenu(false);
      if (hidden()) return;
      halt(true);
      finish();
      fol.hidden = true;
      learn = false;
      seen = 0;
      bg.forEach((el) => (el.inert = false));
      document.body.classList.remove('reading');
      frame.classList.remove('starting');
      measure();
      schedule();
      wake();
      if (caller && caller.isConnected) caller.focus({ preventScroll: true });
    }
    all('[data-read]').forEach((b) => b.addEventListener('click', () => openFolio(b)));
    goBack.addEventListener('click', closeFolio);
    get.addEventListener('click', () => {
      halt();
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else {
        closeFolio();
        link('#download');
      }
    });
    dialog.addEventListener('close', () => {
      if (!hidden()) get.focus({ preventScroll: true });
    });
    fol.addEventListener('keydown', (e) => {
      if (dialog.open || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeFolio();
        return;
      }
      if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        select(e.key === 'End' ? 6 : e.key === 'Home' ? 0 : v + (e.key === 'ArrowRight' ? 1 : -1));
        return;
      }
      if (e.key === ' ' && e.target === fol) {
        e.preventDefault();
        startPlayback();
        return;
      }
      if (e.key === 'Tab') {
        const tabbable = [
          goBack,
          picker,
          get,
          ...(compact.matches ? rows : []),
          ...langs,
          recall,
          ...(learn ? [reveal] : []),
          ...(compact.matches ? [] : rows),
          $('.reciter'),
          prev,
          playBtn,
          next,
          repeat,
        ];
        const p = tabbable.indexOf(document.activeElement);
        e.preventDefault();
        tabbable[
          p < 0
            ? e.shiftKey
              ? tabbable.length - 1
              : 0
            : (p + (e.shiftKey ? -1 : 1) + tabbable.length) % tabbable.length
        ].focus();
      }
    });
    window.addEventListener(
      'resize',
      () => {
        if (!hidden()) {
          finish();
          requestAnimationFrame(shine);
        }
      },
      { passive: true },
    );
    document.fonts.ready.then(shine);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !hidden()) halt();
    });
    window.addEventListener('pagehide', () => {
      if (!hidden()) halt(true);
    });
    const picker = $('.tonePick'),
      menu = $('#toneOptions'),
      tones = all('[data-tone]'),
      flip = $('.switchApp');
    function setMenu(on) {
      menu.hidden = !on;
      picker.setAttribute('aria-expanded', String(on));
    }
    function adopt(key) {
      const dark = key === 'night';
      root.dataset.app = dark ? 'dark' : 'light';
      fol.dataset.page = key;
      flip.setAttribute('aria-checked', String(dark));
      flip.title = dark ? 'Светлая тема' : 'Тёмная тема';
      document.querySelector('meta[name=theme-color]').setAttribute('content', dark ? '#121311' : '#f6f3eb');
      for (const btn of tones) {
        const active = btn.dataset.tone === key;
        pressed(btn, active);
        if (active) {
          picker.querySelector('span').textContent = btn.textContent;
          picker.setAttribute('aria-label', 'Тема страницы. ' + btn.textContent);
        }
      }
      $('.pocket').setAttribute('aria-hidden', String(dark));
      for (const screen of all('img.screen'))
        screen.setAttribute('aria-hidden', String(!dark || !screen.classList.contains('on')));
      if (hidden()) wake();
    }
    function switchMode() {
      const target = root.dataset.app === 'dark' ? 'classic' : 'night';
      if (calm.matches || !document.startViewTransition || lite) {
        adopt(target);
        return;
      }
      const spot = flip.getBoundingClientRect(),
        cx = spot.x + spot.width / 2,
        cy = spot.y + spot.height / 2;
      root.style.setProperty('--eclipse-x', cx + 'px');
      root.style.setProperty('--eclipse-y', cy + 'px');
      root.style.setProperty(
        '--eclipse-r',
        Math.ceil(Math.hypot(Math.max(innerWidth - cx, cx), Math.max(innerHeight - cy, cy))) + 'px',
      );
      let applied = false;
      try {
        const effect = document.startViewTransition(() => {
          adopt(target);
          applied = true;
        });
        effect.ready.catch(() => {});
        effect.finished.catch(() => {
          if (!applied) adopt(target);
        });
      } catch {
        adopt(target);
      }
    }
    flip.addEventListener('click', switchMode);
    picker.addEventListener('click', () => setMenu(menu.hidden));
    tones.forEach((btn) =>
      btn.addEventListener('click', () => {
        adopt(btn.dataset.tone);
        setMenu(false);
        picker.focus({ preventScroll: true });
      }),
    );
    document.addEventListener('pointerdown', (e) => {
      if (!menu.hidden && !e.target.closest('.paperTools')) setMenu(false);
    });
    fol.addEventListener(
      'keydown',
      (e) => {
        if (!menu.hidden && e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setMenu(false);
          picker.focus();
        }
        if (!menu.hidden && e.key === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
          const a = tones.indexOf(document.activeElement);
          tones[(a + (e.shiftKey ? 3 : 1)) % 4].focus();
        }
      },
      true,
    );
    const initial =
      location.hash === '#day'
        ? 'classic'
        : location.hash === '#night'
          ? 'night'
          : root.dataset.app === 'dark'
            ? 'night'
            : 'classic';
    adopt(initial);
    if (location.hash === '#read') openFolio();
  }
})();
