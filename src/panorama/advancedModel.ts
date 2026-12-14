import { validateEffect, effectProtocol, type EffectSettings } from '../transitions/catalog.js';
import { componentDataKernel, type DataExpression } from '../components/data.js';
export type PanoVisual = {
  decorative?: boolean;
  enabledWhen?: DataExpression;
  selectedWhen?: DataExpression;
  crop?: { zoom: number; x: number; y: number; fit: 'contain' | 'cover' };
  placement: 'billboard' | 'screen' | 'plane' | 'sphere';
  width: number;
  height: number;
  distance: number;
  rotation: number;
  tiltX: number;
  tiltY: number;
  screenX: number;
  screenY: number;
  mask: 'none' | 'ellipse' | 'rounded' | 'polygon';
  points: [number, number][];
  feather: number;
  animation: 'none' | 'float' | 'pulse' | 'spin' | 'blink';
  duration: number;
  videoLoop: boolean;
  videoMuted: boolean;
  videoAutoplay: boolean;
  states?: Partial<
    Record<
      'hover' | 'pressed' | 'selected' | 'visited' | 'disabled',
      { color?: string; opacity?: number; scale?: number; radius?: number; assetId?: string }
    >
  >;
  toggle?: boolean;
  disabled?: boolean;
};
export type EffectPose = { x: number; y: number; scale: number; opacity: number; rotation: number };
export type PanoEffect = {
  effect?: EffectSettings;
  contour?: 'circle' | 'ellipse' | 'diamond';
  waveCount?: number;
  waveAmplitude?: number;
  waveSpeed?: number;
  glowWidth?: number;
  glowStrength?: number;
  handoff?: number;
  layers?: {
    id: string;
    name: string;
    shape: 'circle' | 'rectangle';
    color: string;
    phase: 'exit' | 'enter';
    from: EffectPose;
    to: EffectPose;
  }[];
  style: 'fade' | 'portal' | 'tunnel' | 'iris' | 'effect';
  duration: number;
  color: string;
  radius: number;
  rings: number;
  center: 'screen' | 'hotspot';
  x: number;
  y: number;
  zoom: number;
};
export type PanoAdvanced = {
  occlusions?: { sceneId: string; name: string; enabled: boolean; points: [number, number][] }[];
  effect?: PanoEffect;
  particles?: {
    kind: 'stars' | 'snow' | 'fireflies';
    direction?: number;
    count: number;
    size: number;
    speed: number;
    color: string;
  };
  devices?: { stereo: boolean; orientation: boolean; gaze: boolean; gazeDelay: number };
};
export const defaultVisual = (): PanoVisual => ({
  placement: 'billboard',
  width: 140,
  height: 100,
  distance: 10,
  rotation: 0,
  tiltX: 0,
  tiltY: 0,
  screenX: 50,
  screenY: 50,
  mask: 'none',
  points: [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ],
  feather: 0,
  animation: 'none',
  duration: 2000,
  videoLoop: true,
  videoMuted: true,
  videoAutoplay: true,
});
export const defaultEffect = (): PanoEffect => ({
  style: 'portal',
  duration: 1700,
  color: '#ffd173',
  radius: 22,
  rings: 5,
  center: 'screen',
  x: 50,
  y: 50,
  zoom: 15,
});
export function validateVRVisual(v: PanoVisual, assets?: Record<string, string>) {
  for (const condition of [v.enabledWhen, v.selectedWhen])
    if (condition) {
      const names = new Set<string>();
      const walk = (e: DataExpression, depth = 0) => {
        if (depth > 16) throw Error('条件嵌套过深');
        if ('variable' in e) names.add(e.variable);
        if ('op' in e) e.args.forEach((a) => walk(a, depth + 1));
      };
      walk(condition);
      componentDataKernel().validate({
        variables: [...names].map((name) => ({ name, type: 'number', initial: 0 })),
        parameters: [],
        elements: [],
        dataBindings: [],
        interactions: [{ condition, actions: [] }],
        requiredCapabilities: ['data.v1'],
      });
    }
  const n = (x: unknown, min: number, max: number) => {
    if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max)
      throw Error('全景外观数值无效');
  };
  if (
    !v ||
    !['billboard', 'screen', 'plane', 'sphere'].includes(v.placement) ||
    !['none', 'ellipse', 'rounded', 'polygon'].includes(v.mask) ||
    !['none', 'float', 'pulse', 'spin', 'blink'].includes(v.animation)
  )
    throw Error('全景外观类型无效');
  if (v.crop) {
    n(v.crop.zoom, 0.01, 10);
    n(v.crop.x, -100, 100);
    n(v.crop.y, -100, 100);
    if (!['contain', 'cover'].includes(v.crop.fit)) throw Error('裁剪适配模式无效');
  }
  for (const x of [v.width, v.height]) n(x, 1, 2000);
  n(v.distance, 1, 100);
  for (const x of [v.rotation, v.tiltX, v.tiltY]) n(x, -180, 180);
  for (const x of [v.screenX, v.screenY]) n(x, 0, 100);
  n(v.feather, 0, 50);
  n(v.duration, 100, 60000);
  if (!Array.isArray(v.points) || v.points.length < 3 || v.points.length > 64)
    throw Error('遮罩需要3至64个点');
  for (const p of v.points) {
    if (!Array.isArray(p) || p.length !== 2) throw Error('遮罩点无效');
    p.forEach((x) => n(x, 0, 100));
  }
  for (const key of [
    'decorative',
    'videoLoop',
    'videoMuted',
    'videoAutoplay',
    'toggle',
    'disabled',
  ] as const)
    if (v[key] !== undefined && typeof v[key] !== 'boolean') throw Error('全景开关无效');
  for (const [key, s] of Object.entries(v.states ?? {})) {
    if (!['hover', 'pressed', 'selected', 'visited', 'disabled'].includes(key) || !s)
      throw Error('热点状态无效');
    if (s.color !== undefined && !/^(?:#[0-9a-f]{6}|transparent)$/i.test(s.color)) throw Error('状态颜色无效');
    if (s.opacity !== undefined) n(s.opacity, 0, 1);
    if (s.scale !== undefined) n(s.scale, 0.1, 3);
    if (s.radius !== undefined) n(s.radius, 0, 100);
    if (
      s.assetId !== undefined &&
      (!s.assetId || (assets && !/^data:image\//.test(assets[s.assetId] ?? '')))
    )
      throw Error('状态图片无效');
  }
}
export function validateVREffect(v: PanoEffect) {
  if (v?.style === 'effect') validateEffect(v.effect!);
  if (v?.contour !== undefined && !['circle', 'ellipse', 'diamond'].includes(v.contour))
    throw Error('光门外形无效');
  for (const [key, min, max] of [
    ['waveCount', 0, 24],
    ['waveAmplitude', 0, 10],
    ['waveSpeed', 0, 20],
    ['glowWidth', 0, 10],
    ['glowStrength', 0, 3],
  ] as const) {
    const n = v?.[key];
    if (n !== undefined && (!Number.isFinite(n) || n < min || n > max))
      throw Error('光门外观参数超出范围');
  }
  if (
    v?.handoff !== undefined &&
    (!Number.isFinite(v.handoff) || v.handoff < 0.1 || v.handoff > 0.9)
  )
    throw Error('场景交接点应为10%至90%');
  if (v?.layers) {
    if (
      !Array.isArray(v.layers) ||
      v.layers.length > 20 ||
      new Set(v.layers.map((l) => l.id)).size !== v.layers.length
    )
      throw Error('效果图层最多20个且ID不能重复');
    for (const l of v.layers) {
      if (
        typeof l.id !== 'string' ||
        typeof l.name !== 'string' ||
        !['circle', 'rectangle'].includes(l.shape) ||
        !['exit', 'enter'].includes(l.phase) ||
        !/^(?:#[0-9a-f]{6}|transparent)$/i.test(l.color)
      )
        throw Error('切换图层无效');
      for (const p of [l.from, l.to])
        for (const [k, min, max] of [
          ['x', -100, 200],
          ['y', -100, 200],
          ['scale', 0, 20],
          ['opacity', 0, 1],
          ['rotation', -1080, 1080],
        ] as const)
          if (!p || !Number.isFinite(p[k]) || p[k] < min || p[k] > max)
            throw Error('图层关键帧无效');
    }
  }

  if (
    !v ||
    !['fade', 'portal', 'tunnel', 'iris', 'effect'].includes(v.style) ||
    !['screen', 'hotspot'].includes(v.center) ||
    !/^(?:#[0-9a-f]{6}|transparent)$/i.test(v.color)
  )
    throw Error('全景切换效果无效');
  for (const [x, min, max] of [
    [v.duration, 100, 10000],
    [v.radius, 1, 100],
    [v.rings, 1, 12],
    [v.x, 0, 100],
    [v.y, 0, 100],
    [v.zoom, 0, 50],
  ])
    if (!Number.isFinite(x) || x < min || x > max) throw Error('全景切换参数超出范围');
}
export function validateVRAdvanced(a: PanoAdvanced) {
  if (!a || typeof a !== 'object') throw Error('全景扩展无效');
  if (a.effect) validateVREffect(a.effect);
  if (a.particles) {
    const p = a.particles;
    if (
      p.direction !== undefined &&
      (!Number.isFinite(p.direction) || p.direction < 0 || p.direction > 360)
    )
      throw Error('粒子方向须在0到360度');
    if (
      !['stars', 'snow', 'fireflies'].includes(p.kind) ||
      !Number.isInteger(p.count) ||
      p.count < 1 ||
      p.count > 150 ||
      !Number.isFinite(p.size) ||
      p.size < 1 ||
      p.size > 30 ||
      !Number.isFinite(p.speed) ||
      p.speed < 0 ||
      p.speed > 5 ||
      !/^(?:#[0-9a-f]{6}|transparent)$/i.test(p.color)
    )
      throw Error('粒子设置无效');
  }
  if (a.occlusions) {
    if (!Array.isArray(a.occlusions) || a.occlusions.length > 30) throw Error('遮挡区域最多30个');
    for (const m of a.occlusions) {
      if (
        typeof m.sceneId !== 'string' ||
        typeof m.name !== 'string' ||
        m.name.length > 120 ||
        typeof m.enabled !== 'boolean' ||
        !Array.isArray(m.points) ||
        m.points.length > 64
      )
        throw Error('遮挡区域无效');
      for (const p of m.points)
        if (
          !Array.isArray(p) ||
          p.length !== 2 ||
          !Number.isFinite(p[0]) ||
          !Number.isFinite(p[1]) ||
          Math.abs(p[0]) > 180 ||
          Math.abs(p[1]) > 90
        )
          throw Error('遮挡点无效');
    }
  }
  if (a.devices) {
    const d = a.devices;
    if (
      [d.stereo, d.orientation, d.gaze].some((x) => typeof x !== 'boolean') ||
      !Number.isFinite(d.gazeDelay) ||
      d.gazeDelay < 500 ||
      d.gazeDelay > 10000
    )
      throw Error('设备设置无效');
  }
}

export const advancedVRProtocol =
  effectProtocol +
  `进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构${JSON.stringify(defaultVisual())}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。`;
