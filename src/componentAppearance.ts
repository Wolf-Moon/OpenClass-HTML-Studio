import { validateImageFill, type ImageFill } from './imageFill.js';
import type { CanvasElement } from './model.js';
import type { TextStyle } from './textRuns.js';
import { validateComponentTextStyle } from './teaching/widgets.js';
export type PartAppearance = {
  shape?: 'rectangle' | 'ellipse' | 'pill' | 'diamond' | 'hexagon' | 'triangle' | 'custom';
  points?: { x: number; y: number }[];
  rotation?: number;
  zIndex?: number;
  media?: { assetId: string; fit: 'cover' | 'contain' | 'stretch'; opacity: number } | null;
  imageFill?: ImageFill | null;
  align?: 'left' | 'center' | 'right';
  vertical?: 'top' | 'middle' | 'bottom';
  x: number;
  y: number;
  width: number;
  height: number;
  visible?: boolean;
  background?: string;
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  padding?: { top: number; right: number; bottom: number; left: number };
  borderStyle?: 'solid' | 'dashed' | 'double';
  shadow?: 'none' | 'soft' | 'offset';
  opacity?: number;
  text?: TextStyle;
};
export type ComponentAppearance = {
  version: 1;
  size?: { width: number; height: number };
  parts: Record<string, PartAppearance>;
  surface?: PartAppearance;
};
export function validateAppearance(value: unknown): asserts value is ComponentAppearance {
  const a = value as ComponentAppearance;
  if (
    !a ||
    a.version !== 1 ||
    !a.parts ||
    typeof a.parts !== 'object' ||
    Array.isArray(a.parts) ||
    Object.keys(a.parts).length > 200
  )
    throw Error('组件外观版本或部件无效');
  if (
    a.size &&
    (!Number.isFinite(a.size.width) ||
      !Number.isFinite(a.size.height) ||
      a.size.width < 20 ||
      a.size.height < 20 ||
      a.size.width > 16384 ||
      a.size.height > 16384)
  )
    throw Error('组件尺寸范围20–16384');
  for (const [id, p] of Object.entries({
    ...a.parts,
    ...(a.surface ? { $surface: a.surface } : {}),
  })) {
    if (
      !id ||
      ['__proto__', 'constructor', 'prototype'].includes(id) ||
      !p ||
      typeof p !== 'object'
    )
      throw Error('组件部件无效');
    for (const k of ['x', 'y', 'width', 'height'] as const)
      if (
        !Number.isFinite(p[k]) ||
        p[k] < 0 ||
        p[k] > 100 ||
        ((k === 'width' || k === 'height') && p[k] < 1)
      )
        throw Error('部件布局范围为0–100%，尺寸至少1%');
    for (const [k, v] of Object.entries(p)) {
      if (v === undefined) continue;
      if (['x', 'y', 'width', 'height'].includes(k)) continue;
      if (k === 'padding') {
        if (
          !v ||
          typeof v !== 'object' ||
          Array.isArray(v) ||
          Object.keys(v).some((k) => !['top', 'right', 'bottom', 'left'].includes(k)) ||
          ['top', 'right', 'bottom', 'left'].some(
            (side) =>
              !Number.isFinite((v as any)[side]) || (v as any)[side] < 0 || (v as any)[side] > 200,
          )
        )
          throw Error('部件内边距范围为0–200像素');
        continue;
      }
      if (k === 'borderStyle') {
        if (!['solid', 'dashed', 'double'].includes(String(v))) throw Error('部件边框样式无效');
        continue;
      }
      if (k === 'shadow') {
        if (!['none', 'soft', 'offset'].includes(String(v))) throw Error('部件阴影无效');
        continue;
      }

      if (k === 'shape') {
        if (
          !['rectangle', 'ellipse', 'pill', 'diamond', 'hexagon', 'triangle', 'custom'].includes(
            String(v),
          )
        )
          throw Error('部件外形无效');
      } else if (k === 'points') {
        if (
          !Array.isArray(v) ||
          v.length < 3 ||
          v.length > 64 ||
          v.some(
            (q) =>
              !q ||
              !Number.isFinite(q.x) ||
              !Number.isFinite(q.y) ||
              q.x < 0 ||
              q.x > 100 ||
              q.y < 0 ||
              q.y > 100,
          )
        )
          throw Error('外形至少3个顶点，坐标0–100');
      } else if (k === 'rotation' || k === 'zIndex') {
        if (
          typeof v !== 'number' ||
          !Number.isFinite(v) ||
          Math.abs(v) > (k === 'rotation' ? 360 : 1000)
        )
          throw Error('旋转或层级无效');
      } else if (k === 'media') {
        if (
          v !== null &&
          (!v ||
            typeof v !== 'object' ||
            !('assetId' in v) ||
            typeof v.assetId !== 'string' ||
            !v.assetId ||
            Object.keys(v).some((k) => !['assetId', 'fit', 'opacity'].includes(k)) ||
            !['cover', 'contain', 'stretch'].includes(v.fit) ||
            !('opacity' in v) ||
            !Number.isFinite(v.opacity) ||
            v.opacity < 0 ||
            v.opacity > 1)
        )
          throw Error('部件装饰素材无效');
      } else if (k === 'imageFill') {
        if (v !== null) validateImageFill(v);
      } else if (k === 'align') {
        if (!['left', 'center', 'right'].includes(String(v))) throw Error('文字对齐无效');
      } else if (k === 'vertical') {
        if (!['top', 'middle', 'bottom'].includes(String(v))) throw Error('垂直对齐无效');
      } else if (k === 'text') validateComponentTextStyle(v);
      else if (k === 'visible') {
        if (typeof v !== 'boolean') throw Error('部件显示设置无效');
      } else if (['background', 'borderColor'].includes(k)) {
        if (typeof v !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(v))
          throw Error('部件颜色无效');
      } else if (['borderWidth', 'radius', 'opacity'].includes(k)) {
        if (
          typeof v !== 'number' ||
          !Number.isFinite(v) ||
          v < 0 ||
          v > (k === 'opacity' ? 1 : k === 'radius' ? 240 : 30)
        )
          throw Error('部件外观数值无效');
      } else throw Error('未知部件外观字段');
    }
    if (p.shape === 'custom' && !p.points) throw Error('自定义外形需要顶点');
  }
}
export function widgetAppearance(kind?: string): ComponentAppearance {
  return {
    version: 1,
    parts: {
      title: { x: 3, y: 3, width: 94, height: 13 },
      body: { x: 3, y: 18, width: 94, height: 43 },
      button: { x: 3, y: 63, width: 94, height: 28 },
      description: { x: 3, y: 92, width: 94, height: 7 },
      ...(kind === 'tasks' || kind === 'dialogue'
        ? {
            next: { x: 3, y: 65, width: 60, height: 20 },
            restart: { x: 65, y: 65, width: 32, height: 20 },
          }
        : {}),
      ...(kind === 'media' ? { openMedia: { x: 3, y: 65, width: 94, height: 20 } } : {}),
      ...(kind === 'eliza'
        ? {
            body: { x: 3, y: 18, width: 94, height: 35 },
            input: { x: 3, y: 55, width: 94, height: 12 },
            send: { x: 3, y: 70, width: 45, height: 15 },
            voice: { x: 52, y: 70, width: 45, height: 15 },
            stopRecording: { x: 52, y: 86, width: 45, height: 7 },
          }
        : {}),
      ...(kind === 'web' ? { frame: { x: 3, y: 18, width: 94, height: 70 } } : {}),
    },
  };
}
export function applyComponentAppearance(
  elements: CanvasElement[],
  a: ComponentAppearance | undefined,
  size: { width: number; height: number },
) {
  if (!a) return;
  validateAppearance(a);
  for (const e of elements) {
    const p = a.parts[e.id];
    if (!p) continue;
    e.x = (p.x * size.width) / 100;
    e.y = (p.y * size.height) / 100;
    e.width = (p.width * size.width) / 100;
    e.height = (p.height * size.height) / 100;
    if (p.align) e.props.align = p.align;
    if (p.vertical)
      e.props.textLayout = {
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        ...e.props.textLayout,
        vertical: p.vertical,
      };
    if (p.imageFill !== undefined && ['rectangle', 'ellipse'].includes(e.type))
      e.props.imageFill = p.imageFill ?? undefined;
    if (p.visible !== undefined) e.visible = p.visible;
    if (p.opacity !== undefined) e.opacity = p.opacity;
    if (p.rotation !== undefined) e.rotation = p.rotation;
    if (p.zIndex !== undefined) e.zIndex = p.zIndex;
    e.props.appearanceSkin = p;
    e.props.controlStyle = {
      background: p.background,
      borderColor: p.borderColor,
      borderWidth: p.borderWidth,
      radius: p.radius,
      padding: p.padding,
      borderStyle: p.borderStyle,
      shadow: p.shadow,
    };
    if (p.background !== undefined) e.props.fill = p.background;
    if (p.borderColor !== undefined) e.props.stroke = p.borderColor;
    if (p.borderWidth !== undefined) e.props.strokeWidth = Math.min(24, p.borderWidth);
    if (p.radius !== undefined) e.props.cornerRadius = p.radius;
    if (e.type === 'text' && p.text) {
      Object.assign(e.props, p.text);
      if (e.props.paragraphs)
        e.props.paragraphs = e.props.paragraphs.map((q) => ({
          ...q,
          fontSize: p.text!.fontSize ?? q.fontSize,
          runs: q.runs?.map((r) => ({ ...r, style: { ...r.style, ...p.text } })),
        }));
    }
  }
}
