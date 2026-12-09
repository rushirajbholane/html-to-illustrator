// HTML to Illustrator - DOM -> layered SVG converter (runs in the page).
(() => {
  if (window.__h2aiLoaded) return;
  window.__h2aiLoaded = true;

  const SKIP = new Set(['script', 'style', 'noscript', 'head', 'meta', 'link', 'template', 'title', 'base', 'source', 'track', 'param', 'datalist', 'area', 'map']);
  const cv = document.createElement('canvas');
  const g2 = cv.getContext('2d');

  const f2 = n => Math.round(n * 100) / 100;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const RGB = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?\s*\)$/;

  // ---------- colour ----------
  function color(str) {
    if (!str || str === 'transparent') return null;
    let m = str.match(RGB);
    if (!m) {
      // normalise oklch(), color(), hsl(), named colours... through canvas
      g2.fillStyle = '#000';
      g2.fillStyle = str;
      const v = g2.fillStyle;
      if (v[0] === '#') return { hex: v, a: 1 };
      m = v.match(RGB);
      if (!m) return null;
    }
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (a <= 0) return null;
    const hex = '#' + [m[1], m[2], m[3]].map(v => Math.round(parseFloat(v)).toString(16).padStart(2, '0')).join('');
    return { hex, a };
  }
  const fillAttr = c => `fill="${c.hex}"` + (c.a < 1 ? ` fill-opacity="${f2(c.a)}"` : '');

  // ---------- geometry ----------
  const rectOf = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
  };

  function radii(cs, w, h) {
    const p = (k, ref) => {
      const v = cs[k].split(' ');
      const f = (s, rf) => (s && s.endsWith('%') ? (parseFloat(s) / 100) * rf : parseFloat(s) || 0);
      return [f(v[0], w), f(v[1] || v[0], h)];
    };
    const r = [p('borderTopLeftRadius'), p('borderTopRightRadius'), p('borderBottomRightRadius'), p('borderBottomLeftRadius')];
    const e = 1e-6;
    const k = Math.min(1,
      w / Math.max(e, r[0][0] + r[1][0]), w / Math.max(e, r[3][0] + r[2][0]),
      h / Math.max(e, r[0][1] + r[3][1]), h / Math.max(e, r[1][1] + r[2][1]));
    return r.map(([a, b]) => [a * k, b * k]);
  }
  const noRadius = r => r.every(([a, b]) => a <= 0 || b <= 0);

  function rrPath(x, y, w, h, r, d = 0) {
    x += d; y += d; w -= 2 * d; h -= 2 * d;
    if (w <= 0 || h <= 0) return '';
    const [tl, tr, br, bl] = r.map(([a, b]) => [Math.max(0, a - d), Math.max(0, b - d)]);
    const A = (c, ex, ey) => (c[0] > 0 && c[1] > 0 ? `A${f2(c[0])} ${f2(c[1])} 0 0 1 ${f2(ex)} ${f2(ey)}` : `L${f2(ex)} ${f2(ey)}`);
    return `M${f2(x + tl[0])} ${f2(y)}H${f2(x + w - tr[0])}${A(tr, x + w, y + tr[1])}V${f2(y + h - br[1])}${A(br, x + w - br[0], y + h)}H${f2(x + bl[0])}${A(bl, x, y + h - bl[1])}V${f2(y + tl[1])}${A(tl, x + tl[0], y)}Z`;
  }
  function shape(b, r, attrs, d = 0) {
    if (noRadius(r)) {
      const w = b.w - 2 * d, h = b.h - 2 * d;
      return w > 0 && h > 0 ? `<rect x="${f2(b.x + d)}" y="${f2(b.y + d)}" width="${f2(w)}" height="${f2(h)}" ${attrs}/>` : '';
    }
    const p = rrPath(b.x, b.y, b.w, b.h, r, d);
    return p ? `<path d="${p}" ${attrs}/>` : '';
  }

  // ---------- parsing helpers ----------
  function splitTop(s) {
    const out = []; let d = 0, cur = '';
    for (const ch of s) {
      if (ch === '(') d++;
      if (ch === ')') d--;
      if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  const COLOR_RE = /^(rgba?\([^)]*\)|hsla?\([^)]*\)|(?:color|oklab|oklch|lab|lch|color-mix)\((?:[^()]|\([^)]*\))*\)|#[0-9a-f]{3,8}|[a-z]+)/i;

  function parseStops(args, L) {
    const st = [];
    for (const a of args) {
      if (/^-?[\d.]+(%|px)$/.test(a)) continue; // colour hint
      const m = a.match(COLOR_RE);
      if (!m) continue;
      const c = color(m[1]);
      const pos = a.slice(m[1].length).trim().split(/\s+/).filter(Boolean).map(p => (p.endsWith('%') ? parseFloat(p) / 100 : p.endsWith('px') ? parseFloat(p) / L : parseFloat(p) / L));
      const col = c || { hex: '#000000', a: 0 };
      if (pos.length === 0) st.push({ c: col, o: null });
      else pos.forEach(p => st.push({ c: col, o: p }));
    }
    if (st.length < 2) return null;
    if (st[0].o === null) st[0].o = 0;
    if (st[st.length - 1].o === null) st[st.length - 1].o = 1;
    for (let i = 1; i < st.length; i++) if (st[i].o !== null && st[i].o < st[i - 1].o) st[i].o = st[i - 1].o;
    for (let i = 1; i < st.length - 1; i++) {
      if (st[i].o === null) {
        let j = i; while (st[j].o === null) j++;
        const a = st[i - 1].o, b = st[j].o;
        for (let k = i; k < j; k++) st[k].o = a + ((b - a) * (k - i + 1)) / (j - i + 1);
      }
    }
    return st.map(s => `<stop offset="${f2(Math.min(1, Math.max(0, s.o)))}" stop-color="${s.c.hex}"${s.c.a < 1 ? ` stop-opacity="${f2(s.c.a)}"` : ''}/>`).join('');
  }

  function gradientFill(layer, b, S) {
    const m = layer.match(/^(?:repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/);
    if (!m || m[1] === 'conic') return null;
    const parts = splitTop(m[2]);
    const id = 'grad' + ++S.uid;
    const { x, y, w, h } = b;
    if (m[1] === 'linear') {
      let ang = 180, args = parts;
      const first = parts[0];
      if (/^(to |-?[\d.]+(deg|turn|rad|grad))/.test(first)) {
        args = parts.slice(1);
        if (first.startsWith('to ')) {
          const t = first.slice(3).split(/\s+/);
          const at = (Math.atan2(w, h) * 180) / Math.PI;
          const has = k => t.includes(k);
          if (t.length === 1) ang = has('top') ? 0 : has('right') ? 90 : has('bottom') ? 180 : 270;
          else ang = has('top') && has('right') ? at : has('bottom') && has('right') ? 180 - at : has('bottom') && has('left') ? 180 + at : 360 - at;
        } else {
          const v = parseFloat(first);
          ang = first.endsWith('turn') ? v * 360 : first.endsWith('rad') ? (v * 180) / Math.PI : first.endsWith('grad') ? v * 0.9 : v;
        }
      }
      const th = (ang * Math.PI) / 180, dx = Math.sin(th), dy = -Math.cos(th);
      const L = Math.abs(w * dx) + Math.abs(h * dy) || 1;
      const cx = x + w / 2, cy = y + h / 2;
      const stops = parseStops(args, L);
      if (!stops) return null;
      S.defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f2(cx - (dx * L) / 2)}" y1="${f2(cy - (dy * L) / 2)}" x2="${f2(cx + (dx * L) / 2)}" y2="${f2(cy + (dy * L) / 2)}">${stops}</linearGradient>`);
    } else {
      let args = parts, cx = x + w / 2, cy = y + h / 2;
      const first = parts[0];
      if (/^(circle|ellipse|closest|farthest|at\s)/.test(first) || /^-?[\d.]+(px|%)/.test(first)) {
        args = parts.slice(1);
        const at = first.match(/at\s+(.+)$/);
        if (at) {
          const t = at[1].split(/\s+/);
          const pv = (s, ref, o) => (s === 'left' || s === 'top' ? o : s === 'right' || s === 'bottom' ? o + ref : s === 'center' ? o + ref / 2 : s.endsWith('%') ? o + (parseFloat(s) / 100) * ref : o + parseFloat(s));
          cx = pv(t[0], w, x);
          cy = pv(t[1] || 'center', h, y);
        }
      }
      const fx = Math.max(cx - x, x + w - cx), fy = Math.max(cy - y, y + h - cy);
      const circle = /circle/.test(first);
      const rx = circle ? Math.hypot(fx, fy) : fx * Math.SQRT2, ry = circle ? rx : fy * Math.SQRT2;
      const stops = parseStops(args, rx || 1);
      if (!stops) return null;
      S.defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${f2(cx)} ${f2(cy)}) scale(${f2(rx)} ${f2(ry)})">${stops}</radialGradient>`);
    }
    return `url(#${id})`;
  }

  // ---------- images ----------
  const imgCache = new Map();
  const blobToData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });

  async function normalizeImage(dataUrl) {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const w = img.naturalWidth || 300, h = img.naturalHeight || 150;
    const isSvg = dataUrl.startsWith('data:image/svg');
    const MAX = 2048;
    const k = Math.min(1, MAX / Math.max(w, h));
    if (!isSvg && k === 1) return { href: dataUrl, w, h };
    const s = isSvg ? Math.max(1, Math.min(2, MAX / Math.max(w, h))) : k;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { href: c.toDataURL('image/png'), w, h };
  }
  function toData(url) {
    if (imgCache.has(url)) return imgCache.get(url);
    const p = (async () => {
      try {
        let dataUrl;
        if (url.startsWith('data:')) dataUrl = url;
        else if (url.startsWith('blob:')) dataUrl = await blobToData(await (await fetch(url)).blob());
        else {
          const res = await chrome.runtime.sendMessage({ type: 'h2ai-fetch', url });
          if (res && res.ok) dataUrl = res.dataUrl;
        }
        return dataUrl ? await normalizeImage(dataUrl) : null;
      } catch (e) { return null; }
    })();
    imgCache.set(url, p);
    return p;
  }

  const par = (pos, mode) => {
    const t = (pos || '50% 50%').split(/\s+/);
    const m = s => (s === 'left' || s === 'top' ? 0 : s === 'right' || s === 'bottom' ? 100 : s === 'center' ? 50 : s.endsWith('%') ? parseFloat(s) : 50);
    const px = m(t[0]), py = m(t[1] || 'center');
    const X = px <= 25 ? 'xMin' : px < 75 ? 'xMid' : 'xMax';
    const Y = py <= 25 ? 'YMin' : py < 75 ? 'YMid' : 'YMax';
    return X + Y + ' ' + mode;
  };

  // place an <image> in box b with CSS-like fit; always clipped to the box
  function placeImage(img, b, fit, pos, S, r) {
    let aspect;
    if (fit === 'cover') aspect = par(pos, 'slice');
    else if (fit === 'contain' || fit === 'scale-down' || fit === 'none') aspect = par(pos, 'meet');
    else aspect = 'none';
    const id = 'clip' + ++S.uid;
    S.defs.push(`<clipPath id="${id}">${shape(b, r || [[0, 0], [0, 0], [0, 0], [0, 0]], '')}</clipPath>`);
    return `<g clip-path="url(#${id})"><image x="${f2(b.x)}" y="${f2(b.y)}" width="${f2(b.w)}" height="${f2(b.h)}" preserveAspectRatio="${aspect}" xlink:href="${img.href}"/></g>`;
  }

  // ---------- text ----------
  const ascCache = new Map();
  function metrics(cs) {
    const key = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if (ascCache.has(key)) return ascCache.get(key);
    g2.font = key;
    const m = g2.measureText('Hg');
    const fs = parseFloat(cs.fontSize);
    const v = { asc: m.fontBoundingBoxAscent ?? fs * 0.8, desc: m.fontBoundingBoxDescent ?? fs * 0.2 };
    ascCache.set(key, v);
    return v;
  }
  function textStyleAttrs(cs, S) {
    const c = color(cs.color) || { hex: '#000000', a: 1 };
    const fam = cs.fontFamily.replace(/"/g, "'");
    S.fonts.add(fam.split(',')[0].replace(/'/g, '').trim() + ' ' + cs.fontWeight);
    let a = `font-family="${esc(fam)}" font-size="${f2(parseFloat(cs.fontSize))}" font-weight="${cs.fontWeight}"`;
    if (cs.fontStyle !== 'normal') a += ` font-style="${cs.fontStyle}"`;
    if (cs.letterSpacing !== 'normal' && parseFloat(cs.letterSpacing)) a += ` letter-spacing="${f2(parseFloat(cs.letterSpacing))}"`;
    const dec = cs.textDecorationLine;
    if (dec && dec !== 'none') a += ` text-decoration="${dec}"`;
    return a + ' ' + fillAttr(c);
  }
  function transformText(t, cs) {
    const tt = cs.textTransform;
    if (tt === 'uppercase') return t.toUpperCase();
    if (tt === 'lowercase') return t.toLowerCase();
    if (tt === 'capitalize') return t.replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase());
    return t;
  }
  const pre = cs => /^pre/.test(cs.whiteSpace);

  function textNode(n, cs, S) {
    const raw = n.data;
    if (!raw.trim()) return '';
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter(q => q.width > 0.1 && q.height > 0.1);
    if (!rects.length) return '';
    const lines = [];
    if (rects.length === 1) {
      let t = raw;
      if (!pre(cs)) {
        // keep a boundary space only if the browser actually rendered it (inline runs like "<b>bold</b> and")
        const shown = i => { range.setStart(n, i); range.setEnd(n, i + 1); return range.getBoundingClientRect().width > 0; };
        t = raw.replace(/\s+/g, ' ');
        if (t[0] === ' ' && !shown(0)) t = t.slice(1);
        if (t.endsWith(' ') && !shown(raw.length - 1)) t = t.slice(0, -1);
      }
      lines.push({ t, x: rects[0].left, top: rects[0].top, h: rects[0].height });
    } else {
      let cur = null;
      for (let i = 0; i < raw.length; i++) {
        range.setStart(n, i); range.setEnd(n, i + 1);
        const q = range.getBoundingClientRect();
        if (!q.width && !q.height) continue; // collapsed whitespace / line break
        if (cur && Math.abs(q.top - cur.top) < cur.h * 0.5) cur.t += raw[i];
        else lines.push((cur = { t: raw[i], x: q.left, top: q.top, h: q.height }));
      }
      lines.forEach(l => (l.t = l.t.replace(/\s+/g, ' ')));
    }
    const { asc } = metrics(cs);
    const attrs = textStyleAttrs(cs, S);
    let out = '';
    for (const l of lines) {
      if (!l.t.trim()) continue;
      out += `<text x="${f2(l.x + scrollX)}" y="${f2(l.top + scrollY + asc)}" ${attrs} xml:space="preserve">${esc(transformText(l.t, cs))}</text>`;
      S.texts++;
    }
    return out;
  }

  // ---------- own painting of an element ----------
  function parseShadows(v) {
    if (!v || v === 'none') return [];
    return splitTop(v).map(s => {
      if (/\binset\b/.test(s)) return null;
      const cm = s.match(/rgba?\([^)]*\)|hsla?\([^)]*\)|(?:color|oklab|oklch|lab|lch)\((?:[^()]|\([^)]*\))*\)|#[0-9a-f]{3,8}/i);
      const c = cm ? color(cm[0]) : null;
      const nums = s.replace(cm ? cm[0] : '', '').trim().split(/\s+/).map(parseFloat).filter(n => !isNaN(n));
      return c && nums.length >= 2 ? { c, x: nums[0], y: nums[1], blur: nums[2] || 0, spread: nums[3] || 0 } : null;
    }).filter(Boolean);
  }

  function shadowsSvg(cs, b, rad, S) {
    let out = '';
    for (const s of parseShadows(cs.boxShadow).reverse()) {
      const id = 'shd' + ++S.uid;
      const sb = { x: b.x + s.x - s.spread, y: b.y + s.y - s.spread, w: b.w + 2 * s.spread, h: b.h + 2 * s.spread };
      const r = rad.map(([a, c]) => [Math.max(0, a + s.spread), Math.max(0, c + s.spread)]);
      if (s.blur > 0) S.defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${f2(s.blur / 2)}"/></filter>`);
      out += `<g id="shadow">${shape(sb, r, fillAttr(s.c) + (s.blur > 0 ? ` filter="url(#${id})"` : ''))}</g>`;
    }
    return out;
  }

  async function backgroundsSvg(cs, b, rad, S) {
    let out = '';
    const c = color(cs.backgroundColor);
    if (c) out += shape(b, rad, fillAttr(c));
    if (cs.backgroundImage === 'none' || /text/.test(cs.backgroundClip)) return out;
    const layers = splitTop(cs.backgroundImage);
    const sizes = splitTop(cs.backgroundSize), poss = splitTop(cs.backgroundPosition);
    for (let i = layers.length - 1; i >= 0; i--) {
      const L = layers[i];
      const url = L.match(/^url\(["']?(.*?)["']?\)$/);
      if (url) {
        if (!S.opts.images) continue;
        const img = await toData(url[1]);
        if (!img) continue;
        const sz = (sizes[i % sizes.length] || 'auto').trim();
        const pos = (poss[i % poss.length] || '0% 0%').trim();
        if (sz === 'cover' || sz === 'contain' || sz === '100% 100%') {
          out += placeImage(img, b, sz === '100% 100%' ? 'fill' : sz, pos, S, rad);
        } else {
          // explicit / natural size: position inside box, clipped
          const t = sz.split(/\s+/);
          const pv = (s, ref) => (!s || s === 'auto' ? null : s.endsWith('%') ? (parseFloat(s) / 100) * ref : parseFloat(s));
          let iw = pv(t[0], b.w), ih = pv(t[1], b.h);
          if (iw == null && ih == null) { iw = img.w; ih = img.h; }
          else if (iw == null) iw = (ih * img.w) / img.h;
          else if (ih == null) ih = (iw * img.h) / img.w;
          const pp = pos.split(/\s+/);
          const place = (s, free) => (s === 'left' || s === 'top' ? 0 : s === 'right' || s === 'bottom' ? free : s === 'center' ? free / 2 : s.endsWith('%') ? (parseFloat(s) / 100) * free : parseFloat(s) || 0);
          const ix = b.x + place(pp[0], b.w - iw), iy = b.y + place(pp[1] || 'center', b.h - ih);
          const id = 'clip' + ++S.uid;
          S.defs.push(`<clipPath id="${id}">${shape(b, rad, '')}</clipPath>`);
          out += `<g clip-path="url(#${id})"><image x="${f2(ix)}" y="${f2(iy)}" width="${f2(iw)}" height="${f2(ih)}" preserveAspectRatio="none" xlink:href="${img.href}"/></g>`;
        }
      } else {
        const fill = gradientFill(L, b, S);
        if (fill) out += shape(b, rad, `fill="${fill}"`);
      }
    }
    return out;
  }

  function bordersSvg(cs, b, rad) {
    const sides = ['Top', 'Right', 'Bottom', 'Left'];
    const w = sides.map(s => (/none|hidden/.test(cs['border' + s + 'Style']) ? 0 : parseFloat(cs['border' + s + 'Width']) || 0));
    if (!w.some(v => v > 0)) return '';
    const cols = sides.map(s => cs['border' + s + 'Color']);
    const styles = sides.map(s => cs['border' + s + 'Style']);
    if (w.every(v => v === w[0]) && cols.every(c => c === cols[0]) && styles.every(s => s === styles[0])) {
      const c = color(cols[0]);
      if (!c) return '';
      const d = w[0] / 2;
      let dash = '';
      if (styles[0] === 'dashed') dash = ` stroke-dasharray="${f2(w[0] * 3)} ${f2(w[0] * 3)}"`;
      if (styles[0] === 'dotted') dash = ` stroke-dasharray="0 ${f2(w[0] * 2)}" stroke-linecap="round"`;
      return shape(b, rad, `fill="none" stroke="${c.hex}"${c.a < 1 ? ` stroke-opacity="${f2(c.a)}"` : ''} stroke-width="${f2(w[0])}"${dash}`, d);
    }
    let out = '';
    const add = (x, y, ww, hh, col) => { const c = color(col); if (c && ww > 0 && hh > 0) out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(ww)}" height="${f2(hh)}" ${fillAttr(c)}/>`; };
    add(b.x, b.y, b.w, w[0], cols[0]);
    add(b.x, b.y + b.h - w[2], b.w, w[2], cols[2]);
    add(b.x, b.y + w[0], w[3], b.h - w[0] - w[2], cols[3]);
    add(b.x + b.w - w[1], b.y + w[0], w[1], b.h - w[0] - w[2], cols[1]);
    return out;
  }

  const contentBox = (cs, b) => {
    const g = k => parseFloat(cs[k]) || 0;
    const l = g('borderLeftWidth') + g('paddingLeft'), t = g('borderTopWidth') + g('paddingTop');
    return { x: b.x + l, y: b.y + t, w: b.w - l - g('borderRightWidth') - g('paddingRight'), h: b.h - t - g('borderBottomWidth') - g('paddingBottom') };
  };
  const placeholderBox = (b, rad, label) =>
    `<g id="${label}">` + shape(b, rad, 'fill="#e5e5e5" stroke="#9a9a9a" stroke-width="1"') + `<line x1="${f2(b.x)}" y1="${f2(b.y)}" x2="${f2(b.x + b.w)}" y2="${f2(b.y + b.h)}" stroke="#9a9a9a"/><line x1="${f2(b.x + b.w)}" y1="${f2(b.y)}" x2="${f2(b.x)}" y2="${f2(b.y + b.h)}" stroke="#9a9a9a"/></g>`;

  async function replacedSvg(el, tag, cs, b, rad, S) {
    const cb = contentBox(cs, b);
    if (tag === 'img') {
      if (!S.opts.images) return placeholderBox(cb, rad, 'image');
      const src = el.currentSrc || el.src;
      const img = src && (await toData(src));
      if (img) return placeImage(img, cb, cs.objectFit, cs.objectPosition, S, rad);
      return placeholderBox(cb, rad, 'image-unavailable');
    }
    if (tag === 'canvas') {
      try {
        const img = await normalizeImage(el.toDataURL('image/png'));
        return placeImage(img, cb, 'fill', '', S, rad);
      } catch (e) { return placeholderBox(cb, rad, 'canvas'); }
    }
    if (tag === 'video') {
      if (el.poster && S.opts.images) { const img = await toData(el.poster); if (img) return placeImage(img, cb, cs.objectFit, cs.objectPosition, S, rad); }
      return placeholderBox(cb, rad, 'video');
    }
    if (tag === 'iframe' || tag === 'object' || tag === 'embed') return placeholderBox(cb, rad, 'embed');
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      const type = (el.type || '').toLowerCase();
      if (tag === 'input' && /^(checkbox|radio|range|color|file|image|hidden)$/.test(type)) return '';
      let val = tag === 'select' ? (el.selectedOptions[0]?.text || '') : el.value;
      let ph = false;
      if (!val && el.placeholder) { val = el.placeholder; ph = true; }
      if (!val) return '';
      const c = ph ? { hex: '#757575', a: 1 } : color(cs.color) || { hex: '#000000', a: 1 };
      const { asc, desc } = metrics(cs);
      const attrs = textStyleAttrs(cs, S).replace(/fill="[^"]*"( fill-opacity="[^"]*")?/, fillAttr(c));
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
      const center = tag === 'input' && /^(button|submit|reset)$/.test(type);
      const ax = center ? cb.x + cb.w / 2 : cb.x;
      const anchor = center ? ' text-anchor="middle"' : '';
      if (tag === 'textarea') {
        return val.split('\n').map((ln, i) => `<text x="${f2(ax)}" y="${f2(cb.y + i * lh + (lh + asc - desc) / 2)}" ${attrs}${anchor} xml:space="preserve">${esc(ln)}</text>`).join('');
      }
      S.texts++;
      return `<text x="${f2(ax)}" y="${f2(cb.y + cb.h / 2 + (asc - desc) / 2)}" ${attrs}${anchor} xml:space="preserve">${esc(val)}</text>`;
    }
    return '';
  }

  // ---------- inline <svg> ----------
  const SVG_PROPS = ['fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'stop-color', 'stop-opacity', 'font-family', 'font-size', 'font-weight'];
  const PAINT_SERVERS = /^(defs|symbol|clippath|mask|lineargradient|radialgradient|pattern|marker|filter|style|title|desc|stop|metadata)$/i;
  function inlineSvg(el, cs, S) {
    const r = rectOf(el);
    if (r.w <= 0 || r.h <= 0 || cs.visibility !== 'visible') return '';
    const c = el.cloneNode(true);
    const src = [el, ...el.querySelectorAll('*')], dst = [c, ...c.querySelectorAll('*')];
    const kill = [];
    src.forEach((s, i) => {
      const k = getComputedStyle(s), d = dst[i];
      if (k.display === 'none' && !PAINT_SERVERS.test(s.tagName)) { kill.push(d); return; }
      if (/^(use|style)$/i.test(s.tagName)) return;
      if (i > 0 && !/^(path|rect|circle|ellipse|line|polyline|polygon|text|tspan|g|image|stop)$/i.test(s.tagName)) return;
      SVG_PROPS.forEach(p => { const v = k.getPropertyValue(p); if (v && (i > 0 || p === 'color')) d.setAttribute(p, v); });
    });
    kill.forEach(k => k.remove());
    c.querySelectorAll('[style]').forEach(n => n.removeAttribute('style'));
    c.removeAttribute('style'); c.removeAttribute('class');
    c.setAttribute('x', f2(r.x)); c.setAttribute('y', f2(r.y));
    c.setAttribute('width', f2(r.w)); c.setAttribute('height', f2(r.h));
    if (!c.getAttribute('viewBox')) c.setAttribute('viewBox', `0 0 ${el.width?.baseVal?.value || r.w} ${el.height?.baseVal?.value || r.h}`);
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    c.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    // <use> may reference symbols declared elsewhere in the page - inline them
    c.querySelectorAll('use').forEach(u => {
      const href = u.getAttribute('href') || u.getAttribute('xlink:href');
      if (href && href.startsWith('#') && !c.querySelector(href)) {
        const t = document.querySelector(href);
        if (t) { let defs = c.querySelector('defs'); if (!defs) { defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs'); c.prepend(defs); } defs.appendChild(t.cloneNode(true)); }
      }
    });
    const op = parseFloat(cs.opacity);
    S.svgs++;
    return `<g id="${S.name(el)}"${op < 1 ? ` opacity="${f2(op)}"` : ''}>${new XMLSerializer().serializeToString(c)}</g>`;
  }

  // ---------- tree walk ----------
  async function kids(el, depth, S, cs) {
    const items = [];
    let i = 0;
    for (const n of el.childNodes) {
      if (n.nodeType === 1) {
        const c = getComputedStyle(n);
        const z = c.position !== 'static' && c.zIndex !== 'auto' ? parseInt(c.zIndex) || 0 : 0;
        items.push({ n, z, i: i++ });
      } else if (n.nodeType === 3 && n.data.trim()) items.push({ n, z: 0, i: i++ });
    }
    items.sort((a, b) => a.z - b.z || a.i - b.i);
    let out = '';
    for (const it of items) {
      if (it.n.nodeType === 1) out += await walk(it.n, depth + 1, S);
      else if (cs.visibility === 'visible') out += textNode(it.n, cs, S);
    }
    return out;
  }

  async function walk(el, depth, S) {
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag) || el.namespaceURI === 'http://www.w3.org/2000/svg' && tag !== 'svg') return '';
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return '';
    const op = parseFloat(cs.opacity);
    if (op === 0) return '';
    S.count++;
    if (cs.display === 'contents') return kids(el, depth, S, cs);
    if (tag === 'svg') return inlineSvg(el, cs, S);

    const b = rectOf(el);
    const rad = radii(cs, b.w, b.h);
    let own = '';
    if (cs.visibility === 'visible' && b.w > 0 && b.h > 0) {
      if (S.opts.shadows) own += shadowsSvg(cs, b, rad, S);
      own += await backgroundsSvg(cs, b, rad, S);
      own += bordersSvg(cs, b, rad);
      own += await replacedSvg(el, tag, cs, b, rad, S);
    }
    const noKids = tag === 'select' || tag === 'textarea' || tag === 'canvas' || tag === 'video' || tag === 'iframe';
    let inner = noKids ? '' : await kids(el, depth, S, cs);

    const clips = (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') && tag !== 'html' && tag !== 'body' && b.w > 0 && b.h > 0;
    if (clips && inner) {
      const g = k => parseFloat(cs[k]) || 0;
      const pb = { x: b.x + g('borderLeftWidth'), y: b.y + g('borderTopWidth'), w: b.w - g('borderLeftWidth') - g('borderRightWidth'), h: b.h - g('borderTopWidth') - g('borderBottomWidth') };
      const id = 'clip' + ++S.uid;
      S.defs.push(`<clipPath id="${id}">${shape(pb, rad.map(([a, c]) => [Math.max(0, a - g('borderLeftWidth')), Math.max(0, c - g('borderTopWidth'))]), '')}</clipPath>`);
      inner = `<g clip-path="url(#${id})">${inner}</g>`;
    }
    if (!own && !inner) return '';

    const mode = S.opts.layers;
    const group = op < 1 || mode === 'full' || (mode === 'simple' && (depth <= 2 || own)) || (mode === 'flat' && depth <= 1);
    if (!group) return own + inner;
    return `<g id="${S.name(el)}"${op < 1 ? ` opacity="${f2(op)}"` : ''}>${own}${inner}</g>`;
  }

  // ---------- capture ----------
  function makeState(opts) {
    const names = new Map();
    return {
      opts, defs: [], uid: 0, count: 0, texts: 0, svgs: 0, fonts: new Set(),
      name(el) {
        let s = el.tagName.toLowerCase();
        if (el.id) s += '_' + el.id; else if (typeof el.className === 'string' && el.classList.length) s += '.' + el.classList[0];
        s = s.replace(/[^A-Za-z0-9_.\-]/g, '_').replace(/^([^A-Za-z_])/, '_$1').slice(0, 60);
        const n = (names.get(s) || 0) + 1;
        names.set(s, n);
        return n === 1 ? s : s + '_' + n;
      }
    };
  }

  async function capture(mode, opts, target) {
    const S = makeState(opts);
    const de = document.documentElement, body = document.body;
    let vb, root = de, note = '';
    if (mode === 'element') { root = target; vb = rectOf(target); }
    else if (mode === 'viewport') vb = { x: scrollX, y: scrollY, w: innerWidth, h: innerHeight };
    else vb = { x: 0, y: 0, w: Math.max(de.scrollWidth, body.scrollWidth, innerWidth), h: Math.max(de.scrollHeight, body.scrollHeight, innerHeight) };
    if (vb.w > 16000 || vb.h > 16000) { note = 'Page is larger than Illustrator’s 16,383 px canvas limit – cropped.'; vb.w = Math.min(vb.w, 16000); vb.h = Math.min(vb.h, 16000); }
    vb = { x: f2(vb.x), y: f2(vb.y), w: f2(vb.w), h: f2(vb.h) };

    const bodyMarkup = await walk(root, 0, S);
    const bg = mode === 'element' ? null : color(getComputedStyle(de).backgroundColor) || color(getComputedStyle(body).backgroundColor) || { hex: '#ffffff', a: 1 };
    const clipId = 'artboardClip';
    const fonts = [...S.fonts].sort();
    const title = (document.title || location.hostname || 'page').trim();
    const svg =
`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${vb.w}" height="${vb.h}" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}">
<!-- Generated by HTML to Illustrator from ${esc(location.href).replace(/--/g, '-')} -->
<!-- Fonts used (install them for exact text rendering): ${esc(fonts.join(', ')).replace(/--/g, '-')} -->
<title>${esc(title)}</title>
<defs>
<clipPath id="${clipId}"><rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}"/></clipPath>
${S.defs.join('\n')}
</defs>
${bg ? `<g id="Background"><rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" ${fillAttr(bg)}/></g>` : ''}
<g id="Page" clip-path="url(#${clipId})">
${bodyMarkup}
</g>
</svg>
`;
    const base = (title.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 60) || 'page') + (mode === 'element' ? ' element' : '');
    return { svg, filename: base + '.svg', count: S.count, fonts, note };
  }

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function toast(msg, err) {
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = `all:initial;position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:340px;padding:10px 14px;border-radius:8px;font:13px/1.4 system-ui,sans-serif;color:#fff;background:${err ? '#b3261e' : '#2a2a2a'};box-shadow:0 4px 16px rgba(0,0,0,.35)`;
    document.documentElement.appendChild(t);
    setTimeout(() => t.remove(), 4500);
  }

  async function runCapture(mode, opts, target) {
    try {
      const res = await capture(mode, opts, target);
      download(res.filename, res.svg);
      toast(`Saved ${res.filename} – open it in Illustrator.` + (res.note ? '\n' + res.note : ''));
      return { ok: true, filename: res.filename, count: res.count, fonts: res.fonts, note: res.note };
    } catch (e) {
      console.error('[HTML to Illustrator]', e);
      toast('Capture failed: ' + e.message, true);
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  // ---------- element picker ----------
  function pick(opts) {
    const box = document.createElement('div');
    box.style.cssText = 'all:initial;position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #ff9a00;background:rgba(255,154,0,.15);display:none;box-sizing:border-box';
    const tip = document.createElement('div');
    tip.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;background:#2a2a2a;color:#fff;font:11px system-ui,sans-serif;padding:3px 6px;border-radius:4px;display:none';
    document.documentElement.append(box, tip);
    let cur = null;
    const target = e => { const t = document.elementFromPoint(e.clientX, e.clientY); return t && t !== box && t !== tip ? t : null; };
    const move = e => {
      cur = target(e);
      if (!cur) return;
      const r = cur.getBoundingClientRect();
      Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      tip.textContent = `${cur.tagName.toLowerCase()}${cur.id ? '#' + cur.id : ''}  ${Math.round(r.width)}×${Math.round(r.height)}`;
      Object.assign(tip.style, { display: 'block', left: Math.max(0, r.left) + 'px', top: Math.max(0, r.top - 22) + 'px' });
    };
    const stop = () => { removeEventListener('mousemove', move, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true); removeEventListener('mousedown', swallow, true); box.remove(); tip.remove(); };
    const swallow = e => { e.preventDefault(); e.stopPropagation(); };
    const click = e => { swallow(e); const t = target(e) || cur; stop(); if (t) runCapture('element', opts, t); };
    const key = e => { if (e.key === 'Escape') { swallow(e); stop(); } };
    addEventListener('mousemove', move, true); addEventListener('click', click, true); addEventListener('keydown', key, true); addEventListener('mousedown', swallow, true);
  }

  chrome.runtime.onMessage.addListener((msg, _s, send) => {
    if (!msg || msg.type !== 'h2ai-capture') return;
    const opts = Object.assign({ layers: 'simple', images: true, shadows: true }, msg.opts);
    if (msg.mode === 'pick') { pick(opts); send({ ok: true, picking: true }); return; }
    runCapture(msg.mode, opts).then(send);
    return true;
  });

  // exposed for testing
  window.__h2ai = { capture };
})();
