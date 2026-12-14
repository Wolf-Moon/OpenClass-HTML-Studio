export const effectNames = {
  dissolve: '噪声溶解',
  burn: '燃烧揭示',
  ink: '墨迹扩散',
  brush: '笔刷揭示',
  shape: '自定义轮廓揭示',
  strips: '交错条带',
  tiles: '格块替换',
  scan: '扫描揭示',
  shutters: '立体百叶窗',
  diaphragm: '叶片光圈',
  vortex: '旋涡扭曲',
  ripple: '水波扩散',
  liquid: '液体流动',
  cloth: '布料波动',
  lens: '镜头折射',
  fold: '空间折叠',
  curl: '卷角翻页',
  fisheye: '鱼眼穿越',
  shatter: '玻璃碎裂',
  puzzle: '拼图聚散',
  tileFlip: '格块翻转',
  cards: '飞散卡片',
  curtain: '幕布拉开',
  depth: '纵深推进',
  pixel: '像素重构',
  mosaic: '马赛克拼合',
  glitch: '信号故障',
  contour: '轮廓重绘',
  luminance: '亮度揭示',
  defocus: '失焦切换',
  particles: '画面粒子聚散',
  sand: '风沙消散',
  warp: '星际穿梭',
  echoes: '运动残影',
  ribbons: '流动光带',
} as const;
export type EffectKind = keyof typeof effectNames;
export type EffectSettings = {
  version: 1;
  kind: EffectKind;
  easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';
  x?: number;
  y?: number;
  intensity?: number;
  count?: number;
  softness?: number;
  angle?: number;
  stagger?: number;
  seed?: number;
  color?: string;
  reverse?: boolean;
  quality?: 'auto' | 'low' | 'high';
  shape?: 'circle' | 'diamond' | 'star' | 'text' | 'image';
  text?: string;
  mask?: string;
  path?: [number, number][];
};
export const effectDefaults = (kind: EffectKind): EffectSettings => ({
  version: 1,
  kind,
  x: 50,
  y: 50,
  intensity: 50,
  count: 12,
  softness: 10,
  angle: kind === 'curl' ? 35 : 0,
  stagger: 35,
  seed: 1,
  color: kind === 'curl' ? '#f5efd9' : '#ffd173',
  quality: 'auto',
});
export const effectFields = (kind: EffectKind) => ({
  intensity: ![
    'dissolve',
    'shape',
    'strips',
    'tiles',
    'shutters',
    'tileFlip',
    'mosaic',
    'luminance',
  ].includes(kind),
  count: ![
    'brush',
    'shape',
    'curl',
    'lens',
    'fisheye',
    'depth',
    'pixel',
    'defocus',
    'luminance',
    'echoes',
  ].includes(kind),
  softness: [
    'dissolve',
    'burn',
    'ink',
    'brush',
    'shape',
    'strips',
    'tiles',
    'scan',
    'diaphragm',
    'luminance',
    'sand',
    'ribbons',
  ].includes(kind),
  stagger: [
    'strips',
    'tiles',
    'shutters',
    'tileFlip',
    'cards',
    'puzzle',
    'shatter',
    'mosaic',
  ].includes(kind),
  color: ['burn', 'scan', 'diaphragm', 'warp', 'ribbons', 'contour', 'curl'].includes(kind),
  angle: [
    'burn',
    'ink',
    'shape',
    'strips',
    'scan',
    'shutters',
    'diaphragm',
    'cloth',
    'fold',
    'curl',
    'cards',
    'curtain',
    'sand',
    'echoes',
    'ribbons',
  ].includes(kind),
  center: [
    'ink',
    'shape',
    'diaphragm',
    'vortex',
    'ripple',
    'lens',
    'fisheye',
    'shatter',
    'depth',
    'warp',
  ].includes(kind),
  seed: [
    'dissolve',
    'burn',
    'ink',
    'strips',
    'tiles',
    'shutters',
    'liquid',
    'shatter',
    'puzzle',
    'tileFlip',
    'cards',
    'mosaic',
    'glitch',
    'particles',
    'sand',
    'warp',
  ].includes(kind),
});
export function validateEffect(s: EffectSettings) {
  if (!s || s.version !== 1 || !Object.hasOwn(effectNames, s.kind))
    throw Error('转场机制或参数版本无效');
  for (const [k, min, max] of [
    ['x', 0, 100],
    ['y', 0, 100],
    ['intensity', 0, 100],
    ['count', 2, 64],
    ['softness', 0, 100],
    ['angle', -180, 180],
    ['stagger', 0, 95],
    ['seed', 0, 65535],
  ] as const)
    if (
      s[k] !== undefined &&
      (typeof s[k] !== 'number' || !Number.isFinite(s[k]) || s[k]! < min || s[k]! > max)
    )
      throw Error('转场参数超出范围：' + k);
  if (
    s.easing !== undefined &&
    !['linear', 'ease-in', 'ease-out', 'ease-in-out'].includes(s.easing)
  )
    throw Error('转场缓动无效');
  if (s.color !== undefined && !/^(?:#[0-9a-f]{6}|transparent)$/i.test(s.color)) throw Error('转场颜色无效');
  if (s.quality !== undefined && !['auto', 'low', 'high'].includes(s.quality))
    throw Error('转场画质无效');
  if (s.reverse !== undefined && typeof s.reverse !== 'boolean') throw Error('转场反向开关无效');
  if (s.shape !== undefined && !['circle', 'diamond', 'star', 'text', 'image'].includes(s.shape))
    throw Error('转场轮廓无效');
  if (s.text !== undefined && (typeof s.text !== 'string' || s.text.length > 80))
    throw Error('轮廓文字最多80字');
  if (
    s.mask !== undefined &&
    (typeof s.mask !== 'string' ||
      s.mask.length > 3000000 ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.mask))
  )
    throw Error('轮廓图片需要内嵌PNG/JPEG/WebP（最多约2MB）');
  if (s.shape === 'image' && !s.mask) throw Error('请选择轮廓图片');
  if (
    s.path !== undefined &&
    (!Array.isArray(s.path) ||
      s.path.length < 2 ||
      s.path.length > 64 ||
      s.path.some(
        (p) =>
          !Array.isArray(p) ||
          p.length !== 2 ||
          p.some((v) => !Number.isFinite(v) || v < 0 || v > 100),
      ))
  )
    throw Error('笔刷路径需要2至64个画面内坐标点');
}
export const effectProtocol = `新增转场机制使用effect字段，结构${JSON.stringify(effectDefaults('curl'))}。kind可选${Object.keys(effectNames).join('/')}；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。`;
