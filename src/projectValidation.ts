import {validateCommonUI} from './commonUI.js';
import {validateGradient,type Gradient} from './gradient.js';
import { validateTransition } from './libraries/animations.js';
import { validateLinePattern } from './linePattern.js';
import { validateHostVariables, validateHostDataProject } from './hostData.js';
import { validateSequences } from './sequences.js';
import { validateImageEffects } from './imageEffects.js';
import { validatePopup } from './popup.js';
import { validateImageFill } from './imageFill.js';
import { validateMediaEnd } from './mediaEnd.js';
import { validateAppearance } from './componentAppearance.js';
import { validateComponentTextStyle } from './teaching/widgets.js';
import { validFontFamily } from './fontNames.js';
import { validateWidget } from './teaching/widgets.js';
import { transitionNames } from './animationCore.js';
import { validateTeachingState } from './teaching/stateModel.js';
import { KNOWN_ELEMENT_TYPES, type Project } from './model.js';
export const LIMITS = {
  archive: 1024 * 1024 * 1024,
  total: 1024 * 1024 * 1024,
  resource: 20 * 1024 * 1024,
  json: 8 * 1024 * 1024,
  entries: 4096,
  slides: 500,
  elements: 10000,
};
export function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error(`${label} 必须是对象`);
  return value as Record<string, unknown>;
}
export function string(value: unknown, label: string, max = 128): asserts value is string {
  if (typeof value !== 'string' || !value.length || value.length > max)
    throw Error(`${label} 字符串无效`);
}
export function number(
  value: unknown,
  label: string,
  min = -1000000,
  max = 1000000,
): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw Error(`${label} 数值超出范围`);
}
function boolean(value: unknown, label: string) {
  if (typeof value !== 'boolean') throw Error(`${label} 必须是布尔值`);
}
export function safeKey(key: string) {
  if (['__proto__', 'prototype', 'constructor'].includes(key) || !key.length || key.length > 128)
    throw Error('包含不安全或无效的字段名');
}
export function safeAssetPath(path: unknown): asserts path is string {
  if (
    typeof path !== 'string' ||
    !/^assets\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(path) ||
    path.includes('..')
  )
    throw Error('资源路径不安全');
}
export function assertJson(value: unknown) {
  let nodes = 0;
  const seen = new Set<object>();
  function visit(v: unknown, depth: number) {
    if (depth > 32 || ++nodes > 250000) throw Error('工程结构过深或节点过多');
    if (v === null || v === undefined || typeof v === 'boolean') return;
    if (typeof v === 'string') {
      const limit = /^data:(?:audio\/|video\/|text\/html;|application\/gzip;)/.test(v)
        ? LIMITS.total
        : LIMITS.resource;
      if (v.length > limit * 1.4 + 1024) throw Error('工程字段过大');
      return;
    }
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw Error('工程包含非有限数值');
      return;
    }
    if (typeof v !== 'object') throw Error('工程只能包含 JSON 数据，不能包含可执行内容');
    if (seen.has(v)) throw Error('工程包含循环引用');
    seen.add(v);
    if (Array.isArray(v)) v.forEach((item) => visit(item, depth + 1));
    else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw Error('工程只能包含普通 JSON 对象');
      for (const [key, item] of Object.entries(v)) {
        safeKey(key);
        visit(item, depth + 1);
      }
    }
    seen.delete(v);
  }
  visit(value, 0);
}
export function assertProject(value: unknown): asserts value is Project {
  assertJson(value);
  const checkedImages = new Set<string>(),
    checkedAssets = new Set<string>();
  const validateResource = (value: unknown, imageOnly = false) => {
    const checked = imageOnly ? checkedImages : checkedAssets;
    if (typeof value === 'string' && checked.has(value)) return;
    validateDataURL(value, imageOnly);
    if (typeof value === 'string') {
      checked.add(value);
      if (imageOnly) checkedAssets.add(value);
    }
  };
  const p = record(value, '工程');
  if(p.popupUI!==undefined)validateCommonUI(p.popupUI);
  if (Object.hasOwn(p, 'format')) throw Error('format 是 ZIP 容器保留字段，不能作为工程扩展字段');
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(p.schemaVersion as number))
    throw Error(`不支持工程版本 ${String(p.schemaVersion)}，当前支持 schemaVersion 1–16`);
  string(p.projectId, 'projectId');
  if (p.variables !== undefined && Number(p.schemaVersion) < 14)
    throw Error('全局变量需要工程版本14');
  if (p.variables !== undefined)
    validateHostVariables(p.variables as import('./components/data.js').DataVariable[]);
  const canvas = record(p.canvas, '画布');
  number(canvas.width, '画布宽度', 1, 10000);
  number(canvas.height, '画布高度', 1, 10000);
  if (!Array.isArray(p.slides) || !p.slides.length || p.slides.length > LIMITS.slides)
    throw Error('工程必须包含 1–500 页');
  const ids = new Set<string>();
  let count = 0;
  const unique = (id: unknown, label: string) => {
    string(id, label);
    if (ids.has(id)) throw Error(`${label} 重复`);
    ids.add(id);
  };
  for (const raw of p.slides) {
    const slide = record(raw, '页面');
    unique(slide.id, '页面 id');
    if (slide.variables !== undefined && Number(p.schemaVersion) < 14)
      throw Error('页面变量需要工程版本14');
    if (slide.variables !== undefined)
      validateHostVariables(slide.variables as import('./components/data.js').DataVariable[]);
    if (slide.rulers !== undefined) boolean(slide.rulers, '标尺');
    if (slide.guides !== undefined) {
      const g = record(slide.guides, '参考线');
      for (const key of ['x', 'y']) {
        if (!Array.isArray(g[key]) || (g[key] as unknown[]).length > 32)
          throw Error('参考线数量无效');
        (g[key] as unknown[]).forEach((v) => number(v, '参考线位置', 0, 10000));
      }
    }
    if (slide.hidden !== undefined) boolean(slide.hidden, '页面隐藏');
    if (typeof slide.name !== 'string' || slide.name.length > 1000) throw Error('页面名称无效');
    if (typeof slide.background !== 'string' || !/^(?:#[0-9a-fA-F]{6}|transparent)$/.test(slide.background))
      throw Error('页面背景颜色无效');
    if (slide.backgroundImage !== undefined) {
      const bg = record(slide.backgroundImage, '背景图片');
      string(bg.assetId, '背景资源 id');
      if (!['cover', 'contain'].includes(String(bg.fit))) throw Error('背景适应模式无效');
      validateResource(record(p.assets, '资源列表')[bg.assetId], true);
    }
    if (!Array.isArray(slide.elements)) throw Error('页面对象列表无效');
    if (slide.sequences !== undefined) {
      if (Number(p.schemaVersion) < 14) throw Error('动画序列需要工程版本14');
      validateSequences(slide.sequences, slide as unknown as import('./model.js').Slide);
    }
    if (slide.transition !== undefined) {
      const t = record(slide.transition, '页面切换');
      if (t.type === 'custom' && Number(p.schemaVersion) < 16)
        throw Error('自定义翻页需要工程格式16');
      validateTransition(t as any);
      if (!Object.hasOwn(transitionNames, String(t.type))) throw Error('不支持此页面切换');
      number(t.duration, '切换时长', 100, 10000);
      if (
        t.direction !== undefined &&
        !['left', 'right', 'up', 'down'].includes(String(t.direction))
      )
        throw Error('切换方向无效');
    }
    for (const [index, rawElement] of slide.elements.entries()) {
      if (++count > LIMITS.elements) throw Error('对象总数超过 10000');
      const e = record(rawElement, '对象');
      unique(e.id, '对象 id');
      if (e.mediaEnd !== undefined) {
        if (!['audio', 'video'].includes(String(e.type))) throw Error('媒体结束动作只能用于音视频');
        validateMediaEnd(e.mediaEnd);
      }
      if (e.animations !== undefined && (!Array.isArray(e.animations) || e.animations.length > 100))
        throw Error('每对象动画最多100条');
      if (
        Array.isArray(e.animations) &&
        e.animations.some(
          (a: any) =>
            a?.mediaAction !== undefined &&
            (!['audio', 'video'].includes(String(e.type)) ||
              !['play', 'pause', 'stop'].includes(a.mediaAction)),
        )
      )
        throw Error('媒体控制动画只能用于音乐或视频对象');
      if (
        Number(p.schemaVersion) < 14 &&
        (e.eventBindings !== undefined || e.eventActions !== undefined)
      )
        throw Error('统一事件需要工程版本14');
      if (e.eventBindings !== undefined) {
        if (!Array.isArray(e.eventBindings) || e.eventBindings.length > 128)
          throw Error('事件绑定最多128项');
        e.eventBindings.forEach(validateMediaEnd);
      }
      if (e.eventActions !== undefined) validateMediaEnd(e.eventActions);
      if (e.dropActions !== undefined) validateMediaEnd(e.dropActions);
      if (
        Number(p.schemaVersion) < 15 &&
        (e.dropActions?.sourceId ||
          [e.eventActions, ...(e.eventBindings ?? [])].some(
            (b) => b?.trigger === 'drop' && b.sourceId,
          ))
      )
        throw Error('指定投放区域的事件需要工程版本15');
      if (e.playbackDrag !== undefined) {
        const d = record(e.playbackDrag, '放映拖放');
        if (
          d.pathId !== undefined &&
          !(slide.elements as any[]).some(
            (x) => x.id === d.pathId && x.id !== e.id && x.props?.outline?.points,
          )
        )
          throw Error('拖动轨迹不存在');
        if (d.success !== undefined && !['stay', 'return', 'hide'].includes(String(d.success)))
          throw Error('拖放成功状态无效');
        if (d.successRule !== undefined && !['region', 'endpoint'].includes(String(d.successRule)))
          throw Error('拖放成功判定无效');
        if (Number(p.schemaVersion) < 11) throw Error('放映拖放需要工程版本11');
        if (
          ![1, 2].includes(Number(d.version)) ||
          !['none', 'page', 'media', 'pagePopup'].includes(String(d.action))
        )
          throw Error('放映拖放配置无效');
        if (
          Object.keys(d).some(
            (k) =>
              ![
                'version',
                'regions',
                'targetId',
                'pathId',
                'success',
                'successRule',
                'snap',
                'once',
                'action',
                'pageId',
                'assetId',
                'popup',
              ].includes(k),
          )
        )
          throw Error('未知拖放字段');
        boolean(d.snap, '拖放吸附');
        boolean(d.once, '拖放一次');
        if (d.targetId !== undefined) string(d.targetId, '投放目标');
        if (d.pageId !== undefined) string(d.pageId, '投放页面');
        if (d.assetId !== undefined) string(d.assetId, '投放媒体');
        if (d.popup !== undefined) validatePopup(d.popup as any);
        if (d.version === 2) {
          if (Number(p.schemaVersion) < 15) throw Error('多投放区域需要工程版本15');
          if (!Array.isArray(d.regions) || d.regions.length > 32)
            throw Error('投放区域列表无效（最多32项）');
          for (const raw of d.regions) {
            const r = record(raw, '投放区域');
            if (
              Object.keys(r).some(
                (k) =>
                  ![
                    'targetId',
                    'snap',
                    'once',
                    'success',
                    'action',
                    'assetId',
                    'pageId',
                    'popup',
                  ].includes(k),
              )
            )
              throw Error('未知投放区域字段');
            string(r.targetId, '投放目标');
            boolean(r.snap, '区域吸附');
            boolean(r.once, '区域单次');
            if (!['none', 'page', 'media', 'pagePopup'].includes(String(r.action)))
              throw Error('区域动作无效');
            if (r.success !== undefined && !['stay', 'return', 'hide'].includes(String(r.success)))
              throw Error('区域成功状态无效');
            if (r.assetId !== undefined) string(r.assetId, '区域素材');
            if (r.pageId !== undefined) string(r.pageId, '区域页面');
            if (r.popup !== undefined) validatePopup(r.popup as any);
          }
        } else if (d.regions !== undefined) throw Error('区域列表需要拖放配置版本2');
      }
      if (e.teachingState !== undefined) {
        if (Number(p.schemaVersion) < 12) throw Error('教学状态需要工程版本12');
        validateTeachingState(e.teachingState);
      }
      if (e.type === 'teaching') {
        if (Number(p.schemaVersion) < 13) throw Error('教学组件需要工程格式13');
        validateWidget(record(e.props, '属性').teachingWidget);
      }
      string(e.type, '对象 type', 64);
      if (!/^[a-zA-Z][a-zA-Z0-9_.-]*$/.test(e.type)) throw Error('对象类型名称无效');
      for (const key of ['x', 'y', 'rotation']) number(e[key], `对象 ${key}`);
      for (const key of ['width', 'height']) number(e[key], `对象 ${key}`, 0.001, 100000);
      number(e.opacity, '不透明度', 0, 1);
      boolean(e.visible, 'visible');
      boolean(e.locked, 'locked');
      if (e.name !== undefined) string(e.name, '对象名称', 60);
      if (e.zIndex !== index) throw Error('对象层级与数组顺序不一致');
      if (e.groupId !== undefined) string(e.groupId, '组合 id');
      if (e.textInteractions !== undefined) {
        if (Number(p.schemaVersion) < 7) throw Error('多词语交互需要工程格式7');
        if (
          (e.type !== 'text' && Number(p.schemaVersion) < 10) ||
          e.clickBehavior !== undefined ||
          !Array.isArray(e.textInteractions) ||
          !e.textInteractions.length ||
          e.textInteractions.length > 32
        )
          throw Error('多词语交互配置无效');
        for (const raw of e.textInteractions) {
          const b = record(raw, '词语交互');
          if (b.version !== 1 || !['show', 'toggle', 'move', 'animation'].includes(String(b.mode)))
            throw Error('词语交互版本或动作无效');
          string(b.targetId, '交互目标');
          boolean(b.initialHidden, '初始隐藏');
          if (b.hotspotId !== undefined) {
            if (Number(p.schemaVersion) < 10 || e.type !== 'component' || b.word !== undefined)
              throw Error('热点绑定格式无效');
            string(b.hotspotId, '热点ID');
          }
          if (b.word !== undefined) {
            if (e.type !== 'text') throw Error('词语触发源必须是文字');
            string(b.word, '触发词语', 200);
            if (b.word.includes('\n')) throw Error('触发词语不能跨段');
          }
          if (b.occurrence !== undefined) {
            number(b.occurrence, '词语次数', 1, 1000);
            if (!Number.isInteger(b.occurrence)) throw Error('次数必须为整数');
          }
          if (b.mode === 'animation') {
            if (Number(p.schemaVersion) < 8) throw Error('动画触发器需要工程格式8');
            string(b.animationId, '触发动画');
            if (b.animationIds !== undefined) {
              if (
                Number(p.schemaVersion) < 10 ||
                !Array.isArray(b.animationIds) ||
                !b.animationIds.length ||
                b.animationIds.length > 32
              )
                throw Error('动画序列需要格式10且包含1–32步');
              for (const id of b.animationIds) string(id, '序列动画');
              if (
                b.animationId !== b.animationIds[0] ||
                b.alternateAnimationId !== undefined ||
                !['stop', 'restart'].includes(String(b.completion))
              )
                throw Error('动画序列配置无效');
            } else if (b.completion !== undefined) throw Error('结束策略需要动画序列');
            if (b.alternateAnimationId !== undefined) {
              if (Number(p.schemaVersion) < 9) throw Error('切换动画触发器需要工程格式9');
              string(b.alternateAnimationId, '退出触发动画');
            }
            if (b.initialHidden !== false) throw Error('动画触发器的可见性由动画控制');
          } else if (b.mode === 'move') {
            number(b.dx, '水平位移', -10000, 10000);
            number(b.dy, '垂直位移', -10000, 10000);
            number(b.duration, '移动时长', 0, 10000);
            if (b.initialHidden !== false) throw Error('移动动作不能设置初始隐藏');
          } else if (b.initialHidden !== true) throw Error('显示动作需要初始隐藏');
        }
      }
      if (e.clickBehavior !== undefined) {
        if (Number(p.schemaVersion) < 5) throw Error('文字点击交互需要工程格式5');
        const b = record(e.clickBehavior, '文字点击交互');
        if (
          b.version !== 1 ||
          e.type !== 'text' ||
          !['show', 'toggle'].includes(String(b.mode)) ||
          b.initialHidden !== true
        )
          throw Error('文字点击交互版本或配置无效');
        string(b.targetId, '交互目标');
        if (b.word !== undefined) {
          string(b.word, '触发词语', 200);
          if (!b.word.length || b.word.includes('\n')) throw Error('触发词语无效');
        }
        if (b.occurrence !== undefined) {
          number(b.occurrence, '词语出现次数', 1, 1000);
          if (!Number.isInteger(b.occurrence)) throw Error('词语出现次数必须为整数');
        }
      }
      for (const key of ['action', 'groupAction'])
        if (e[key] !== undefined) {
          const a = record(e[key], '对象动作');
          if (
            !['none', 'page', 'pagePopup', 'media', 'previous', 'next', 'back', 'url'].includes(
              String(a.type),
            )
          )
            throw Error('不支持此对象动作');
          if (a.type === 'page' || a.type === 'pagePopup') string(a.target, '跳转目标');
          if (a.type === 'media') string(a.assetId, '弹窗媒体');
          if (a.popup !== undefined) validatePopup(a.popup as any);
          if (a.type === 'url') {
            string(a.url, '网页地址', 4096);
            try {
              if (
                !/^https?:\/\//i.test(a.url) ||
                a.url !== a.url.trim() ||
                !['http:', 'https:'].includes(new URL(a.url).protocol)
              )
                throw Error();
            } catch {
              throw Error('网页地址仅允许 http:// 或 https://');
            }
          }
        }
      const props = record(e.props, '对象 props');
      if (!KNOWN_ELEMENT_TYPES.includes(e.type)) continue;
      if (props.textLayout !== undefined) {
        const t = record(props.textLayout, '文本框布局');
        for (const key of ['top', 'right', 'bottom', 'left']) number(t[key], '文本内边距', 0, 500);
        if (!['top', 'middle', 'bottom'].includes(String(t.vertical))) throw Error('垂直对齐无效');
      }
      if (e.reveal !== undefined) {
        const r = record(e.reveal, '出现步骤');
        number(r.step, '出现步骤', 0, 1000);
        if (!Number.isInteger(r.step) || !['appear', 'fade'].includes(String(r.effect)))
          throw Error('出现步骤或效果无效');
        number(r.duration, '出现时长', 100, 2000);
      }
      if (e.connector !== undefined) {
        const c = record(e.connector, '连接线');
        if (!['line', 'arrow'].includes(String(e.type))) throw Error('连接线类型无效');
        string(c.from, '起点对象');
        string(c.to, '终点对象');
        if (c.from === e.id || c.to === e.id || c.from === c.to) throw Error('连接线不能连接自身');
      }
      if (props.gradient !== undefined) validateGradient(props.gradient as Gradient);
      if (props.cornerRadius !== undefined) number(props.cornerRadius, '圆角半径', 0, 100000);
      if (props.backgroundAudio !== undefined) {
        const b = record(props.backgroundAudio, '跨页背景音乐');
        if (e.type !== 'audio' || b.version !== 1) throw Error('跨页背景音乐仅支持音频及版本1');
        boolean(b.autoStart, '背景音乐自动开始');
      }
      if (props.mediaSegment !== undefined) {
        const m = record(props.mediaSegment, '媒体片段');
        if (!['audio', 'video'].includes(String(e.type))) throw Error('仅音视频支持片段');
        number(m.start, '片段开始', 0, 86400);
        if (m.end !== undefined) {
          number(m.end, '片段结束', 0, 86400);
          if (Number(m.end) <= Number(m.start)) throw Error('片段结束须晚于开始');
        }
        if (m.loop !== undefined) boolean(m.loop, '片段循环');
      }
      if (props.linePattern !== undefined) {
        if (Number(p.schemaVersion) < 16) throw Error('参数化线条需要工程格式16');
        if (!['line', 'arrow'].includes(String(e.type))) throw Error('线条预设仅用于线条');
        validateLinePattern(props.linePattern as any);
      }
      if (props.outline !== undefined) {
        const o = record(props.outline, '外形');
        if (
          ![
            'rectangle',
            'ellipse',
            'triangle',
            'diamond',
            'polygon',
            'star',
            'custom',
            'freehand',
            'bezier',
          ].includes(String(o.type))
        )
          throw Error('不支持此外形');
        if (o.closed !== undefined && typeof o.closed !== 'boolean')
          throw Error('曲线闭合设置无效');
        if (
          o.type === 'bezier' &&
          (!Array.isArray(o.points) || o.points.length < 4 || (o.points.length - 1) % 3 !== 0)
        )
          throw Error('贝塞尔节点数应为3n+1');
        if (o.sides !== undefined) {
          number(o.sides, '外形边数', 3, 32);
          if (!Number.isInteger(o.sides)) throw Error('外形边数必须是整数');
        }
        if (o.innerRatio !== undefined) number(o.innerRatio, '星形内径', 0.05, 0.95);
        if (o.type === 'custom' || o.points !== undefined) {
          if (
            !Array.isArray(o.points) ||
            o.points.length < (o.type === 'freehand' ? 2 : 3) ||
            o.points.length > (o.type === 'freehand' ? 256 : 64)
          )
            throw Error(
              o.type === 'freehand' ? '自由曲线需要2至256个节点' : '自定义外形需要3至64个节点',
            );
          o.points.forEach((p) => {
            const point = record(p, '外形顶点');
            number(point.x, '顶点 X', 0, 1);
            number(point.y, '顶点 Y', 0, 1);
          });
        }
      }
      if (props.imageFill !== undefined) {
        validateImageFill(props.imageFill);
        if (!['rectangle', 'ellipse'].includes(String(e.type))) throw Error('仅图形支持图片填充');
        const id = props.imageFill.assetId;
        if (!(p.assets as Record<string, string>)[id]?.startsWith('data:image/'))
          throw Error('图片填充素材不存在');
      }
      if (props.shadow !== undefined) {
        if (!['text', 'image', 'rectangle', 'ellipse'].includes(e.type))
          throw Error('此对象类型不支持阴影');
        const shadow = record(props.shadow, '阴影');
        boolean(shadow.enabled, '阴影开关');
        if (typeof shadow.color !== 'string' || !/^(?:#[0-9a-fA-F]{6}|transparent)$/.test(shadow.color))
          throw Error('阴影颜色无效');
        number(shadow.opacity, '阴影不透明度', 0, 1);
        number(shadow.offsetX, '阴影 X 偏移', -200, 200);
        number(shadow.offsetY, '阴影 Y 偏移', -200, 200);
        number(shadow.blur, '阴影模糊', 0, 100);
      }
      for (const key of ['fill', 'stroke', 'color'])
        if (
          typeof props[key] !== 'string' ||
          (!(key !== 'color' && props[key] === 'transparent') &&
            !/^(?:#[0-9a-fA-F]{6}|transparent)$/.test(props[key] as string))
        )
          throw Error(`对象 ${key} 颜色无效`);
      number(props.strokeWidth, '线条宽度', 0, 24);
      number(props.fontSize, '字号', 8, 240);
      if (props.nativeTextPanel !== undefined) boolean(props.nativeTextPanel,'原生文字面板');
      if (props.presentationPointerEvents !== undefined && !['none','auto'].includes(String(props.presentationPointerEvents))) throw Error('放映点击穿透设置无效');
      if (
        props.mediaControls !== undefined &&
        !['hover', 'always'].includes(String(props.mediaControls))
      )
        throw Error('媒体控制栏设置无效');
      if (props.controlStyle !== undefined)
        validateAppearance({
          version: 1,
          parts: {
            control: {
              x: 0,
              y: 0,
              width: 100,
              height: 100,
              ...record(props.controlStyle, '控件样式'),
            },
          },
        });
      if (props.appearanceSkin !== undefined) validateAppearance({ version: 1, parts: { skin: props.appearanceSkin } });
      if (props.componentAppearance !== undefined) validateAppearance(props.componentAppearance);
      if (props.componentTextStyles !== undefined) {
        const styles = record(props.componentTextStyles, '组件文字样式');
        if (Object.keys(styles).length > 256) throw Error('组件文字样式过多');
        for (const style of Object.values(styles)) validateComponentTextStyle(style);
      }
      string(props.fontFamily, '字体', 128);
      if (!validFontFamily(props.fontFamily)) throw Error('字体名称包含无效字符');
      for (const key of ['bold', 'italic', 'underline']) boolean(props[key], key);
      if (!['left', 'center', 'right'].includes(String(props.align))) throw Error('文字对齐值无效');
      if (e.type === 'text' && (typeof props.text !== 'string' || props.text.length > 2000000))
        throw Error('文字内容无效或过长');
      if (props.paragraphs !== undefined) {
        if (
          e.type !== 'text' ||
          !Array.isArray(props.paragraphs) ||
          !props.paragraphs.length ||
          props.paragraphs.length > 10000
        )
          throw Error('段落列表无效');
        for (const raw of props.paragraphs) {
          const p = record(raw, '段落');
          if (typeof p.text !== 'string') throw Error('段落文字无效');
          number(p.lineHeight, '段落行距', 1, 3);
          number(p.before, '段前间距', 0, 120);
          number(p.after, '段后间距', 0, 120);
          number(p.level, '列表级别', 0, 2);
          if (!Number.isInteger(p.level) || !['none', 'bullet', 'number'].includes(String(p.list)))
            throw Error('列表格式无效');
          if (p.fontSize !== undefined) number(p.fontSize, '段落字号', 8, 240);
          if (p.runs !== undefined) {
            if (Number((value as Project).schemaVersion) < 6)
              throw Error('局部文字样式需要工程格式6');
            if (!Array.isArray(p.runs) || p.runs.length > 10000)
              throw Error('局部文字样式数量无效');
            let end = 0;
            for (const rawRun of p.runs) {
              const r = record(rawRun, '局部文字样式');
              number(r.start, '文字起点', end, p.text.length);
              number(r.end, '文字终点', Number(r.start) + 1, p.text.length);
              if (!Number.isInteger(r.start) || !Number.isInteger(r.end))
                throw Error('文字范围必须是整数');
              end = Number(r.end);
              const s = record(r.style, '文字样式');
              for (const key of Object.keys(s))
                if (
                  !['fontFamily', 'fontSize', 'color', 'bold', 'italic', 'underline'].includes(key)
                )
                  throw Error('不支持的局部文字样式');
              if (s.fontSize !== undefined) number(s.fontSize, '局部字号', 8, 240);
              if (
                s.fontFamily !== undefined &&
                (typeof s.fontFamily !== 'string' || !validFontFamily(s.fontFamily))
              )
                throw Error('局部字体名称无效');
              if (
                s.color !== undefined &&
                (typeof s.color !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(s.color))
              )
                throw Error('局部颜色无效');
              for (const key of ['bold', 'italic', 'underline'])
                if (s[key] !== undefined) boolean(s[key], key);
            }
          }
        }
        if (props.paragraphs.map((p) => p.text).join('\n') !== props.text)
          throw Error('段落与纯文本内容不一致');
      }
      if (e.type === 'audio' || e.type === 'video') {
        const r = parseDataURL(props.src);
        if (
          !r.mimeType.startsWith(e.type + '/') ||
          ![
            'audio/mpeg',
            'audio/wav',
            'audio/ogg',
            'audio/webm',
            'video/mp4',
            'video/webm',
          ].includes(r.mimeType)
        )
          throw Error('媒体类型与资源不符');
        if (props.assetId !== undefined) string(props.assetId, '媒体资源 id');
      }
      if (e.type === 'image') {
        if (props.fit !== undefined && !['stretch', 'contain', 'cover'].includes(String(props.fit)))
          throw Error('图片适应模式无效');
        if (props.imageEffects !== undefined) validateImageEffects(props.imageEffects);
        if (props.sourceWidth !== undefined) number(props.sourceWidth, '原图宽度', 1, 100000);
        if (props.sourceHeight !== undefined) number(props.sourceHeight, '原图高度', 1, 100000);
        if (props.crop !== undefined) {
          const c = record(props.crop, '裁剪区域');
          number(c.x, '裁剪 X', 0, 1);
          number(c.y, '裁剪 Y', 0, 1);
          number(c.width, '裁剪宽度', 0.000001, 1);
          number(c.height, '裁剪高度', 0.000001, 1);
          if (
            (c.x as number) + (c.width as number) > 1.00000001 ||
            (c.y as number) + (c.height as number) > 1.00000001
          )
            throw Error('裁剪区域超出原图');
          if (props.sourceWidth === undefined || props.sourceHeight === undefined)
            throw Error('裁剪缺少原图尺寸');
        }
        validateResource(props.src, true);
        if (props.assetId !== undefined) string(props.assetId, '图片资源 id');
      }
    }
  }
  const assets = record(p.assets, '资源列表');
  if (Object.keys(assets).length > LIMITS.entries - 2) throw Error('资源数量过多');
  for (const [id, data] of Object.entries(assets)) {
    safeKey(id);
    validateResource(data);
  }
  validateHostDataProject(p as unknown as Project);
  if (p.assetNames !== undefined) {
    for (const [id, name] of Object.entries(record(p.assetNames, '素材名称'))) {
      safeKey(id);
      string(name, '素材名称', 100);
    }
  }
  if (p.fonts !== undefined) {
    if (!Array.isArray(p.fonts) || p.fonts.length > 256) throw Error('嵌入字体数量无效');
    const families = new Set<string>();
    for (const value of p.fonts) {
      const f = record(value, '嵌入字体');
      string(f.family, '字体名称', 128);
      if (f.weight !== undefined && ![400, 700].includes(f.weight as number))
        throw Error('字体字重无效');
      if (f.style !== undefined && !['normal', 'italic'].includes(String(f.style)))
        throw Error('字体字形无效');
      const faceKey = JSON.stringify([f.family, f.weight ?? 400, f.style ?? 'normal']);
      if (!validFontFamily(f.family) || families.has(faceKey)) throw Error('字体名称无效或重复');
      families.add(faceKey);
      string(f.assetId, '字体资源');
      if (
        !['font/woff', 'font/woff2', 'font/ttf', 'font/otf'].includes(
          parseDataURL(assets[f.assetId]).mimeType,
        )
      )
        throw Error('字体资源类型无效');
    }
  }
  if (p.assetMetadata !== undefined) {
    const metadata = record(p.assetMetadata, '资源元数据');
    for (const [id, raw] of Object.entries(metadata)) {
      safeKey(id);
      const info = record(raw, '资源元数据');
      safeAssetPath(info.path);
    }
  }
}
// Validation-only callers need no decoded bytes. Cache successful immutable strings,
// not mutable project objects or byte buffers; changed content is always checked again.
const validatedDataURLs = new Map<string, boolean>();
const validationCacheEntries = 1024;
let validatedDataURLChars = 0;
const validationCacheLimit = 256 * 1024 * 1024; // Cache immutable resource references, avoiding repeated large HTML/audio decoding on every keystroke.
export function validateDataURL(value: unknown, imageOnly = false): void {
  if (typeof value === 'string' && validatedDataURLs.has(value)) {
    const checkedImage = validatedDataURLs.get(value)!;
    if (!imageOnly || checkedImage) {
      // Keep frequently reused HTML/media alive while visiting many small images.
      validatedDataURLs.delete(value);
      validatedDataURLs.set(value, checkedImage);
      return;
    }
  }
  parseDataURL(value, imageOnly);
  const source = value as string;
  if (source.length > validationCacheLimit) return;
  if (validatedDataURLs.has(source)) {
    validatedDataURLs.set(source, imageOnly);
    return;
  }
  while (
    validatedDataURLs.size >= validationCacheEntries ||
    validatedDataURLChars + source.length > validationCacheLimit
  ) {
    const oldest = validatedDataURLs.keys().next().value!;
    validatedDataURLChars -= oldest.length;
    validatedDataURLs.delete(oldest);
  }
  validatedDataURLs.set(source, imageOnly);
  validatedDataURLChars += source.length;
}
export function parseDataURL(
  value: unknown,
  imageOnly = false,
): { mimeType: string; bytes: Uint8Array } {
  if (typeof value !== 'string') throw Error('资源必须内嵌，不能引用磁盘或网络路径');
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) throw Error('资源编码无效');
  const mimeType = match[1];
  const limit = /^(?:audio\/|video\/|text\/html$|application\/(?:gzip|x\.scratch\.sb[23])$)/.test(mimeType)
    ? LIMITS.total
    : LIMITS.resource;
  if (match[2].length > Math.ceil(limit / 3) * 4)
    throw Error(
      /^(?:audio\/|video\/|text\/html$|application\/(?:gzip|x\.scratch\.sb[23])$)/.test(mimeType)
        ? '媒体超过工程资源总量上限1024 MB'
        : '图片或字体单项超过20 MB',
    );
  if (imageOnly && !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mimeType))
    throw Error('图片只支持内嵌 PNG/JPEG/WebP/GIF');
  let raw: string;
  try {
    raw = atob(match[2]);
  } catch {
    throw Error('资源 Base64 已损坏');
  }
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const signature = String.fromCharCode(...bytes.subarray(0, 4));
  if (mimeType.startsWith('font/')) {
    const expected: Record<string, string> = {
      'font/woff': 'wOFF',
      'font/woff2': 'wOF2',
      'font/otf': 'OTTO',
      'font/ttf': '\x00\x01\x00\x00',
    };
    if (!expected[mimeType] || signature !== expected[mimeType] || bytes.length < 12)
      throw Error('字体文件头损坏或类型不符');
  }
  if (
    mimeType === 'audio/wav' &&
    (signature !== 'RIFF' || String.fromCharCode(...bytes.subarray(8, 12)) !== 'WAVE')
  )
    throw Error('WAV 文件损坏');
  if (
    ['video/webm', 'audio/webm'].includes(mimeType) &&
    ![0x1a, 0x45, 0xdf, 0xa3].every((b, i) => bytes[i] === b)
  )
    throw Error('WebM 文件损坏');
  if (mimeType === 'video/mp4' && String.fromCharCode(...bytes.subarray(4, 8)) !== 'ftyp')
    throw Error('MP4 文件损坏');
  if (mimeType === 'audio/ogg' && signature !== 'OggS') throw Error('OGG 文件损坏');
  if (
    mimeType === 'audio/mpeg' &&
    !(signature.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 224) === 224))
  )
    throw Error('MP3 文件损坏');
  if (mimeType.startsWith('image/')) {
    const ascii = (start: number, end: number) =>
      String.fromCharCode(...bytes.subarray(start, end));
    const valid =
      mimeType === 'image/png'
        ? bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)
        : mimeType === 'image/jpeg'
          ? bytes.length >= 4 &&
            bytes[0] === 255 &&
            bytes[1] === 216 &&
            bytes.at(-2) === 255 &&
            bytes.at(-1) === 217
          : mimeType === 'image/webp'
            ? bytes.length >= 20 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
            : mimeType === 'image/gif'
              ? bytes.length >= 14 &&
                ['GIF87a', 'GIF89a'].includes(ascii(0, 6)) &&
                bytes.at(-1) === 59
              : !imageOnly;
    if (!valid) throw Error('图片资源内容与 MIME 不符或已损坏');
  }
  return { mimeType, bytes };
}
export function dataURL(bytes: Uint8Array, mimeType: string) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768)
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return `data:${mimeType};base64,${btoa(binary)}`;
}
export async function sha256(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', copy.buffer)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
