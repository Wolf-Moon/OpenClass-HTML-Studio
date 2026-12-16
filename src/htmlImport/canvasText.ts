export type CanvasRule = {
  text?: string;
  template?: boolean;
  exact?: string;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  dx?: number;
  dy?: number;
};
export type CanvasLabel = {
  page: string;
  selector: string;
  source: string;
  display: string;
  canvas: string;
  family: string;
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
};
export type CanvasChange = {
  page: string;
  selector: string;
  label: string;
  x: number;
  y: number;
  canvasText: CanvasRule;
};

// This function is serialized into each content document before the lesson runs.
// It must not depend on the editor, module imports or a parent with same-origin access.
export function installCanvasText(options: {
  page: string;
  token: string;
  preview: boolean;
  pick: boolean;
  items: CanvasChange[];
}) {
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  const proto = CanvasRenderingContext2D.prototype;
  if (Object.hasOwn(proto, '__ociCanvasText')) return;
  Object.defineProperty(proto, '__ociCanvasText', { value: true });
  const { page, token, preview } = options;
  let picking = options.pick;
  const rules = new Map<string, CanvasRule>();
  function load(items: CanvasChange[]) {
    rules.clear();
    for (const item of items)
      if (item?.page === page && item.canvasText) rules.set(item.selector, item.canvasText);
  }
  load(options.items);
  const digit = /\d+(?:\.\d+)?/g;
  const canvases = new WeakMap<HTMLCanvasElement, string>();
  const tracked = new Set<string>();
  if (!preview)
    for (const key of rules.keys()) {
      try {
        tracked.add(JSON.parse(key.slice('canvas-text:'.length))[0]);
      } catch {
        /* Unknown edit key. */
      }
    }
  function identity(canvas: HTMLCanvasElement) {
    let key = canvases.get(canvas);
    if (!key) {
      const index = Array.prototype.indexOf.call(document.getElementsByTagName('canvas'), canvas);
      if (!canvas.id && index < 0) return '';
      key = canvas.id ? '#' + canvas.id : '画布 ' + (index + 1);
      canvases.set(canvas, key);
      resized?.observe(canvas);
    }
    return key;
  }
  const clear = proto.clearRect;
  const native = { fillText: proto.fillText, strokeText: proto.strokeText };
  type Method = keyof typeof native;
  type Box = { left: number; top: number; width: number; height: number };
  type Paint = {
    method: Method;
    args: [string, number, number, number?];
    matrix: DOMMatrix;
    style: Record<string, unknown>;
  };
  type Entry = {
    label: CanvasLabel;
    ctx: CanvasRenderingContext2D;
    box: Box;
    commands: Paint[];
    under?: HTMLCanvasElement;
    scale: number;
  };
  type Trace = {
    slots: Map<string, Map<string, number>>;
    entries: Map<string, Entry>;
    width: number;
    height: number;
    lastClear: number;
    animated: boolean;
  };
  const traces = new WeakMap<HTMLCanvasElement, Trace>();
  const state = (c: HTMLCanvasElement) => {
    let t = traces.get(c);
    if (!t || t.width !== c.width || t.height !== c.height) {
      t = {
        slots: new Map(),
        entries: new Map(),
        width: c.width,
        height: c.height,
        lastClear: 0,
        animated: false,
      };
      traces.set(c, t);
    }
    return t;
  };
  const send = (data: object) =>
    parent.postMessage({ kind: 'oci-canvas', token, page, ...data }, '*');
  const resized =
    preview && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => schedule()) : null;
  let reported = '',
    timer = 0;
  function schedule() {
    if (timer || !preview) return;
    timer = window.setTimeout(() => {
      timer = 0;
      const rows: CanvasLabel[] = [];
      for (const c of document.querySelectorAll('canvas')) {
        const trace = traces.get(c);
        if (!trace || !c.getClientRects().length) continue;
        for (const entry of trace.entries.values()) {
          if (rows.length >= 300) break;
          rows.push(entry.label);
        }
      }
      const key = JSON.stringify(rows);
      if (key !== reported) {
        reported = key;
        send({ action: 'list', rows });
      }
    }, 180);
  }
  function fontInfo(font: string) {
    const match = font.match(/([\d.]+)px(?:\/\S+)?\s+(.+)/);
    return {
      size: Number(match?.[1]) || 10,
      family: match?.[2] || 'sans-serif',
      bold: /\b(bold|[6-9]00)\b/.test(font),
      italic: /\b(italic|oblique)\b/.test(font),
    };
  }
  function draw(
    ctx: CanvasRenderingContext2D,
    method: Method,
    args: Paint['args'],
    rule?: CanvasRule,
    record?: (text: string, x: number, y: number) => void,
  ) {
    let [text, x, y] = args;
    if (rule?.exact !== undefined && text !== rule.exact) rule = undefined;
    if (rule) ctx.save();
    try {
      if (rule) {
        if (typeof rule.text === 'string') {
          const numbers = text.match(digit) || [];
          text = rule.template
            ? rule.text.replace(/\{(\d+)\}/g, (m, n) => numbers[Number(n) - 1] ?? m)
            : rule.text;
        }
        if (
          rule.fontFamily ||
          rule.fontSize ||
          typeof rule.bold === 'boolean' ||
          typeof rule.italic === 'boolean'
        ) {
          const f = fontInfo(ctx.font);
          ctx.font =
            ((rule.italic ?? f.italic) ? 'italic ' : '') +
            ((rule.bold ?? f.bold) ? 'bold ' : '') +
            (rule.fontSize || f.size) +
            'px ' +
            (rule.fontFamily || f.family);
        }
        if (rule.color) ctx[method === 'fillText' ? 'fillStyle' : 'strokeStyle'] = rule.color;
        const factor = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
        if (Number.isFinite(rule.dx) || Number.isFinite(rule.dy)) {
          const m = ctx.getTransform();
          m.e += (rule.dx || 0) * factor;
          m.f += (rule.dy || 0) * factor;
          ctx.setTransform(m);
        }
      }
      record?.(text, x, y);
      return native[method].call(ctx, text, x, y, ...(args.slice(3) as [number?]));
    } finally {
      if (rule) ctx.restore();
    }
  }
  const properties = [
    'font',
    'textAlign',
    'textBaseline',
    'direction',
    'fontKerning',
    'letterSpacing',
    'wordSpacing',
    'fontStretch',
    'fontVariantCaps',
    'fillStyle',
    'strokeStyle',
    'lineWidth',
    'lineJoin',
    'globalAlpha',
    'globalCompositeOperation',
    'filter',
    'shadowBlur',
    'shadowColor',
    'shadowOffsetX',
    'shadowOffsetY',
  ];
  function bounds(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    max?: number,
  ): Box {
    const m = ctx.measureText(text),
      matrix = ctx.getTransform();
    const ratio = max && max > 0 && m.width > max ? max / m.width : 1;
    const l = x - m.actualBoundingBoxLeft * ratio - 2,
      r = x + m.actualBoundingBoxRight * ratio + 2;
    const t = y - m.actualBoundingBoxAscent - 2,
      b = y + m.actualBoundingBoxDescent + 2;
    const points = [
      [l, t],
      [l, b],
      [r, t],
      [r, b],
    ].map(([x, y]) => matrix.transformPoint({ x, y }));
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const left = Math.floor(Math.min(...xs)),
      top = Math.floor(Math.min(...ys));
    return {
      left,
      top,
      width: Math.ceil(Math.max(...xs)) - left,
      height: Math.ceil(Math.max(...ys)) - top,
    };
  }
  // Static canvases often paint only once. Save the small area under a label so
  // it can be replaced without restarting the whole activity or reading pixels.
  function backing(ctx: CanvasRenderingContext2D, box: Box) {
    const { left, top, width, height } = box;
    if (!(width > 0 && height > 0 && width * height <= 300000 && width <= 8192 && height <= 8192))
      return;
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    const g = copy.getContext('2d');
    if (!g) return;
    if (!ctx.canvas.width || !ctx.canvas.height) return;
    g.drawImage(ctx.canvas, -left, -top);
    return copy;
  }
  function repaint(e: Entry) {
    const { ctx, box, under } = e;
    if (!under || !e.commands.length) return;
    ctx.save();
    try {
      ctx.resetTransform();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowColor = 'transparent';
      ctx.filter = 'none';
      clear.call(ctx, box.left, box.top, box.width, box.height);
      ctx.drawImage(under, box.left, box.top);
      for (const [i, p] of e.commands.entries()) {
        Object.assign(ctx, p.style);
        ctx.setTransform(p.matrix);
        draw(ctx, p.method, p.args, rules.get(e.label.selector), (text, x, y) => {
          if (i) return;
          e.label.display = text;
          e.box = bounds(ctx, text, x, y, p.args[3]);
          e.under = backing(ctx, e.box);
        });
      }
    } finally {
      ctx.restore();
    }
  }
  for (const method of ['fillText', 'strokeText'] as const) {
    proto[method] = function (this: CanvasRenderingContext2D, ...args: Paint['args']) {
      const c = this.canvas;
      if (
        !c ||
        args.length < 3 ||
        !Number.isFinite(args[1]) ||
        !Number.isFinite(args[2]) ||
        (typeof args[0] !== 'string' && typeof args[0] !== 'number')
      )
        return native[method].apply(this, args);
      const id = identity(c),
        source = String(args[0]);
      if (!id || (!preview && !tracked.has(id)) || !source.trim() || source.length > 2000)
        return native[method].apply(this, args);
      args[0] = source;
      const m = this.getTransform(),
        scale = Math.hypot(m.a, m.b) || 1;
      const anchor = m.transformPoint({ x: args[1], y: args[2] });
      // Within a paint pass, order equal labels by their first anchor. A
      // stroke/fill pair shares a slot. After a full clear, the same slot can
      // move to a new position (animation or a resized viewport).
      const trace = state(c),
        shape = source.replace(digit, '{#}');
      let slots = trace.slots.get(shape);
      if (!slots) {
        if (trace.slots.size >= 1000) return native[method].apply(this, args);
        slots = new Map();
        trace.slots.set(shape, slots);
      }
      const point = Math.round((anchor.x / scale) * 10) + ',' + Math.round((anchor.y / scale) * 10);
      if (!slots.has(point) && slots.size < 1000) slots.set(point, slots.size);
      const selector = 'canvas-text:' + JSON.stringify([id, shape, slots.get(point)]);
      const rule = rules.get(selector);
      if (!preview) return rule ? draw(this, method, args, rule) : native[method].apply(this, args);
      const prev = trace.entries.get(selector);
      if (trace.entries.size >= 300 && !prev) return draw(this, method, args, rule);
      const info = fontInfo(this.font);
      const color = this[method === 'fillText' ? 'fillStyle' : 'strokeStyle'];
      const command: Paint = { method, args, matrix: m, style: {} };
      if (!trace.animated && trace.entries.size < 100) {
        for (const k of properties) if (k in this) command.style[k] = (this as any)[k];
      }
      return draw(this, method, args, rule, (display, x, y) => {
        const box = bounds(this, display, x, y, args[3]);
        const pair =
          prev &&
          prev.commands.length === 1 &&
          prev.commands[0].method !== method &&
          prev.label.source === source;
        const label: CanvasLabel = {
          page,
          selector,
          canvas: id,
          source,
          display,
          ...info,
          color: typeof color === 'string' ? color : '#000000',
        };
        const under =
          trace.animated || trace.entries.size >= 100
            ? undefined
            : pair
              ? prev.under
              : backing(this, box);
        trace.entries.set(selector, {
          ctx: this,
          scale,
          box,
          label,
          under,
          commands: pair ? [prev.commands[0], command] : [command],
        });
        schedule();
      });
    };
  }
  for (const name of ['clearRect', 'fillRect'] as const) {
    const original = proto[name];
    proto[name] = function (
      this: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
    ) {
      const t = traces.get(this.canvas);
      if (t && t.slots.size && w > 0 && h > 0) {
        const m = this.getTransform();
        if (!m.b && !m.c) {
          const l = m.a * x + m.e,
            top = m.d * y + m.f,
            r = l + w * m.a,
            b = top + h * m.d;
          if (l <= 0 && top <= 0 && r >= t.width && b >= t.height) {
            t.entries.clear();
            t.slots.clear();
            const time = performance.now();
            t.animated = !!t.lastClear && time - t.lastClear < 300;
            t.lastClear = time;
            schedule();
          } else if (name === 'clearRect') {
            for (const [key, { box }] of t.entries)
              if (
                l <= box.left + 2 &&
                top <= box.top + 2 &&
                r >= box.left + box.width - 2 &&
                b >= box.top + box.height - 2
              )
                t.entries.delete(key);
            schedule();
          }
        }
      }
      return original.call(this, x, y, w, h);
    };
  }
  if (!preview) return;
  window.addEventListener('message', (e) => {
    if (e.source !== parent || e.data?.token !== token) return;
    if (e.data.kind === 'oci-pick-mode') {
      picking = !!e.data.enabled && !e.data.marquee;
      if (!picking) clearHover();
      schedule();
    }
    if (e.data.kind !== 'oci-delete' || !Array.isArray(e.data.items)) return;
    clearHover();
    const old = new Map(rules);
    load(e.data.items);
    for (const canvas of document.querySelectorAll('canvas')) {
      const trace = traces.get(canvas);
      if (!trace || trace.animated) continue;
      for (const item of trace.entries.values()) {
        const key = item.label.selector;
        if (JSON.stringify(old.get(key)) !== JSON.stringify(rules.get(key))) repaint(item);
      }
    }
    schedule();
  });
  function area(c: HTMLCanvasElement) {
    const r = c.getBoundingClientRect(),
      s = getComputedStyle(c),
      sx = r.width / (c.offsetWidth || 1),
      sy = r.height / (c.offsetHeight || 1);
    const l = parseFloat(s.paddingLeft),
      t = parseFloat(s.paddingTop);
    return {
      x: r.left + (c.clientLeft + l) * sx,
      y: r.top + (c.clientTop + t) * sy,
      sx: ((c.clientWidth - l - parseFloat(s.paddingRight)) * sx) / c.width,
      sy: ((c.clientHeight - t - parseFloat(s.paddingBottom)) * sy) / c.height,
    };
  }
  function hit(e: MouseEvent) {
    if (!picking || e.shiftKey || !(e.target instanceof HTMLCanvasElement)) return;
    const trace = traces.get(e.target);
    if (!trace) return;
    const a = area(e.target),
      x = (e.clientX - a.x) / a.sx,
      y = (e.clientY - a.y) / a.sy;
    return [...trace.entries.values()]
      .reverse()
      .find(
        ({ box: b }) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height,
      );
  }
  let hover: HTMLDivElement | undefined;
  function outlineFor(entry: Entry, dragging: boolean) {
    const outline = document.createElement('div');
    outline.dataset.ociEditor = 'canvas';
    const a = area(entry.ctx.canvas),
      b = entry.box;
    outline.style.cssText =
      'position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;border-radius:3px;';
    Object.assign(outline.style, {
      border: dragging ? '2px dashed #2563eb' : '1px solid #2563eb',
      background: dragging ? '#2563eb1a' : '#2563eb0b',
      left: a.x + a.sx * b.left + 'px',
      top: a.y + a.sy * b.top + 'px',
      width: b.width * a.sx + 'px',
      height: b.height * a.sy + 'px',
    });
    return outline;
  }
  const clearHover = () => {
    hover?.remove();
    hover = undefined;
  };
  window.addEventListener('pointerout', clearHover, true);
  window.addEventListener('scroll', clearHover, true);
  let drag: { id: number; entry: Entry; x: number; y: number; outline: HTMLDivElement } | undefined;
  const consume = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      const entry = hit(e);
      if (!entry) return;
      consume(e);
      clearHover();
      const outline = outlineFor(entry, true);
      drag?.outline.remove();
      document.documentElement.append(outline);
      drag = { id: e.pointerId, entry, x: e.clientX, y: e.clientY, outline };
      entry.ctx.canvas.setPointerCapture?.(e.pointerId);
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!drag) {
        if (e.pointerType !== 'mouse' || !(e.target instanceof HTMLCanvasElement)) return;
        const entry = hit(e);
        if (!entry) {
          clearHover();
          return;
        }
        const next = outlineFor(entry, false);
        if (hover) hover.style.cssText = next.style.cssText;
        else document.documentElement.append((hover = next));
        return;
      }
      if (drag.id !== e.pointerId) return;
      consume(e);
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      if (Math.hypot(x, y) > 3) {
        drag.outline.style.display = 'block';
        drag.outline.style.translate = x + 'px ' + y + 'px';
      }
    },
    true,
  );
  window.addEventListener(
    'pointercancel',
    () => {
      drag?.outline.remove();
      drag = undefined;
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      consume(e);
      const { entry, x, y, outline } = drag;
      drag = undefined;
      outline.remove();
      const a = area(entry.ctx.canvas);
      if (Math.hypot(e.clientX - x, e.clientY - y) > 3)
        send({
          action: 'move',
          row: entry.label,
          dx: (e.clientX - x) / a.sx / entry.scale,
          dy: (e.clientY - y) / a.sy / entry.scale,
        });
    },
    true,
  );
  window.addEventListener(
    'click',
    (e) => {
      if (hit(e)) consume(e);
    },
    true,
  );
  window.addEventListener(
    'dblclick',
    (e) => {
      const entry = hit(e);
      if (!entry) return;
      consume(e);
      send({ action: 'open', row: entry.label });
    },
    true,
  );
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
}
