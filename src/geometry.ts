import type { CanvasElement } from './model';
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const rotate = (x: number, y: number, angle: number) => {
  const r = (angle * Math.PI) / 180;
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) };
};
export function elementBounds(e: CanvasElement): Bounds {
  const r = (e.rotation * Math.PI) / 180,
    c = Math.abs(Math.cos(r)),
    s = Math.abs(Math.sin(r));
  const width = e.width * c + e.height * s,
    height = e.width * s + e.height * c;
  return { x: e.x + (e.width - width) / 2, y: e.y + (e.height - height) / 2, width, height };
}
export function unionBounds(items: Bounds[]): Bounds {
  if (!items.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...items.map((e) => e.x)),
    y = Math.min(...items.map((e) => e.y));
  return {
    x,
    y,
    width: Math.max(...items.map((e) => e.x + e.width)) - x,
    height: Math.max(...items.map((e) => e.y + e.height)) - y,
  };
}
export function selectionBounds(items: CanvasElement[]) {
  return unionBounds(items.map(elementBounds));
}

// Solve in local axes, then move the center to keep the opposite anchor fixed.
export function resizeElement(
  e: CanvasElement,
  dx: number,
  dy: number,
  constrain: boolean,
  handle: Handle = 'se',
) {
  const delta = rotate(dx, dy, -e.rotation);
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  let width = sx ? Math.max(24, e.width + delta.x * sx) : e.width;
  let height = sy ? Math.max(24, e.height + delta.y * sy) : e.height;
  if (constrain) {
    const ratio = e.type === 'rectangle' || e.type === 'ellipse' ? 1 : e.width / e.height;
    if (!sx) width = height * ratio;
    else if (!sy) height = width / ratio;
    else if (Math.abs(delta.x / e.width) >= Math.abs(delta.y / e.height)) height = width / ratio;
    else width = height * ratio;
    const minimum = Math.max(1, 24 / width, 24 / height);
    width *= minimum;
    height *= minimum;
  }
  const dw = width - e.width,
    dh = height - e.height,
    center = rotate((sx * dw) / 2, (sy * dh) / 2, e.rotation);
  return { width, height, x: e.x + center.x - dw / 2, y: e.y + center.y - dh / 2 };
}
export function resizeSelection(
  items: CanvasElement[],
  box: Bounds,
  dx: number,
  dy: number,
  handle: Handle,
) {
  // Uniform scaling preserves rotated children without introducing shear.
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  const fx = sx ? 1 + (sx * dx) / box.width : 1,
    fy = sy ? 1 + (sy * dy) / box.height : 1;
  let factor = !sx ? fy : !sy ? fx : Math.abs(fx - 1) >= Math.abs(fy - 1) ? fx : fy;
  factor = Math.max(factor, ...items.map((e) => Math.max(24 / e.width, 24 / e.height)));
  const anchorX = sx === 1 ? box.x : sx === -1 ? box.x + box.width : box.x + box.width / 2;
  const anchorY = sy === 1 ? box.y : sy === -1 ? box.y + box.height : box.y + box.height / 2;
  return items.map((e) => ({
    id: e.id,
    width: e.width * factor,
    height: e.height * factor,
    x: anchorX + (e.x + e.width / 2 - anchorX) * factor - (e.width * factor) / 2,
    y: anchorY + (e.y + e.height / 2 - anchorY) * factor - (e.height * factor) / 2,
  }));
}
export function rotateSelection(items: CanvasElement[], box: Bounds, delta: number) {
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  return items.map((e) => {
    const p = rotate(e.x + e.width / 2 - cx, e.y + e.height / 2 - cy, delta);
    return {
      id: e.id,
      x: cx + p.x - e.width / 2,
      y: cy + p.y - e.height / 2,
      rotation: (((e.rotation + delta) % 360) + 360) % 360,
    };
  });
}
export function intersects(a: Bounds, b: Bounds) {
  return (
    a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y
  );
}
