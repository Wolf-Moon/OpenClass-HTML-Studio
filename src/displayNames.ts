import type { Project, CanvasElement } from './model.js';
import type { AnimationConfig } from './animationCore.js';
import { animationPresets } from './animationPresets.js';

export function resourceLabel(project: Project, id: string) {
  const stored = project.assetNames?.[id]?.trim();
  const name =
    stored === id || /^assets?[-_][a-z0-9-]{8,}$/i.test(stored ?? '') ? undefined : stored;
  const ids = Object.keys(project.assets);
  const index = Math.max(0, ids.indexOf(id)) + 1;
  if (name)
    return ids.filter((key) => project.assetNames?.[key] === name).length > 1
      ? `${name}（素材 ${index}）`
      : name;
  const mime = project.assets[id]?.match(/^data:([^;,]+)/)?.[1] ?? '';
  const kind = mime.startsWith('image/')
    ? '图片'
    : mime.startsWith('audio/')
      ? '音频'
      : mime.startsWith('video/')
        ? '视频'
        : mime.startsWith('font/')
          ? '字体'
          : '素材';
  return `${kind} ${index}${mime ? '（' + mime.split('/')[1].toUpperCase() + '）' : ''}`;
}
export function objectLabel(
  element: CanvasElement,
  context: number | readonly CanvasElement[] = 0,
) {
  const names: Record<string, string> = {
    text: '文字',
    image: '图片',
    rectangle: '矩形',
    ellipse: '椭圆',
    line: '直线',
    arrow: '箭头',
    component: '组件',
    audio: '音频',
    video: '视频',
  };
  const elements = typeof context === 'number' ? undefined : context;
  const index =
    typeof context === 'number'
      ? context
      : Math.max(
          0,
          context.findIndex((e) => e.id === element.id),
        );
  const base = (e: CanvasElement) => {
    const name = e.name?.trim();
    return (
      (name && name !== e.type && name !== e.id ? name : undefined) ||
      (typeof e.props.text === 'string' && e.props.text.trim().slice(0, 30)) ||
      names[e.type] ||
      '对象'
    );
  };
  const label = base(element);
  const duplicates = elements?.filter((e) => base(e) === label);
  if (duplicates && duplicates.length > 1)
    return `${label}（${duplicates.findIndex((e) => e.id === element.id) + 1}）`;
  return (element.name?.trim() && element.name !== element.type && element.name !== element.id) ||
    element.props.text
    ? label
    : `${label} ${index + 1}`;
}

export function animationLabel(
  animation: AnimationConfig,
  context: number | readonly AnimationConfig[] = 0,
) {
  const index =
    typeof context === 'number'
      ? context
      : Math.max(
          0,
          context.findIndex((a) => a.id === animation.id),
        );
  const base = (a: AnimationConfig) =>
    a.name?.trim() || animationPresets.find((p) => p[0] === a.presetId)?.[1] || '自定义动画';
  const label = base(animation);
  if (typeof context !== 'number') {
    const same = context.filter((a) => base(a) === label);
    if (same.length > 1) return `${label}（${same.findIndex((a) => a.id === animation.id) + 1}）`;
  }
  return label === '自定义动画' ? `${label} ${index + 1}` : label;
}

/** Context labels never change persistent identifiers or user-entered names. */
export function namedItemLabel<T extends { id: string; name?: string }>(
  item: T,
  items: readonly T[],
  fallback: string,
) {
  const base = (v: T) => (v.name?.trim() && v.name !== v.id ? v.name.trim() : fallback);
  const same = items.filter((v) => base(v) === base(item));
  return base(item) + (same.length > 1 ? `（${same.findIndex((v) => v.id === item.id) + 1}）` : '');
}
