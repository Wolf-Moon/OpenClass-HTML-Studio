import { outlineOf } from './outline.js';
import type { CanvasElement } from './model.js';
export interface Shadow {
  enabled: boolean;
  color: string;
  opacity: number;
  offsetX: number;
  offsetY: number;
  blur: number;
}
export const defaultShadow: Shadow = {
  enabled: false,
  color: '#000000',
  opacity: 0.75,
  offsetX: 4,
  offsetY: 4,
  blur: 12,
};
export const supportsShadow = (type: string) =>
  ['text', 'image', 'rectangle', 'ellipse'].includes(type);
export function shadowOf(element: CanvasElement): Shadow {
  return { ...defaultShadow, ...element.props.shadow };
}
export function visualStyle(element: CanvasElement) {
  const s = shadowOf(element);
  const rgb = [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16));
  const shadow = s.color==='transparent' ? '0 0 0 transparent' : `${s.offsetX}px ${s.offsetY}px ${s.blur}px rgba(${rgb.join(',')},${s.opacity})`;
  return {
    borderRadius:
      ['rectangle', 'ellipse', 'image'].includes(element.type) &&
      outlineOf(element).type === 'rectangle'
        ? Math.min(element.props.cornerRadius ?? 0, element.width / 2, element.height / 2)
        : undefined,
    textShadow: s.enabled && element.type === 'text' ? shadow : undefined,
    filter:
      s.enabled && supportsShadow(element.type) && element.type !== 'text'
        ? `drop-shadow(${shadow})`
        : undefined,
  };
}
