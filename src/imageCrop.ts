import { imageEffectStyle } from './imageEffects.js';
import type { CanvasElement } from './model.js';
import type { Handle } from './geometry.js';
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const fullCrop: Crop = { x: 0, y: 0, width: 1, height: 1 };
/** Restrict source region around its center to the viewport ratio. Never enlarge it. */
export function fitCrop(crop: Crop, sourceRatio: number, viewportRatio: number): Crop {
  const ratio = viewportRatio / sourceRatio;
  const width = Math.min(crop.width, crop.height * ratio);
  const height = width / ratio;
  return {
    x: Math.max(0, Math.min(1 - width, crop.x + (crop.width - width) / 2)),
    y: Math.max(0, Math.min(1 - height, crop.y + (crop.height - height) / 2)),
    width,
    height,
  };
}
export function effectiveCrop(e: CanvasElement): Crop {
  if (e.props.fit === 'stretch') return e.props.crop ?? fullCrop;
  return fitCrop(
    e.props.crop ?? fullCrop,
    (e.props.sourceWidth ?? e.width) / (e.props.sourceHeight ?? e.height),
    e.width / e.height,
  );
}
export function imageStyle(e: CanvasElement) {
  if (e.props.fit !== 'cover' && !(e.props.fit === 'stretch' && e.props.crop))
    return {
      ...imageEffectStyle(e.props.imageEffects),
      width: '100%',
      height: '100%',
      objectFit: e.props.fit === 'contain' ? ('contain' as const) : ('fill' as const),
    };
  const c = effectiveCrop(e);
  return {
    ...imageEffectStyle(e.props.imageEffects),
    position: 'absolute' as const,
    width: `${100 / c.width}%`,
    height: `${100 / c.height}%`,
    left: `${(-100 * c.x) / c.width}%`,
    top: `${(-100 * c.y) / c.height}%`,
    maxWidth: 'none',
  };
}
export function panCrop(c: Crop, dx: number, dy: number, e: CanvasElement): Crop {
  const angle = (-e.rotation * Math.PI) / 180;
  const x = Math.cos(angle) * dx - Math.sin(angle) * dy,
    y = Math.sin(angle) * dx + Math.cos(angle) * dy;
  return {
    ...c,
    x: Math.max(0, Math.min(1 - c.width, c.x - (x * c.width) / e.width)),
    y: Math.max(0, Math.min(1 - c.height, c.y - (y * c.height) / e.height)),
  };
}
export function zoomCrop(c: Crop, factor: number): Crop {
  const f = Math.max(
    0.01 / Math.min(c.width, c.height),
    Math.min(factor, 1 / Math.max(c.width, c.height)),
  );
  const width = c.width * f,
    height = c.height * f;
  return {
    width,
    height,
    x: Math.max(0, Math.min(1 - width, c.x + (c.width - width) / 2)),
    y: Math.max(0, Math.min(1 - height, c.y + (c.height - height) / 2)),
  };
}
/** Move viewport edges over a fixed-size source image, in the object's rotated local space. */
export function resizeCropWindow(
  e: CanvasElement,
  handle: Handle,
  dx: number,
  dy: number,
): CanvasElement {
  const c = effectiveCrop(e),
    imageWidth = e.width / c.width,
    imageHeight = e.height / c.height;
  const angle = (e.rotation * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const localX = cos * dx + sin * dy,
    localY = -sin * dx + cos * dy;
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const minWidth = Math.min(24, e.width),
    minHeight = Math.min(24, e.height);
  const left = handle.includes('w')
    ? clamp(localX, Math.max(e.width - 100000, -c.x * imageWidth), e.width - minWidth)
    : 0;
  const right = handle.includes('e')
    ? clamp(e.width + localX, minWidth, Math.min(100000, (1 - c.x) * imageWidth))
    : e.width;
  const top = handle.includes('n')
    ? clamp(localY, Math.max(e.height - 100000, -c.y * imageHeight), e.height - minHeight)
    : 0;
  const bottom = handle.includes('s')
    ? clamp(e.height + localY, minHeight, Math.min(100000, (1 - c.y) * imageHeight))
    : e.height;
  const width = right - left,
    height = bottom - top;
  const shiftX = (left + right - e.width) / 2,
    shiftY = (top + bottom - e.height) / 2;
  return {
    ...e,
    x: e.x + e.width / 2 + cos * shiftX - sin * shiftY - width / 2,
    y: e.y + e.height / 2 + sin * shiftX + cos * shiftY - height / 2,
    width,
    height,
    props: {
      ...e.props,
      fit: 'cover',
      crop: {
        x: clamp(c.x + left / imageWidth, 0, 1),
        y: clamp(c.y + top / imageHeight, 0, 1),
        width: width / imageWidth,
        height: height / imageHeight,
      },
    },
  };
}
