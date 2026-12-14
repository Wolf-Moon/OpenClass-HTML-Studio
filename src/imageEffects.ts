export interface ImageEffects {
  version: 1;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  hue: number;
  saturation: number;
  brightness: number;
  contrast: number;
  blur: number;
  feather: number;
}
export const defaultImageEffects: ImageEffects = { version: 1, rotation: 0, flipX: false, flipY: false, hue: 0, saturation: 100, brightness: 100, contrast: 100, blur: 0, feather: 0 };
export function validateImageEffects(value: unknown) {
  const e = value as ImageEffects;
  if (!e || e.version !== 1 || typeof e.flipX !== 'boolean' || typeof e.flipY !== 'boolean') throw Error('图片效果配置无效');
  for (const [key, min, max] of [['rotation', -360, 360], ['hue', -180, 180], ['saturation', 0, 300], ['brightness', 0, 300], ['contrast', 0, 300], ['blur', 0, 50], ['feather', 0, 50]] as const) {
    if (!Number.isFinite(e[key]) || e[key] < min || e[key] > max) throw Error('图片效果参数无效：' + key);
  }
}
export function imageEffectStyle(e?: ImageEffects) {
  if (!e) return {};
  return {
    transform: `rotate(${e.rotation}deg) scale(${e.flipX ? -1 : 1},${e.flipY ? -1 : 1})`,
    transformOrigin: '50% 50%',
    filter: `hue-rotate(${e.hue}deg) saturate(${e.saturation}%) brightness(${e.brightness}%) contrast(${e.contrast}%) blur(${e.blur}px)`,
  };
}
export function imageFeatherStyle(e?: ImageEffects) {
  if (!e?.feather) return {};
  const f = e.feather;
  return { maskImage: `linear-gradient(to right,transparent,#000 ${f}%,#000 ${100-f}%,transparent),linear-gradient(to bottom,transparent,#000 ${f}%,#000 ${100-f}%,transparent)`, maskComposite: 'intersect' };
}
