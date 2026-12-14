export type DataValue = null | boolean | number | string | unknown[] | { [key: string]: unknown };
export type DataExpression =
  | { literal: DataValue }
  | { variable: string }
  | { parameter: string }
  | { hostVariable: string | DataExpression; fallback: DataValue }
  | { op: string; args: DataExpression[] };
export type DataVariable = {
  name: string;
  type: 'number' | 'string' | 'boolean' | 'list' | 'dictionary';
  initial: DataValue;
  parameter?: string;
};
export type DataAction = {
  type: 'updateData';
  variable: string;
  operation:
    'set' | 'increment' | 'push' | 'pop' | 'insert' | 'remove' | 'clear' | 'setKey' | 'deleteKey';
  value?: DataExpression;
  index?: DataExpression;
  key?: DataExpression;
};
export type DataBinding = { elementId: string; path: string; value: DataExpression };
/** JSON-only interpreter; serialized into offline HTML. No external runtime dependencies. */
export function componentDataKernel() {
  const bad = (message: string): never => {
    throw Error('组件数据：' + message);
  };
  const safe = (key: unknown): key is string =>
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= 128 &&
    !['__proto__', 'prototype', 'constructor'].includes(key);
  const copy = (v: any) => JSON.parse(JSON.stringify(v));
  const hostName = (value: unknown): string => {
    if (typeof value !== 'string') bad('宿主变量名称必须是文字');
    const match = /^(global|page)\.(.+)$/.exec(value as string);
    if (!match || !safe(match[2])) bad('宿主变量须为global.名称或page.名称');
    return value as string;
  };
  function json(v: any, depth = 0): void {
    if (depth === 0 && new TextEncoder().encode(JSON.stringify(v) ?? '').byteLength > 262144)
      bad('数据超过256KiB');
    if (depth > 12) bad('嵌套最多12层');
    if (v === null || typeof v === 'boolean') return;
    if (typeof v === 'number') {
      // Millisecond timestamps in host/network events exceed 1e12.
      if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER)
        bad('数字须为有限值且不超过安全数值范围');
      return;
    }
    if (typeof v === 'string') {
      if (v.length > 10000) bad('文字过长');
      return;
    }
    if (!v || typeof v !== 'object') bad('需要JSON数据');
    if (Array.isArray(v)) {
      if (v.length > 1000) bad('列表最多1000项');
      v.forEach((x) => json(x, depth + 1));
    } else {
      if (Object.keys(v).length > 1000) bad('字典最多1000项');
      for (const [k, x] of Object.entries(v)) {
        if (!safe(k)) bad('字典键名无效');
        json(x, depth + 1);
      }
    }
  }
  function typed(type: string, v: any) {
    json(v);
    const ok =
      type === 'list'
        ? Array.isArray(v)
        : type === 'dictionary'
          ? v !== null && typeof v === 'object' && !Array.isArray(v)
          : typeof v === type;
    if (!ok) bad('变量类型不匹配：' + type);
  }
  const arity: Record<string, [number, number]> = {
    type: [1, 1],
    add: [2, 2],
    sub: [2, 2],
    mul: [2, 2],
    div: [2, 2],
    mod: [2, 2],
    min: [2, 2],
    max: [2, 2],
    eq: [2, 2],
    ne: [2, 2],
    lt: [2, 2],
    lte: [2, 2],
    gt: [2, 2],
    gte: [2, 2],
    and: [2, 2],
    or: [2, 2],
    not: [1, 1],
    length: [1, 1],
    get: [2, 2],
    has: [2, 2],
    concat: [2, 16],
    join: [2, 2],
    if: [3, 3],
    randomInt: [2, 2],
  };
  const paths = [
    'props.text',
    'visible',
    'opacity',
    'props.fill',
    'props.color',
    'props.fontSize',
    'x',
    'y',
    'width',
    'height',
  ];
  function bindingValue(path: string, value: any) {
    if (path === 'props.text')
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (path === 'visible') {
      if (typeof value !== 'boolean') bad('visible绑定需要布尔值');
      return value;
    }
    if (path === 'props.fill' || path === 'props.color') {
      if (typeof value !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(value))
        bad('颜色绑定需要六位十六进制');
      return value;
    }
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      Math.abs(value) > 100000 ||
      (path === 'opacity' && (value < 0 || value > 1)) ||
      (['width', 'height'].includes(path) && value < 0) || (path === 'props.fontSize' && value <= 0)
    )
      bad('数值绑定范围无效');
    return value;
  }
  function validate(d: any) {
    const vars = d.variables ?? [],
      bindings = d.dataBindings ?? [];
    if (
      !Array.isArray(vars) ||
      vars.length > 64 ||
      !Array.isArray(bindings) ||
      bindings.length > 256
    )
      bad('变量或绑定数量无效');
    if (
      (vars.length ||
        bindings.length ||
        d.interactions?.some(
          (r: any) => r.condition || r.actions?.some((a: any) => a.type === 'updateData'),
        )) &&
      !d.requiredCapabilities?.includes('data.v1')
    )
      bad('需要声明data.v1');
    const names = new Set<string>();
    for (const v of vars) {
      if (
        !v ||
        !safe(v.name) ||
        names.has(v.name) ||
        !['number', 'string', 'boolean', 'list', 'dictionary'].includes(v.type)
      )
        bad('变量声明无效');
      names.add(v.name);
      typed(v.type, v.initial);
      if (v.parameter !== undefined) {
        const p = d.parameters.find((p: any) => p.key === v.parameter);
        if (!p) bad('初始化参数不存在');
        typed(v.type, p.default);
      }
    }
    function expression(e: any, depth = 0, budget = { n: 0 }): void {
      if (++budget.n > 256 || depth > 16 || !e || typeof e !== 'object' || Array.isArray(e))
        bad('表达式结构无效或过深');
      const keys = Object.keys(e);
      if (keys.length === 2 && 'hostVariable' in e && 'fallback' in e) {
        if (typeof e.hostVariable === 'string') hostName(e.hostVariable);
        else expression(e.hostVariable, depth + 1, budget);
        json(e.fallback);
        return;
      }
      if (keys.length === 1 && 'literal' in e) {
        json(e.literal);
        return;
      }
      if (keys.length === 1 && 'variable' in e) {
        if (!names.has(e.variable)) bad('变量不存在：' + e.variable);
        return;
      }
      if (keys.length === 1 && 'parameter' in e) {
        if (!d.parameters.some((p: any) => p.key === e.parameter)) bad('参数不存在');
        return;
      }
      if (keys.length !== 2 || !arity[e.op] || !Array.isArray(e.args)) bad('表达式运算不受支持');
      const [min, max] = arity[e.op];
      if (e.args.length < min || e.args.length > max) bad('运算参数数量错误');
      e.args.forEach((x: any) => expression(x, depth + 1, budget));
    }
    for (const b of bindings) {
      if (!d.elements.some((e: any) => e.id === b.elementId) || !paths.includes(b.path))
        bad('数据绑定目标或属性无效');
      if (
        b.path === 'props.text' &&
        d.elements.find((e: any) => e.id === b.elementId).type !== 'text'
      )
        bad('文字绑定需要text部件');
      expression(b.value);
    }
    const targets = new Set<string>();
    for (const b of bindings) {
      const key = b.elementId + ':' + b.path;
      if (targets.has(key)) bad('数据绑定目标重复');
      targets.add(key);
    }
    for (const r of d.interactions ?? []) {
      if (r.condition !== undefined) expression(r.condition);
      for (const a of r.actions ?? []) {
        if (a.type === 'networkRequest' || a.type === 'hostVariableUpdate') {
          expression(a.payload);
          continue;
        }
        if (a.type !== 'updateData') continue;
        const v = vars.find((v: any) => v.name === a.variable);
        if (!v) bad('写入变量不存在');
        if (
          ![
            'set',
            'increment',
            'push',
            'pop',
            'insert',
            'remove',
            'clear',
            'setKey',
            'deleteKey',
          ].includes(a.operation)
        )
          bad('未知数据操作');
        if (a.operation === 'increment' && v.type !== 'number') bad('增量需要数值变量');
        if (['push', 'pop', 'insert', 'remove'].includes(a.operation) && v.type !== 'list')
          bad('操作需要列表');
        if (['setKey', 'deleteKey'].includes(a.operation) && v.type !== 'dictionary')
          bad('操作需要字典');
        if (a.operation === 'clear' && !['list', 'dictionary', 'string'].includes(v.type))
          bad('此类型不能清空');
        for (const k of ['value', 'index', 'key']) if (a[k] !== undefined) expression(a[k]);
        if (
          ['set', 'increment', 'push', 'insert', 'setKey'].includes(a.operation) &&
          a.value === undefined
        )
          bad('缺少value');
        if (['insert', 'remove'].includes(a.operation) && a.index === undefined) bad('缺少index');
        if (['setKey', 'deleteKey'].includes(a.operation) && a.key === undefined) bad('缺少key');
      }
    }
    const initial = create(d, Object.fromEntries(d.parameters.map((p: any) => [p.key, p.default])));
    for (const b of bindings) bindingValue(b.path, initial.evaluate(b.value));
  }
  function create(
    d: any,
    parameters: Record<string, unknown>,
    readHost?: (name: string) => unknown,
  ) {
    const vars: Record<string, any> = Object.create(null);
    for (const v of d.variables ?? []) {
      const value = v.parameter ? parameters[v.parameter] : v.initial;
      typed(v.type, value);
      vars[v.name] = copy(value);
    }
    const num = (v: any) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) bad('运算需要数字');
      return v;
    };
    const bool = (v: any) => {
      if (typeof v !== 'boolean') bad('条件需要布尔值');
      return v;
    };
    function evaluate(e: any, depth = 0): any {
      if (depth > 16) bad('表达式过深');
      if ('literal' in e) return copy(e.literal);
      if ('hostVariable' in e) {
        const name = hostName(
          typeof e.hostVariable === 'string' ? e.hostVariable : evaluate(e.hostVariable, depth + 1),
        );
        const value = readHost?.(name);
        const result = value === undefined ? e.fallback : value;
        json(result);
        return copy(result);
      }
      if ('variable' in e) {
        if (!Object.hasOwn(vars, e.variable)) bad('未知变量');
        return copy(vars[e.variable]);
      }
      if ('parameter' in e) {
        if (!Object.hasOwn(parameters, e.parameter)) bad('未知参数');
        return copy(parameters[e.parameter]);
      }
      const get = (i: number) => evaluate(e.args[i], depth + 1);
      if (e.op === 'if') return get(bool(get(0)) ? 1 : 2);
      if (e.op === 'and') return bool(get(0)) && bool(get(1));
      if (e.op === 'or') return bool(get(0)) || bool(get(1));
      const a = get(0),
        b = e.args.length > 1 ? get(1) : undefined;
      switch (e.op) {
        case 'type':
          return a === null
            ? 'null'
            : Array.isArray(a)
              ? 'list'
              : typeof a === 'object'
                ? 'dictionary'
                : typeof a;
        case 'add':
          return num(a) + num(b);
        case 'sub':
          return num(a) - num(b);
        case 'mul':
          return num(a) * num(b);
        case 'div':
          if (num(b) === 0) bad('除数不能为0');
          return num(a) / b;
        case 'mod':
          if (num(b) === 0) bad('除数不能为0');
          return num(a) % b;
        case 'min':
          return Math.min(num(a), num(b));
        case 'max':
          return Math.max(num(a), num(b));
        case 'eq':
          return JSON.stringify(a) === JSON.stringify(b);
        case 'ne':
          return JSON.stringify(a) !== JSON.stringify(b);
        case 'lt':
          return num(a) < num(b);
        case 'lte':
          return num(a) <= num(b);
        case 'gt':
          return num(a) > num(b);
        case 'gte':
          return num(a) >= num(b);
        case 'not':
          return !bool(a);
        case 'length':
          if (typeof a === 'string' || Array.isArray(a)) return a.length;
          if (a && typeof a === 'object') return Object.keys(a).length;
          return bad('length需要文字、列表或字典');
        case 'get':
        case 'has': {
          if (!a || typeof a !== 'object') bad('读取需要列表或字典');
          const key = Array.isArray(a)
            ? Number.isInteger(b) && b >= 0
              ? String(b)
              : bad('索引须为非负整数')
            : safe(b)
              ? b
              : bad('键名无效');
          return e.op === 'has'
            ? Object.hasOwn(a, key)
            : Object.hasOwn(a, key)
              ? copy(a[key])
              : null;
        }
        case 'concat':
          return e.args
            .map((_: any, i: number) => {
              const v = get(i);
              return typeof v === 'object' ? JSON.stringify(v) : String(v);
            })
            .join('');
        case 'join':
          if (!Array.isArray(a) || typeof b !== 'string') bad('join需要列表和分隔文字');
          return a.map((v: any) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(b);
        case 'randomInt':
          if (
            !Number.isInteger(a) ||
            !Number.isInteger(b) ||
            a > b ||
            Math.abs(a) > 1e9 ||
            Math.abs(b) > 1e9
          )
            bad('随机范围无效');
          return a + Math.floor(Math.random() * (b - a + 1));
        default:
          return bad('未知运算');
      }
    }
    function update(a: DataAction) {
      const def = d.variables.find((v: any) => v.name === a.variable);
      if (!def) bad('未知变量');
      let next = copy(vars[a.variable]);
      const value = a.value === undefined ? undefined : evaluate(a.value);
      switch (a.operation) {
        case 'set':
          next = value;
          break;
        case 'increment':
          next = num(next) + num(value);
          break;
        case 'push':
          next.push(value);
          break;
        case 'pop':
          next.pop();
          break;
        case 'clear':
          next = def.type === 'list' ? [] : def.type === 'dictionary' ? {} : '';
          break;
        case 'insert':
        case 'remove': {
          const i = evaluate(a.index!);
          if (
            !Number.isInteger(i) ||
            i < 0 ||
            i > (a.operation === 'insert' ? next.length : next.length - 1)
          )
            bad('列表索引越界');
          if (a.operation === 'insert') next.splice(i, 0, value);
          else next.splice(i, 1);
          break;
        }
        case 'setKey':
        case 'deleteKey': {
          const k = evaluate(a.key!);
          if (!safe(k)) bad('字典键名无效');
          if (a.operation === 'setKey') next[k] = value;
          else delete next[k];
          break;
        }
      }
      typed(def.type, next);
      vars[a.variable] = next;
    }
    return { evaluate, update, snapshot: () => copy(vars) };
  }
  return { validate, create, json, typed, bindingValue };
}
