import type { EffectSettings } from './transitions/catalog.js';
export type Ease =
  | { type: 'linear' }
  | { type: 'preset'; name: string; steps?: number }
  | { type: 'cubicBezier'; points: [number, number, number, number] }
  | { type: 'expression'; expression: string };
export type Property =
  'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'opacity' | 'blur' | 'clip' | 'glow' | 'color';
export interface Keyframe {
  time: number;
  value: number;
  interpolation?: 'linear' | 'hold';
  easing?: Ease;
}
export interface Track {
  property: Property;
  keys: Keyframe[];
}
export interface AnimationConfig {
  version: 1;
  id: string;
  name: string;
  category: 'enter' | 'emphasis' | 'exit' | 'path';
  presetId?: string;
  mediaAction?: 'play' | 'pause' | 'stop';
  targetId: string;
  duration: number;
  delay: number;
  trigger: 'click' | 'with' | 'after';
  repeat: number;
  repeatForever?: boolean;
  autoReverse?: boolean;
  textParagraph?: number;
  tracks: Track[];
  enabled: boolean;
  order: number;
  mode: 'relative' | 'absolute';
  end: 'hold' | 'restore';
  color?: string;
  direction?: string;
}
export const editableProperties: Property[] = [
  'x',
  'y',
  'rotation',
  'scaleX',
  'scaleY',
  'opacity',
  'clip',
  'blur',
  'glow',
  'color',
];
export const easingNames = [
  'linear',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'in-quad',
  'out-quad',
  'in-cubic',
  'out-cubic',
  'steps',
];
export const transitionNames = {
  effect: '效果库转场',
  custom: '自定义轨道',
  none: '无',
  fade: '淡入淡出',
  push: '推入',
  cover: '覆盖',
  uncover: '揭开',
  wipe: '擦除',
  split: '分割',
  zoom: '缩放',
  slide: '滑动',
  checker: '棋盘',
  blinds: '百叶窗',
  flip: '翻转',
};
export type Transition = {
  effect?: EffectSettings;
  custom?: { incoming: Track[]; outgoing: Track[] };
  type: keyof typeof transitionNames;
  duration: number;
  direction?: 'left' | 'right' | 'up' | 'down';
  easing?: Ease;
};

/** Self-contained pure kernel, serialized into the offline player. No ambient dependencies. */
export function animationKernel() {
  type Node = { kind: string; value?: string | number; children?: Node[] };
  const funcs: Record<string, (...n: number[]) => number> = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    abs: Math.abs,
    sqrt: Math.sqrt,
    pow: Math.pow,
    min: Math.min,
    max: Math.max,
    floor: Math.floor,
    ceil: Math.ceil,
    exp: Math.exp,
    log: Math.log,
  };
  function parse(source: string) {
    if (typeof source !== 'string' || source.length > 512) throw Error('表达式最多512字符');
    const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z]+|[^\s]/g) ?? [];
    let pos = 0,
      nodes = 0;
    const make = (kind: string, value?: string | number, children?: Node[]): Node => {
      if (++nodes > 128) throw Error('表达式最多128节点');
      return { kind, value, children };
    };
    function expr(min = 0, depth = 0): Node {
      if (depth > 24) throw Error('表达式嵌套最多24层');
      let left: Node;
      const token = tokens[pos++];
      if (token === '+' || token === '-') left = make('unary', token, [expr(3, depth + 1)]);
      else if (token === '(') {
        left = expr(0, depth + 1);
        if (tokens[pos++] !== ')') throw Error('缺少右括号');
      } else if (token && /^(?:\d|\.)/.test(token) && Number.isFinite(Number(token)))
        left = make('number', Number(token));
      else if (['t', 'pi', 'e'].includes(token)) left = make('variable', token);
      else if (Object.hasOwn(funcs, token)) {
        if (tokens[pos++] !== '(') throw Error('函数需要括号');
        const args: Node[] = [];
        do {
          args.push(expr(0, depth + 1));
          if (tokens[pos] !== ',') break;
          pos++;
        } while (true);
        if (tokens[pos++] !== ')') throw Error('函数括号错误');
        const expected = token === 'pow' ? 2 : ['min', 'max'].includes(token) ? args.length : 1;
        if (args.length !== expected || args.length < 1 || args.length > 8)
          throw Error('函数参数数量无效');
        left = make('call', token, args);
      } else if (['x', 'y', 'X', 'Y'].includes(token))
        throw Error('X/Y 是属性轨道，缓动变量请使用 t，例如 t^2；不要输入 y=');
      else throw Error('不支持的符号：' + String(token));
      while (pos < tokens.length) {
        const op = tokens[pos],
          prec = op === '+' || op === '-' ? 1 : op === '*' || op === '/' ? 2 : op === '^' ? 4 : 0;
        if (!prec || prec < min) break;
        pos++;
        left = make('binary', op, [left, expr(op === '^' ? prec : prec + 1, depth + 1)]);
      }
      return left;
    }
    const tree = expr();
    if (pos !== tokens.length) throw Error('只支持单个数学表达式');
    return tree;
  }
  function evaluate(n: Node, t: number): number {
    let result: number;
    if (n.kind === 'number') result = Number(n.value);
    else if (n.kind === 'variable')
      result = n.value === 't' ? t : n.value === 'pi' ? Math.PI : Math.E;
    else {
      const a = (n.children ?? []).map((c) => evaluate(c, t));
      if (n.kind === 'call') result = funcs[String(n.value)](...a);
      else if (n.kind === 'unary') result = n.value === '-' ? -a[0] : a[0];
      else
        result =
          n.value === '+'
            ? a[0] + a[1]
            : n.value === '-'
              ? a[0] - a[1]
              : n.value === '*'
                ? a[0] * a[1]
                : n.value === '/'
                  ? a[0] / a[1]
                  : Math.pow(a[0], a[1]);
    }
    if (!Number.isFinite(result) || Math.abs(result) > 1e6)
      throw Error('数学结果非有限或超过安全范围');
    return result;
  }
  const cache = new Map<string, Node>();
  function expression(source: string, t: number) {
    let tree = cache.get(source);
    if (!tree) {
      tree = parse(source);
      if (cache.size >= 64) cache.delete(cache.keys().next().value!);
      cache.set(source, tree);
    }
    return evaluate(tree, t);
  }
  function checkExpression(source: string) {
    const tree = parse(source);
    const samples = Array.from({ length: 257 }, (_, i) => evaluate(tree, i / 256));
    return {
      samples,
      warning:
        Math.abs(samples[0]) > 0.001 || Math.abs(samples[256] - 1) > 0.001
          ? '端点不满足f(0)=0、f(1)=1，将按原表达式播放'
          : '',
    };
  }
  function ease(e: Ease | undefined, t: number, onError?: (s: string) => void): number {
    if (!e || e.type === 'linear') return t;
    try {
      if (e.type === 'expression') return expression(e.expression, t);
      if (e.type === 'cubicBezier') {
        const [x1, y1, x2, y2] = e.points;
        if (![x1, y1, x2, y2].every(Number.isFinite) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1)
          throw Error('贝塞尔控制点无效');
        const curve = (u: number, a: number, b: number) =>
          3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3;
        let lo = 0,
          hi = 1;
        for (let i = 0; i < 30; i++) {
          const mid = (lo + hi) / 2;
          if (curve(mid, x1, x2) < t) lo = mid;
          else hi = mid;
        }
        return curve((lo + hi) / 2, y1, y2);
      }
      const name = e.name;
      if (name === 'in-quad') return t * t;
      if (name === 'out-quad') return 1 - (1 - t) ** 2;
      if (name === 'in-cubic') return t ** 3;
      if (name === 'out-cubic') return 1 - (1 - t) ** 3;
      if (name === 'steps') return t === 1 ? 1 : Math.floor(t * (e.steps ?? 5)) / (e.steps ?? 5);
      const points: Record<string, [number, number, number, number]> = {
        'ease-in': [0.42, 0, 1, 1],
        'ease-out': [0, 0, 0.58, 1],
        'ease-in-out': [0.42, 0, 0.58, 1],
      };
      return points[name] ? ease({ type: 'cubicBezier', points: points[name] }, t) : t;
    } catch (error) {
      onError?.('缓动异常，使用线性：' + String(error));
      return t;
    }
  }
  function validate(a: AnimationConfig) {
    if (!a || a.version !== 1) throw Error('未知动画版本，保留配置并跳过');
    if (!a.id || !a.targetId || typeof a.name !== 'string' || a.name.length > 100)
      throw Error('动画标识或名称无效');
    if (
      !['enter', 'emphasis', 'exit', 'path'].includes(a.category) ||
      !['click', 'with', 'after'].includes(a.trigger) ||
      !['relative', 'absolute'].includes(a.mode) ||
      !['hold', 'restore'].includes(a.end)
    )
      throw Error('未知动画配置');
    if (
      !Number.isFinite(a.duration) ||
      a.duration < 1 ||
      a.duration > 60000 ||
      !Number.isFinite(a.delay) ||
      a.delay < 0 ||
      a.delay > 60000 ||
      !Number.isInteger(a.repeat) ||
      a.repeat < 1 ||
      a.repeat > 100 ||
      !Number.isFinite(a.order)
    )
      throw Error('动画时间/顺序超出范围');
    if (typeof a.enabled !== 'boolean' || !Array.isArray(a.tracks) || a.tracks.length > 10)
      throw Error('轨道无效');
    if (
      a.mediaAction !== undefined &&
      (!['play', 'pause', 'stop'].includes(a.mediaAction) || a.tracks.length !== 0)
    )
      throw Error('媒体控制动画配置无效');
    if (a.repeatForever !== undefined && typeof a.repeatForever !== 'boolean')
      throw Error('无限重复设置无效');
    if (a.repeatForever && a.mediaAction)
      throw Error('媒体控制动作不能无限重复，请使用媒体循环播放');
    if (a.autoReverse !== undefined && typeof a.autoReverse !== 'boolean')
      throw Error('自动反向设置无效');
    if (
      a.textParagraph !== undefined &&
      (!Number.isInteger(a.textParagraph) || a.textParagraph < 0 || a.textParagraph > 9999)
    )
      throw Error('动画段落索引无效');
    const props = new Set<string>();
    for (const track of a.tracks) {
      if (
        ![
          'x',
          'y',
          'rotation',
          'scaleX',
          'scaleY',
          'opacity',
          'blur',
          'clip',
          'glow',
          'color',
        ].includes(track.property) ||
        props.has(track.property)
      )
        throw Error('重复或未知轨道');
      props.add(track.property);
      if (!Array.isArray(track.keys) || track.keys.length < 1 || track.keys.length > 128)
        throw Error('关键帧数量须1–128');
      let last = -1;
      for (const k of track.keys) {
        if (
          !Number.isFinite(k.time) ||
          k.time < 0 ||
          k.time > 1 ||
          k.time <= last ||
          !Number.isFinite(k.value) ||
          Math.abs(k.value) > 100000
        )
          throw Error('关键帧时间冲突/未排序或数值无效');
        last = k.time;
        if (k.interpolation && !['linear', 'hold'].includes(k.interpolation))
          throw Error('未知插值');
        if (k.easing) {
          const e = k.easing;
          if (!['linear', 'preset', 'cubicBezier', 'expression'].includes(e.type))
            throw Error('未知缓动');
          if (e.type === 'expression') checkExpression(e.expression);
          if (
            e.type === 'cubicBezier' &&
            (e.points.length !== 4 ||
              e.points.some((v) => !Number.isFinite(v) || Math.abs(v) > 10) ||
              e.points[0] < 0 ||
              e.points[0] > 1 ||
              e.points[2] < 0 ||
              e.points[2] > 1)
          )
            throw Error('贝塞尔范围错误');
          if (
            e.type === 'preset' &&
            (![
              'linear',
              'ease-in',
              'ease-out',
              'ease-in-out',
              'in-quad',
              'out-quad',
              'in-cubic',
              'out-cubic',
              'steps',
            ].includes(e.name) ||
              (e.steps !== undefined &&
                (!Number.isInteger(e.steps) || e.steps < 1 || e.steps > 100)))
          )
            throw Error('预设缓动无效');
        }
      }
    }
    if (a.direction && !['left', 'right', 'up', 'down'].includes(a.direction))
      throw Error('动画方向无效');
    if (a.color && !/^(?:#[0-9a-f]{6}|transparent)$/i.test(a.color)) throw Error('动画颜色无效');
    return a;
  }
  function sample(a: AnimationConfig, progress: number, onError?: (s: string) => void) {
    const values: Partial<Record<Property, number>> = {};
    for (const track of a.tracks) {
      const keys = track.keys;
      let value = keys[0].value;
      for (let i = 1; i < keys.length; i++) {
        const left = keys[i - 1],
          right = keys[i];
        if (progress >= right.time) {
          value = right.value;
          continue;
        }
        if (progress >= left.time) {
          const t = (progress - left.time) / (right.time - left.time);
          value =
            left.interpolation === 'hold'
              ? left.value
              : left.value + (right.value - left.value) * ease(left.easing, t, onError);
        }
        break;
      }
      values[track.property] =
        track.property === 'opacity' ? Math.max(0, Math.min(1, value)) : value;
    }
    return values;
  }
  function schedule(list: AnimationConfig[], onError?: (s: string) => void) {
    const items: { a: AnimationConfig; start: number; end: number; step: number }[] = [];
    let step = 0,
      previous: (typeof items)[number] | undefined;
    const safe: AnimationConfig[] = [];
    for (const a of list) {
      try {
        validate(a);
        if (a.enabled) safe.push(a);
      } catch (e) {
        onError?.(String(e));
      }
    }
    for (const a of safe.sort((a, b) => a.order - b.order)) {
      if (a.trigger === 'click') step++;
      if (a.trigger === 'after' && previous?.a.repeatForever) {
        onError?.('无限循环没有结束时间，后续动画请改为单击或同时触发');
        continue;
      }
      const start =
          (a.trigger === 'click' || !previous
            ? 0
            : a.trigger === 'with'
              ? previous.start
              : previous.end) + a.delay,
        end = start + a.duration * (a.autoReverse ? 2 : 1) * (a.repeatForever ? 1 : a.repeat);
      const item = { a, start, end, step };
      const conflict = items.find(
        (b) =>
          b.step === step &&
          b.a.targetId === a.targetId &&
          (b.a.textParagraph === undefined ||
            a.textParagraph === undefined ||
            b.a.textParagraph === a.textParagraph) &&
          b.start < (a.repeatForever ? Infinity : end) &&
          start < (b.a.repeatForever ? Infinity : b.end) &&
          b.a.tracks.some((t) => a.tracks.some((u) => u.property === t.property)),
      );
      if (conflict) {
        onError?.('动画属性时间冲突：' + a.name + '，已跳过，请调整顺序');
        continue;
      }
      items.push(item);
      previous = item;
    }
    return items;
  }
  return { parse, evaluate, expression, checkExpression, ease, validate, sample, schedule };
}
export const animationCore = animationKernel();
