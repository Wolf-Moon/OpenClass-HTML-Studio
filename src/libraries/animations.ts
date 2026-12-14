import { validateEffect, effectDefaults, effectNames } from '../transitions/catalog.js';
import { defaultEffect, validateVREffect, type PanoEffect } from '../panorama/advancedModel.js';
import {
  animationCore,
  transitionNames,
  type AnimationConfig,
  type Transition,
} from '../animationCore.js';
import { animationPresets, makeAnimation } from '../animationPresets.js';
import { assertJson } from '../projectValidation.js';
export interface AnimationPackage {
  format: 'openclass.animation';
  version: 1;
  id: string;
  name: string;
  kind: 'object' | 'transition' | 'panorama';
  panorama?: PanoEffect;
  animations?: AnimationConfig[];
  transition?: Transition;
}
export function validateTransition(t: Transition) {
  if (
    !t ||
    !Object.hasOwn(transitionNames, t.type) ||
    !Number.isFinite(t.duration) ||
    t.duration < 100 ||
    t.duration > 10000
  )
    throw Error('翻页动画类型或时长无效');
  if (t.type === 'effect') validateEffect(t.effect!);
  if (t.direction !== undefined && !['left', 'right', 'up', 'down'].includes(t.direction))
    throw Error('切换方向无效');
  if (t.easing)
    animationCore.validate({
      ...makeAnimation('fade-in', 'preview'),
      tracks: [
        {
          property: 'opacity',
          keys: [
            { time: 0, value: 0, easing: t.easing },
            { time: 1, value: 1 },
          ],
        },
      ],
    });
  if (t.type === 'custom') {
    if (!t.custom) throw Error('自定义翻页缺少轨道');
    for (const tracks of [t.custom.incoming, t.custom.outgoing]) {
      if (
        !Array.isArray(tracks) ||
        !tracks.length ||
        tracks.some(
          (r) =>
            !['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity', 'blur', 'clip'].includes(
              r.property,
            ),
        )
      )
        throw Error('自定义翻页轨道无效');
      animationCore.validate({ ...makeAnimation('custom', 'preview'), tracks });
    }
  }
}
export function validateAnimationPackage(v: unknown): asserts v is AnimationPackage {
  assertJson(v);
  const p = v as AnimationPackage;
  if (
    !p ||
    p.format !== 'openclass.animation' ||
    p.version !== 1 ||
    typeof p.id !== 'string' ||
    !p.id ||
    p.id.length > 128 ||
    typeof p.name !== 'string' ||
    !p.name.trim() ||
    p.name.length > 60
  )
    throw Error('动画包格式无效');
  if (p.kind === 'object') {
    if (!Array.isArray(p.animations) || !p.animations.length || p.animations.length > 100)
      throw Error('动画包需要1~100段动画');
    p.animations.forEach((a) => animationCore.validate(a));
  } else if (p.kind === 'panorama') validateVREffect(p.panorama!);
  else if (p.kind === 'transition') validateTransition(p.transition!);
  else throw Error('动画包类别无效');
}
export function builtInAnimations(): AnimationPackage[] {
  return [
    ...animationPresets.map(([id, name]) => ({
      format: 'openclass.animation' as const,
      version: 1 as const,
      id: 'builtin-' + id,
      name,
      kind: 'object' as const,
      animations: [makeAnimation(id, 'preview')],
    })),
    ...Object.entries(effectNames).flatMap(([kind, name]) => [
      {
        format: 'openclass.animation' as const,
        version: 1 as const,
        id: 'effect-slide-' + kind,
        name,
        kind: 'transition' as const,
        transition: {
          type: 'effect' as const,
          duration: 1600,
          effect: effectDefaults(kind as keyof typeof effectNames),
        },
      },
      {
        format: 'openclass.animation' as const,
        version: 1 as const,
        id: 'effect-pano-' + kind,
        name,
        kind: 'panorama' as const,
        panorama: {
          ...defaultEffect(),
          style: 'effect' as const,
          effect: effectDefaults(kind as keyof typeof effectNames),
        },
      },
    ]),
    ...Object.entries(transitionNames)
      .filter(([id]) => id !== 'effect' && id !== 'custom')
      .map(([id, name]) => ({
        format: 'openclass.animation' as const,
        version: 1 as const,
        id: 'transition-' + id,
        name: '翻页 · ' + name,
        kind: 'transition' as const,
        transition: { type: id as Transition['type'], duration: 500, direction: 'left' as const },
      })),
    ...(
      [
        ['warm-portal', '暖金星门', 'portal', '#ffd173', 1700, 22, 5, 18],
        ['ice-portal', '冰蓝星门', 'portal', '#62d9ff', 1500, 22, 5, 12],
        ['violet-portal', '紫色幻门', 'portal', '#c18aff', 1900, 22, 5, 20],
        ['fast-tunnel', '快速光环穿越', 'tunnel', '#63e7ff', 700, 35, 8, 30],
        ['slow-tunnel', '缓慢光环长廊', 'tunnel', '#ffdb94', 2000, 65, 10, 12],
        ['hotspot-portal', '热点开启星门', 'portal', '#ffe3a0', 1600, 22, 5, 18],
        ['soft-iris', '缓慢圆形展开', 'iris', '#ffffff', 1800, 22, 1, 0],
        ['quick-fade', '快速黑场', 'fade', '#000000', 300, 22, 1, 0],
      ] as const
    ).map(([id, name, style, color, duration, radius, rings, zoom]) => ({
      format: 'openclass.animation' as const,
      version: 1 as const,
      id: 'panorama-template-' + id,
      name,
      kind: 'panorama' as const,
      panorama: {
        ...defaultEffect(),
        style,
        color,
        duration,
        radius,
        rings,
        zoom,
        center: id === 'hotspot-portal' ? ('hotspot' as const) : ('screen' as const),
      },
    })),
    ...(['ellipse', 'diamond'] as const).map((contour) => ({
      format: 'openclass.animation' as const,
      version: 1 as const,
      id: 'panorama-' + contour,
      name: contour === 'ellipse' ? '椭圆光门' : '菱形传送门',
      kind: 'panorama' as const,
      panorama: { ...defaultEffect(), contour, waveAmplitude: 0.5, glowWidth: 1.5 },
    })),
    ...(['portal', 'tunnel', 'iris', 'fade'] as const).map((style, i) => ({
      format: 'openclass.animation' as const,
      version: 1 as const,
      id: 'panorama-' + style,
      name: ['星门', '穿越光环', '圆形展开', '黑场淡化'][i],
      kind: 'panorama' as const,
      panorama: { ...defaultEffect(), style },
    })),
  ];
}
export function customTransition(): Transition {
  return {
    type: 'custom',
    duration: 800,
    custom: {
      incoming: [
        {
          property: 'opacity',
          keys: [
            { time: 0, value: 0 },
            { time: 1, value: 1 },
          ],
        },
        {
          property: 'x',
          keys: [
            { time: 0, value: 100 },
            { time: 1, value: 0 },
          ],
        },
      ],
      outgoing: [
        {
          property: 'opacity',
          keys: [
            { time: 0, value: 1 },
            { time: 1, value: 0 },
          ],
        },
      ],
    },
  };
}
