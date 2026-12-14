import {
  validateVRVisual,
  validateVRAdvanced,
  validateVREffect,
  type PanoVisual,
  type PanoAdvanced,
  type PanoEffect,
} from './advancedModel.js';
import { validatePopup, type PopupOptions } from '../popup.js';
import { validFontFamily } from '../fontNames.js';
import type { Project } from '../model.js';
import type { ComponentDefinition } from '../components/model.js';
import { assertJson, validateDataURL } from '../projectValidation.js';
export type View = { yaw: number; pitch: number; hfov: number };
export type PanoHotspot = {
  id: string;
  name: string;
  yaw: number;
  pitch: number;
  icon: 'info' | 'arrow' | 'media';
  color: string;
  size: number;
  scaleWithZoom?: boolean;
  action:
    'none' | 'info' | 'scene' | 'media' | 'slide' | 'url' | 'animation' | 'pagePopup' | 'hotspots';
  text: string;
  assetId?: string;
  targetId?: string;
  view?: View;
  url?: string;
  animationId?: string;
  hotspotIds?: string[];
  visibility?: 'show' | 'hide' | 'toggle';
  hidden?: boolean;
  appearance?: 'icon' | 'text' | 'image';
  label?: string;
  iconAssetId?: string;
  textStyle?: {
    fontFamily?: string;
    shape: 'rectangle' | 'rounded' | 'pill' | 'ellipse';
    opacity: number;
    color: string;
    fontSize: number;
    bold: boolean;
    borderWidth: number;
    borderColor: string;
  };
  typewriter?: boolean;
  characterDelay?: number;
  narrationAssetId?: string;
  autoplay?: boolean;
  portraitWidth?: number;
  portraitHeight?: number;
  popup?: PopupOptions;
  visual?: PanoVisual;
  effect?: PanoEffect;
};
export type PanoScene = {
  id: string;
  name: string;
  assetId: string;
  description: string;
  view: View;
  hotspots: PanoHotspot[];
};
export type Tour = {
  version: 1 | 2 | 3 | 4;
  advanced?: PanoAdvanced;
  initialSceneId: string;
  scenes: PanoScene[];
  showTitle?: boolean;
  guide?: {
    navigation: boolean;
    progress: boolean;
    autoRotate: number;
    autoStart?: boolean;
    tasks: string;
    position?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
    background?: string;
    color?: string;
    panelWidth: number;
    fontSize: number;
  };
  drag: boolean;
  zoom: boolean;
  transition: 'none' | 'fade';
  minYaw: number;
  maxYaw: number;
  minPitch: number;
  maxPitch: number;
  minHfov: number;
  maxHfov: number;
};
export const initialView: View = { yaw: 0, pitch: 0, hfov: 90 };
export const defaultTour = (): Tour => ({
  version: 1,
  initialSceneId: 'scene-start',
  scenes: [
    {
      id: 'scene-start',
      name: '场景1',
      assetId: '',
      description: '',
      view: { ...initialView },
      hotspots: [],
    },
  ],
  drag: true,
  zoom: true,
  transition: 'fade',
  minYaw: -180,
  maxYaw: 180,
  minPitch: -90,
  maxPitch: 90,
  minHfov: 30,
  maxHfov: 120,
});
export const panoramaDefinition = (): ComponentDefinition => ({
  componentSchemaVersion: '1.0.0',
  componentId: 'org.openclass.builtin.panorama',
  componentVersion: '1.0.0',
  componentKind: 'built-in-reference',
  name: '360°全景漫游',
  description: '等距柱状全景、场景与球面热点；需要OpenClass Studio 0.6.0+受信任运行时。',
  tags: ['全景', '漫游'],
  size: { width: 960, height: 540 },
  elements: [],
  parameters: [
    { key: 'tour', label: '全景场景与热点', type: 'panoramaTour', default: defaultTour() },
  ],
  bindings: [],
  states: [],
  interactions: [],
  requiredCapabilities: ['panorama.v1'],
  panorama: { parameter: 'tour', runtimeVersion: 1 },
});
export const isPanorama = (d: ComponentDefinition) =>
  d.requiredCapabilities?.includes('panorama.v1') === true;
export function tourAssets(t: Tour) {
  return [
    ...new Set(
      t.scenes
        .flatMap((s) => [
          s.assetId,
          ...s.hotspots.flatMap((h) => [
            h.assetId ?? '',
            h.iconAssetId ?? '',
            h.narrationAssetId ?? '',
            ...Object.values(h.visual?.states ?? {}).map((s) => s?.assetId ?? ''),
          ]),
        ])
        .filter(Boolean),
    ),
  ];
}
export function normalizeYaw(v: number) {
  return ((((v + 180) % 360) + 360) % 360) - 180;
}
function keys(v: any, allowed: string[]) {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !allowed.includes(k))
  )
    throw Error('全景字段无效');
}
function id(v: any) {
  if (
    typeof v !== 'string' ||
    !/^[-a-zA-Z0-9_.]{1,128}$/.test(v) ||
    ['__proto__', 'prototype', 'constructor'].includes(v)
  )
    throw Error('全景ID无效');
}
function num(v: any, min: number, max: number) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw Error(`全景数值范围${min}至${max}`);
}
function text(v: any, max: number) {
  if (typeof v !== 'string' || v.length > max) throw Error('全景文字无效');
}
export function validateTour(
  value: unknown,
  project?: Project,
  strict = false,
): asserts value is Tour {
  assertJson(value);
  const t = value as Tour;
  keys(t, [
    'version',
    'initialSceneId',
    'scenes',
    'showTitle',
    'guide',
    'advanced',
    'drag',
    'zoom',
    'transition',
    'minYaw',
    'maxYaw',
    'minPitch',
    'maxPitch',
    'minHfov',
    'maxHfov',
  ]);
  if (
    ![1, 2, 3, 4].includes(t.version) ||
    !Array.isArray(t.scenes) ||
    !t.scenes.length ||
    t.scenes.length > 32
  )
    throw Error('全景版本或场景数量无效（1–32）');
  if (
    (t.showTitle !== undefined && typeof t.showTitle !== 'boolean') ||
    typeof t.drag !== 'boolean' ||
    typeof t.zoom !== 'boolean' ||
    !['none', 'fade'].includes(t.transition)
  )
    throw Error('全景交互设置无效');
  if (t.advanced) {
    if (t.version !== 4) throw Error('进阶场景效果需要版本4');
    validateVRAdvanced(t.advanced);
  }
  if (t.guide !== undefined) {
    if (t.version < 3) throw Error('进阶全景需要版本3');
    keys(t.guide, [
      'navigation',
      'progress',
      'autoRotate',
      'autoStart',
      'tasks',
      'panelWidth',
      'fontSize',
      'position',
      'background',
      'color',
    ]);
    if (typeof t.guide.navigation !== 'boolean' || typeof t.guide.progress !== 'boolean')
      throw Error('全景导航设置无效');
    num(t.guide.autoRotate, -20, 20);
    if (t.guide.autoStart !== undefined && typeof t.guide.autoStart !== 'boolean')
      throw Error('环视自动开始设置无效');
    num(t.guide.panelWidth, 160, 600);
    num(t.guide.fontSize, 12, 48);
    text(t.guide.tasks, 4000);
    if (
      t.guide.position &&
      !['bottom-left', 'bottom-right', 'top-left', 'top-right'].includes(t.guide.position)
    )
      throw Error('任务面板位置无效');
    for (const c of [t.guide.background, t.guide.color])
      if (c !== undefined && !/^(?:#[a-f0-9]{6}|transparent)$/i.test(c)) throw Error('任务面板颜色无效');
  }
  num(t.minYaw, -180, 180);
  num(t.maxYaw, t.minYaw, 180);
  num(t.minPitch, -90, 90);
  num(t.maxPitch, t.minPitch, 90);
  num(t.minHfov, 30, 120);
  num(t.maxHfov, t.minHfov, 120);
  if (t.minYaw === t.maxYaw || t.minPitch === t.maxPitch || t.minHfov === t.maxHfov)
    throw Error('视角范围必须有宽度');
  if (
    new Set(t.scenes.map((s) => s.id)).size !== t.scenes.length ||
    !t.scenes.some((s) => s.id === t.initialSceneId)
  )
    throw Error('场景ID重复或初始场景不存在');
  if (t.advanced?.occlusions?.some((m) => !t.scenes.some((s) => s.id === m.sceneId)))
    throw Error('遮挡区域所属场景不存在');
  const view = (v: View) => {
    keys(v, ['yaw', 'pitch', 'hfov']);
    num(v.yaw, t.minYaw, t.maxYaw);
    num(v.pitch, t.minPitch, t.maxPitch);
    num(v.hfov, t.minHfov, t.maxHfov);
  };
  const asset = (a: string, image: boolean) => {
    id(a);
    if (project) {
      const src = project.assets[a];
      if (!src) throw Error('全景资源不存在：' + a);
      validateDataURL(src, image);
      if (!/^data:(image|audio|video)\//.test(src)) throw Error('全景媒体类型无效');
    }
  };
  for (const s of t.scenes) {
    keys(s, ['id', 'name', 'assetId', 'description', 'view', 'hotspots']);
    id(s.id);
    text(s.name, 120);
    text(s.description, 4000);
    view(s.view);
    if (s.assetId) asset(s.assetId, true);
    else if (strict) throw Error('全景场景未绑定图片：' + s.name);
    if (
      !Array.isArray(s.hotspots) ||
      s.hotspots.length > 100 ||
      new Set(s.hotspots.map((h) => h.id)).size !== s.hotspots.length
    )
      throw Error('全景热点数量或ID无效');
    for (const h of s.hotspots) {
      keys(h, [
        'id',
        'name',
        'yaw',
        'pitch',
        'icon',
        'color',
        'size',
        'scaleWithZoom',
        'action',
        'text',
        'assetId',
        'targetId',
        'view',
        'url',
        'animationId',
        'hotspotIds',
        'visibility',
        'hidden',
        'appearance',
        'label',
        'iconAssetId',
        'portraitWidth',
        'portraitHeight',
        'popup',
        'visual',
        'effect',
        'textStyle',
        'typewriter',
        'characterDelay',
        'narrationAssetId',
        'autoplay',
      ]);
      if (h.visual) {
        if (t.version !== 4) throw Error('场景内容需要版本4');
        validateVRVisual(h.visual, project?.assets);
      }
      if (h.effect) {
        if (t.version !== 4) throw Error('全景切换效果需要版本4');
        validateVREffect(h.effect);
      }
      id(h.id);
      text(h.name, 120);
      text(h.text, 10000);
      num(h.yaw, -180, 180);
      num(h.pitch, -90, 90);
      if (h.popup) validatePopup(h.popup);
      num(h.size, 0, 1000);
      if (h.scaleWithZoom !== undefined && typeof h.scaleWithZoom !== 'boolean')
        throw Error('热点缩放选项无效');
      if (
        !/^(?:#[\da-f]{6}|transparent)$/i.test(h.color) ||
        !['info', 'arrow', 'media'].includes(h.icon) ||
        ![
          'none',
          'info',
          'scene',
          'media',
          'slide',
          'url',
          'animation',
          'pagePopup',
          'hotspots',
        ].includes(h.action)
      )
        throw Error('热点样式或动作无效');
      if (h.hidden !== undefined && typeof h.hidden !== 'boolean')
        throw Error('热点初始可见性无效');
      if (h.appearance !== undefined && !['icon', 'text', 'image'].includes(h.appearance))
        throw Error('热点外观无效');
      if (h.label !== undefined) text(h.label, 500);
      if (h.textStyle !== undefined) {
        const st = h.textStyle;
        if (st.fontFamily !== undefined && !validFontFamily(st.fontFamily))
          throw Error('字体名称无效');
        keys(st, [
          'fontFamily',
          'shape',
          'opacity',
          'color',
          'fontSize',
          'bold',
          'borderWidth',
          'borderColor',
        ]);
        if (
          !['rectangle', 'rounded', 'pill', 'ellipse'].includes(st.shape) ||
          typeof st.bold !== 'boolean' ||
          !/^(?:#[\da-f]{6}|transparent)$/i.test(st.color) ||
          !/^(?:#[\da-f]{6}|transparent)$/i.test(st.borderColor)
        )
          throw Error('热点文字外观无效');
        num(st.opacity, 0, 1);
        num(st.fontSize, 8, 96);
        num(st.borderWidth, 0, 10);
      }
      if (h.autoplay !== undefined && typeof h.autoplay !== 'boolean')
        throw Error('媒体自动播放设置无效');
      if (h.typewriter !== undefined && typeof h.typewriter !== 'boolean')
        throw Error('逐字显示设置无效');
      if (h.portraitWidth !== undefined) num(h.portraitWidth, 16, 512);
      if (h.portraitHeight !== undefined) num(h.portraitHeight, 16, 512);
      if (h.characterDelay !== undefined) num(h.characterDelay, 10, 1000);
      if (h.narrationAssetId) {
        asset(h.narrationAssetId, false);
        if (project && !project.assets[h.narrationAssetId].startsWith('data:audio/'))
          throw Error('配音必须为音频资源');
      }
      if (h.iconAssetId) asset(h.iconAssetId, !h.visual);
      if (strict && h.appearance === 'image' && !h.iconAssetId)
        throw Error('图片热点尚未选择图片：' + h.name);
      if (h.url !== undefined) text(h.url, 4096);
      if (h.url !== undefined && (h.url.length > 4096 || !/^https?:\/\//i.test(h.url)))
        throw Error('外部链接仅支持完整HTTP/HTTPS地址');
      if (h.url) {
        try {
          new URL(h.url);
        } catch {
          throw Error('外部链接无效');
        }
      }
      if (h.animationId !== undefined) id(h.animationId);
      if (h.visibility !== undefined && !['show', 'hide', 'toggle'].includes(h.visibility))
        throw Error('热点显示方式无效');
      if (h.hotspotIds !== undefined) {
        if (!Array.isArray(h.hotspotIds) || h.hotspotIds.length > 100)
          throw Error('目标热点列表无效');
        h.hotspotIds.forEach(id);
      }
      if (strict && h.action === 'url' && !h.url) throw Error('请填写外部链接');
      if (
        strict &&
        h.action === 'hotspots' &&
        (!h.hotspotIds?.length || h.hotspotIds.some((id) => !s.hotspots.some((x) => x.id === id)))
      )
        throw Error('请选择当前场景中有效的目标热点');
      if (
        strict &&
        h.action === 'animation' &&
        project &&
        !project.slides.some((s) =>
          s.elements.some(
            (e) => e.id === h.targetId && e.animations?.some((a) => a.id === h.animationId),
          ),
        )
      )
        throw Error('热点目标对象或动画不存在：' + h.name);
      if (h.assetId) asset(h.assetId, h.action === 'info');
      if (h.view) view(h.view);
      if (h.targetId) id(h.targetId);
      if (strict && h.action === 'scene' && !t.scenes.some((s) => s.id === h.targetId))
        throw Error('热点目标场景不存在：' + h.name);
      if (
        strict &&
        ['slide', 'pagePopup'].includes(h.action) &&
        project &&
        !project.slides.some((s) => s.id === h.targetId)
      )
        throw Error('热点目标幻灯片不存在：' + h.name);
      if (strict && h.action === 'media' && !h.assetId) throw Error('媒体热点未绑定资源');
    }
  }
}
export type PanoEdit = {
  action:
    | 'scene.add'
    | 'scene.update'
    | 'scene.delete'
    | 'scene.copy'
    | 'scene.move'
    | 'hotspot.add'
    | 'hotspot.update'
    | 'hotspot.delete'
    | 'settings';
  sceneId?: string;
  hotspotId?: string;
  patch?: Record<string, unknown>;
  index?: number;
};
export function editTour(input: Tour, op: PanoEdit, project?: Project): Tour {
  if (op.patch && 'id' in op.patch) throw Error('ID必须通过sceneId或hotspotId指定');
  const t = structuredClone(input),
    s = t.scenes.find((s) => s.id === op.sceneId);
  if (op.action === 'settings') {
    keys(op.patch ?? {}, [
      'initialSceneId',
      'showTitle',
      'guide',
      'advanced',
      'drag',
      'zoom',
      'transition',
      'minYaw',
      'maxYaw',
      'minPitch',
      'maxPitch',
      'minHfov',
      'maxHfov',
    ]);
    Object.assign(t, op.patch);
    if (t.guide) t.version = 3;
  } else if (op.action === 'scene.add') {
    t.scenes.push({
      id: op.sceneId ?? crypto.randomUUID(),
      name: '新场景',
      assetId: '',
      description: '',
      view: { ...initialView },
      hotspots: [],
      ...op.patch,
    } as PanoScene);
  } else {
    if (!s) throw Error('场景不存在');
    if (op.action === 'scene.update') {
      if (op.patch && ('id' in op.patch || 'hotspots' in op.patch))
        throw Error('不能覆盖场景ID或热点列表');
      Object.assign(s, op.patch);
    } else if (op.action === 'scene.delete') {
      if (t.scenes.length === 1) throw Error('至少保留一个场景');
      t.scenes = t.scenes.filter((x) => x !== s);
      if (t.initialSceneId === s.id) t.initialSceneId = t.scenes[0].id;
    } else if (op.action === 'scene.copy') {
      const c = structuredClone(s);
      c.id = crypto.randomUUID();
      c.name += ' 副本';
      const copiedIds = new Map(c.hotspots.map((h) => [h.id, crypto.randomUUID()]));
      c.hotspots.forEach((h) => {
        h.id = copiedIds.get(h.id)!;
        if (h.hotspotIds) h.hotspotIds = h.hotspotIds.map((id) => copiedIds.get(id) ?? id);
        if (h.action === 'scene' && h.targetId === s.id) h.targetId = c.id;
      });
      t.scenes.push(c);
    } else if (op.action === 'scene.move') {
      if (!Number.isInteger(op.index) || op.index! < 0 || op.index! >= t.scenes.length)
        throw Error('场景顺序无效');
      t.scenes.splice(t.scenes.indexOf(s), 1);
      t.scenes.splice(op.index!, 0, s);
    } else if (op.action === 'hotspot.add') {
      s.hotspots.push({
        id: op.hotspotId ?? crypto.randomUUID(),
        name: '新热点',
        yaw: 0,
        pitch: 0,
        icon: 'info',
        color: '#315fcb',
        size: 32,
        action: 'info',
        text: '热点说明',
        ...op.patch,
      } as PanoHotspot);
    } else {
      const h = s.hotspots.find((h) => h.id === op.hotspotId);
      if (!h) throw Error('热点不存在');
      if (op.action === 'hotspot.delete') s.hotspots = s.hotspots.filter((x) => x !== h);
      else if (op.action === 'hotspot.update') {
        if (op.patch && 'id' in op.patch) throw Error('不能覆盖热点ID');
        Object.assign(h, op.patch);
      } else throw Error('未知全景命令');
    }
  }
  if (
    t.showTitle !== undefined ||
    t.scenes.some((s) =>
      s.hotspots.some(
        (h) =>
          ['url', 'animation', 'pagePopup', 'hotspots'].includes(h.action) ||
          h.scaleWithZoom !== undefined ||
          h.hidden !== undefined ||
          h.appearance !== undefined ||
          h.portraitWidth !== undefined ||
          h.portraitHeight !== undefined ||
          h.popup !== undefined ||
          h.textStyle !== undefined ||
          h.typewriter !== undefined ||
          h.characterDelay !== undefined ||
          h.narrationAssetId !== undefined ||
          h.autoplay !== undefined,
      ),
    )
  )
    t.version = t.guide ? 3 : 2;
  if (t.advanced || t.scenes.some((s) => s.hotspots.some((h) => h.visual || h.effect)))
    t.version = 4;
  validateTour(t, project);
  return t;
}
