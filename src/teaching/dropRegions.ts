import type { CanvasElement, DropRegion, Project } from '../model.js';
import { objectLabel } from '../displayNames.js';

export function regionsOf(e: CanvasElement): DropRegion[] {
  const d = e.playbackDrag;
  if (!d) return [];
  return d.version === 2 ? (d.regions ?? []) : [{ ...d, targetId: d.targetId ?? '' }];
}
/** Shared geometry for static validation and live transformed target hit testing. */
export function dropGeometry() {
  type Point = { x: number; y: number };
  const rectangle = (
    x: number,
    y: number,
    width: number,
    height: number,
    rotation = 0,
  ): Point[] => {
    const a = (rotation * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([dx, dy]) => ({
      x: x + width / 2 + ((dx * width) / 2) * c - ((dy * height) / 2) * s,
      y: y + height / 2 + ((dx * width) / 2) * s + ((dy * height) / 2) * c,
    }));
  };
  const contains = (p: Point[], point: Point) => {
    let positive = false,
      negative = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length],
        cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
      positive ||= cross > 0.001;
      negative ||= cross < -0.001;
    }
    return !(positive && negative);
  };
  const overlap = (a: Point[], b: Point[]) => {
    for (const p of [a, b])
      for (let i = 0; i < p.length; i++) {
        const u = p[i],
          v = p[(i + 1) % p.length],
          length = Math.hypot(v.x - u.x, v.y - u.y);
        if (!length) return false;
        const nx = -(v.y - u.y) / length,
          ny = (v.x - u.x) / length;
        const aa = a.map((p) => p.x * nx + p.y * ny),
          bb = b.map((p) => p.x * nx + p.y * ny);
        if (
          Math.min(Math.max(...aa), Math.max(...bb)) - Math.max(Math.min(...aa), Math.min(...bb)) <=
          0.001
        )
          return false;
      }
    return true;
  };
  return { rectangle, contains, overlap };
}
export interface DropIssue {
  slideId: string;
  slideIndex: number;
  objectIds: string[];
  message: string;
}
export function dropIssues(project: Project): DropIssue[] {
  const issues: DropIssue[] = [],
    geo = dropGeometry();
  project.slides.forEach((slide, slideIndex) => {
    for (const e of slide.elements) {
      if (!e.playbackDrag) continue;
      const regions = regionsOf(e),
        name = objectLabel(e, slide.elements);
      const add = (message: string, ids: string[] = []) =>
        issues.push({
          slideId: slide.id,
          slideIndex,
          objectIds: [e.id, ...ids],
          message: `第 ${slideIndex + 1} 页「${slide.name}」的「${name}」：${message}`,
        });
      if (!regions.length) add('请配置至少一个投放区域');
      if (e.playbackDrag.successRule === 'endpoint' && regions.length > 1)
        add('轨迹末端判定仅支持一个区域，请改为进入投放区域');
      const targets = regions.map((r) =>
        slide.elements.find((t) => t.id === r.targetId && t.id !== e.id && t.visible),
      );
      targets.forEach((t, i) => {
        if (!t) add(`投放区域 ${i + 1} 不存在、已隐藏或与拖动对象相同`);
      });
      for (let i = 0; i < targets.length; i++)
        for (let j = i + 1; j < targets.length; j++) {
          const a = targets[i],
            b = targets[j];
          if (!a || !b) continue;
          if (
            geo.overlap(
              geo.rectangle(a.x, a.y, a.width, a.height, a.rotation),
              geo.rectangle(b.x, b.y, b.width, b.height, b.rotation),
            )
          )
            add(
              `投放区域「${objectLabel(a, slide.elements)}」与「${objectLabel(b, slide.elements)}」重叠`,
              [a.id, b.id],
            );
        }
      for (const b of [e.dropActions, e.eventActions, ...(e.eventBindings ?? [])])
        if (
          b?.sourceId &&
          (b === e.dropActions || b.trigger === 'drop') &&
          !regions.some((r) => r.targetId === b.sourceId)
        )
          add('事件指定的投放区域已移除');
    }
  });
  return issues;
}
