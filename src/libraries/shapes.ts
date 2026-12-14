import { createProject, createElement, type CanvasElement, type Project } from '../model.js';
import { assertProject, assertJson } from '../projectValidation.js';
import { declaredAssetIds } from '../components/resourceReferences.js';
import { defaultLinePattern, defaultRepeatUnit, linePatterns } from '../linePattern.js';
export interface ShapePackage {
  format: 'openclass.shape';
  version: 1;
  id: string;
  name: string;
  elements: CanvasElement[];
  assets: Record<string, string>;
  assetNames?: Record<string, string>;
}
const types = ['text', 'image', 'rectangle', 'ellipse', 'line', 'arrow'];
export function validateShapePackage(value: unknown): asserts value is ShapePackage {
  assertJson(value);
  const p = value as ShapePackage;
  if (
    !p ||
    p.format !== 'openclass.shape' ||
    p.version !== 1 ||
    typeof p.id !== 'string' ||
    !p.id ||
    p.id.length > 128 ||
    typeof p.name !== 'string' ||
    !p.name.trim() ||
    p.name.length > 60 ||
    !Array.isArray(p.elements) ||
    !p.elements.length ||
    p.elements.length > 100
  )
    throw Error('图形包格式无效');
  const project = createProject();
  project.schemaVersion = 16;
  project.assets = p.assets;
  project.slides[0].elements = p.elements;
  for (const e of p.elements) {
    if (
      !types.includes(e.type) ||
      e.animations?.length ||
      e.action ||
      e.groupAction ||
      e.eventBindings ||
      e.eventActions ||
      e.mediaEnd ||
      e.dropActions ||
      e.playbackDrag ||
      e.teachingState ||
      e.connector ||
      e.textInteractions ||
      e.clickBehavior ||
      e.props.component
    )
      throw Error('图形包只包含可编辑的文字、图片、形状和组合，不包含交互');
  }
  assertProject(project);
}
export function selectedShape(
  project: Project,
  elements: CanvasElement[],
  name: string,
): ShapePackage {
  if (!elements.length) throw Error('先选择要保存的图形或组合');
  const x = Math.min(...elements.map((e) => e.x)),
    y = Math.min(...elements.map((e) => e.y));
  const copies = elements.map((e, zIndex) => ({
    ...createElement(e.type, zIndex),
    id: e.id,
    name: e.name,
    x: e.x - x,
    y: e.y - y,
    width: e.width,
    height: e.height,
    rotation: e.rotation,
    opacity: e.opacity,
    groupId: e.groupId,
    props: structuredClone(e.props),
  }));
  const used = declaredAssetIds(copies),
    p: ShapePackage = {
      format: 'openclass.shape',
      version: 1,
      id: crypto.randomUUID(),
      name,
      elements: copies,
      assets: Object.fromEntries(Object.entries(project.assets).filter(([id]) => used.has(id))),
      assetNames: Object.fromEntries(
        Object.entries(project.assetNames ?? {}).filter(([id]) => used.has(id)),
      ),
    };
  validateShapePackage(p);
  return p;
}
export function instantiateShape(project: Project, p: ShapePackage, index: number) {
  validateShapePackage(p);
  const assets = { ...project.assets },
    names = { ...project.assetNames },
    refs = new Map<string, string>();
  for (const [id, src] of Object.entries(p.assets)) {
    const next = Object.keys(assets).find((k) => assets[k] === src) ?? crypto.randomUUID();
    assets[next] = src;
    refs.set(id, next);
    if (p.assetNames?.[id]) names[next] = p.assetNames[id];
  }
  const remap = (v: any): any =>
    Array.isArray(v)
      ? v.map(remap)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v).map(([k, x]) => [
              k,
              k === 'assetId' && typeof x === 'string' ? (refs.get(x) ?? x) : remap(x),
            ]),
          )
        : v;
  const group = p.elements.length > 1 ? crypto.randomUUID() : undefined;
  const elements = p.elements.map((e, i) => ({
    ...structuredClone(e),
    id: crypto.randomUUID(),
    groupId: group,
    x: e.x + 80,
    y: e.y + 80,
    zIndex: index + i,
    locked: false,
    props: remap(e.props),
  }));
  return {
    project: {
      ...project,
      assets,
      assetNames: names,
      schemaVersion: Math.max(16, project.schemaVersion) as Project['schemaVersion'],
    },
    elements,
  };
}
export function builtInShapes(): ShapePackage[] {
  const out: ShapePackage[] = [];
  function add(name: string, type: string, outline?: CanvasElement['props']['outline']) {
    const e = createElement(type, 0);
    Object.assign(e, { x: 0, y: 0, name });
    if (outline) e.props.outline = outline;
    const p: ShapePackage = {
      format: 'openclass.shape',
      version: 1,
      id: 'builtin-' + out.length,
      name,
      elements: [e],
      assets: {},
    };
    out.push(p);
    return e;
  }
  add('矩形', 'rectangle');
  add('椭圆', 'ellipse');
  add('圆角矩形', 'rectangle').props.cornerRadius = 30;
  for (const [name, type] of [
    ['三角形', 'triangle'],
    ['菱形', 'diamond'],
    ['五角星', 'star'],
  ] as const)
    add(name, 'rectangle', { type });
  for (const sides of [5, 6, 8]) add(`${sides}边形`, 'rectangle', { type: 'polygon', sides });
  for (const [name, points] of [
    [
      '平行四边形',
      [
        [0.2, 0],
        [1, 0],
        [0.8, 1],
        [0, 1],
      ],
    ],
    [
      '梯形',
      [
        [0.2, 0],
        [0.8, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    [
      '右箭头',
      [
        [0, 0.25],
        [0.6, 0.25],
        [0.6, 0],
        [1, 0.5],
        [0.6, 1],
        [0.6, 0.75],
        [0, 0.75],
      ],
    ],
    [
      '对话气泡',
      [
        [0, 0],
        [1, 0],
        [1, 0.75],
        [0.4, 0.75],
        [0.2, 1],
        [0.2, 0.75],
        [0, 0.75],
      ],
    ],
    [
      '十字',
      [
        [0.3, 0],
        [0.7, 0],
        [0.7, 0.3],
        [1, 0.3],
        [1, 0.7],
        [0.7, 0.7],
        [0.7, 1],
        [0.3, 1],
        [0.3, 0.7],
        [0, 0.7],
        [0, 0.3],
        [0.3, 0.3],
      ],
    ],
  ] as const)
    add(name, 'rectangle', { type: 'custom', points: points.map(([x, y]) => ({ x, y })) });
  for (const [kind, name] of Object.entries(linePatterns)) {
    const e = add(name, 'line');
    e.height = 50;
    e.props.linePattern = { ...defaultLinePattern, kind: kind as keyof typeof linePatterns };
    if (kind === 'repeat') {
      e.props.linePattern.unit = structuredClone(defaultRepeatUnit);
      out[out.length - 1].name = e.name = '三角形着重线';
    }
  }
  const arrow = add('双向箭头', 'line');
  arrow.height = 50;
  arrow.props.linePattern = { ...defaultLinePattern, start: 'arrow', end: 'arrow' };
  return out;
}
