import { validateEditorSchema, editorValueErrors, editorAssetIds } from './editorSchema.js';
import {collectionSpec,validateCollection} from './collection.js';
import { componentDataKernel } from './data.js';
import { transportCapability } from '../network/transportProtocol.js';
import { validatePopup } from '../popup.js';
import { validateComponentAI } from './aiMetadata.js';
import { declaredAssetIds } from './resourceReferences.js';
import { validateAppearance } from '../componentAppearance.js';
import {
  assertProject,
  assertJson,
  record,
  string,
  number,
  validateDataURL,
} from '../projectValidation.js';
import { animationCore } from '../animationCore.js';
import { createProject, type Project, type CanvasElement } from '../model.js';
import {
  COMPONENT_LIMITS as L,
  bindingTypes,
  componentCapabilities,
  type ComponentDefinition,
  type Parameter,
  type Hotspot,
  type ComponentInstance,
} from './model.js';
const fail = (s: string): never => {
  throw Error('组件：' + s);
};
const id = (s: unknown) => {
  if (
    typeof s !== 'string' ||
    !/^[A-Za-z0-9_.-]{1,128}$/.test(s) ||
    ['__proto__', 'constructor', 'prototype'].includes(s)
  )
    fail('标识符无效');
};
const array = (v: unknown, max: number, label: string): unknown[] => {
  if (!Array.isArray(v) || v.length > max) fail(label + '数量无效');
  return v as unknown[];
};
const unique = (values: unknown[]) => {
  values.forEach(id);
  if (new Set(values).size !== values.length) fail('标识符重复');
};
export function validateParameter(
  p: Parameter,
  value: unknown,
  project?: Project,
  d?: ComponentDefinition,
) {
  switch (p.type) {
    case 'list':
    case 'dictionary':
      componentDataKernel().typed(p.type, value);
      break;
    case 'teachingWidget':
      validateWidget(value);
      for (const key of ['assetId', 'speechModelAssetId'] as const) {
        const resource = (value as TeachingWidget)[key];
        if (resource && project) validateDataURL(project.assets[resource]);
      }
      break;
    case 'panoramaTour':
      validateTour(value, project);
      break;
    case 'shortText':
    case 'longText':
      if (
        typeof value !== 'string' ||
        value.length > (p.maxLength ?? 10000) ||
        (p.required && !value.trim())
      )
        fail(p.label + '文字无效');
      break;
    case 'number':
      number(value, p.label, p.min ?? -100000, p.max ?? 100000);
      break;
    case 'boolean':
      if (typeof value !== 'boolean') fail(p.label + '需要布尔值');
      break;
    case 'color':
      if (typeof value !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(value))
        fail(p.label + '需要六位颜色');
      break;
    case 'enum':
      if (!p.options?.includes(value as string)) fail(p.label + '选项无效');
      break;
    case 'scratchProject':
    case 'media':
    case 'image':
      if (value === '' && !p.required) break;
      id(value);
      if (project) {
        const src = project.assets[value as string];
        if (!src) fail(p.label + '缺失素材');
        if(p.type==='scratchProject' && !/^data:application\/x\.scratch\.sb[23];base64,UEs/.test(src)) fail('需要Scratch工程文件');
        if (p.type === 'media' && !/^data:(image|video|audio)\//.test(src))
          fail(p.label + '需要图片、音频或视频');
        validateDataURL(src, p.type === 'image');
      }
      break;
    case 'slideTarget':
      if (value === '' && !p.required) break;
      id(value);
      if (project && !project.slides.some((s) => s.id === value)) fail(p.label + '目标页面不存在');
      break;
    case 'animationRef':
      if (value === '' && !p.required) break;
      id(value);
      if (d && !d.elements.some((e) => e.animations?.some((a) => a.id === value)))
        fail(p.label + '动画不存在');
      break;
    case 'hotspotList': {
      const rows = array(value, L.hotspots, '热点') as Hotspot[];
      unique(rows.map((h) => h.id));
      for (const h of rows) {
        if (h.popup) validatePopup(h.popup);
        number(h.x, '热点 x', 0, 1);
        number(h.y, '热点 y', 0, 1);
        string(h.label, '热点标题', 200);
        if (typeof h.text !== 'string' || h.text.length > 10000) fail('热点说明无效');
        if (!['show', 'navigateSlide', 'showMedia', 'showPage'].includes(h.action))
          fail('未知热点动作');
        if (h.action === 'showMedia') {
          id(h.assetId);
          if (project && !/^data:(image|audio|video)\//.test(project.assets[h.assetId!] ?? ''))
            fail('热点媒体资源无效');
        }
        if (h.action === 'navigateSlide' || h.action === 'showPage') {
          id(h.targetSlideId);
          if (project && !project.slides.some((s) => s.id === h.targetSlideId))
            fail('热点目标页不存在');
        }
      }
      break;
    }
    default:
      fail('未知参数类型');
  }
}
export function validateDefinition(
  input: unknown,
  project?: Project,
  depth = 0,
): asserts input is ComponentDefinition {
  if (depth > 1) fail('组件最多支持一层封闭嵌套');
  assertJson(input);
  const d = record(input, '组件') as unknown as ComponentDefinition;
  if (d.ai !== undefined) validateComponentAI(d.ai);
  if (d.defaultAppearance !== undefined) validateAppearance(d.defaultAppearance);
  if (d.componentSchemaVersion !== '1.0.0') fail('不支持定义版本 ' + d.componentSchemaVersion);
  id(d.componentId);
  if (!/^\d+\.\d+\.\d+$/.test(d.componentVersion)) fail('组件版本无效');
  if (!['composite', 'built-in-reference'].includes(d.componentKind)) fail('类型不受支持');
  string(d.name, '组件名称', 120);
  if (typeof d.description !== 'string' || d.description.length > 4000) fail('说明无效');
  array(d.tags, 32, '标签').forEach((t) => string(t, '标签', 60));
  record(d.size, '尺寸');
  number(d.size.width, '组件宽', 1, 10000);
  number(d.size.height, '组件高', 1, 10000);
  array(d.elements, L.elements, '内部对象');
  unique(d.elements.map((e) => e.id));
  for (const e of d.elements) {
    if (
      !['text', 'image', 'rectangle', 'ellipse', 'line', 'arrow', 'component', 'teaching'].includes(
        e.type,
      )
    )
      fail('暂不支持此内部对象类型 ' + e.type);
    if (e.type === 'component') {
      const i = instanceData(e);
      if (i?.version !== '1.0.0') fail('嵌套实例版本无效');
      const child = d.definitions?.[i.definitionId];
      if (!child) fail('嵌套定义依赖缺失');
      validateDefinition(child, project, depth + 1);
      parameters(child, i.overrides, project);
    }
    for (const k of ['x', 'y', 'rotation'] as const) number(e[k], k, -100000, 100000);
    number(e.width, '宽', 1, 10000);
    number(e.height, '高', 1, 10000);
    number(e.opacity, '透明度', 0, 1);
    if (typeof e.visible !== 'boolean' || typeof e.locked !== 'boolean')
      fail('对象显示/锁定值无效');
    record(e.props, '对象属性');
    if (
      (e.action?.type && e.action.type !== 'none') ||
      (e.groupAction?.type && e.groupAction.type !== 'none')
    )
      fail('请将对象动作转换为组件交互');
    if (e.props.src !== undefined) fail('组件图片必须使用资源引用');
    if (e.type === 'image' && e.props.assetId) {
      id(e.props.assetId);
      if (project) validateDataURL(project.assets[e.props.assetId], true);
    }
    for (const a of e.animations ?? []) {
      animationCore.validate(a);
      if (a.targetId !== e.id) fail('动画目标不匹配');
    }
  }
  const check = createProject();
  if (d.elements.some((e) => e.type === 'teaching')) {
    check.schemaVersion = 13;
    if (!d.requiredCapabilities?.includes('teaching.v1')) fail('缺失教学运行时能力声明');
  }
  const placeholder =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  check.assets = Object.fromEntries(
    [...declaredAssetIds(d.elements)].map((id) => [
      id,
      project?.assets[id] ?? (!project ? placeholder : ''),
    ]),
  );
  check.slides[0].elements = d.elements.map((e, i) => {
    const copy = structuredClone(e);
    copy.zIndex = i;
    if (copy.type === 'image') {
      copy.props.src =
        project?.assets[copy.props.assetId!] ??
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    }
    return copy;
  });
  assertProject(check);
  const animations = d.elements.flatMap((e) => e.animations ?? []);
  unique(animations.map((a) => a.id));
  array(d.parameters, L.parameters, '参数');
  unique(d.parameters.map((p) => p.key));
  for (const p of d.parameters) {
    string(p.label, '参数名', 120);
    if (p.maxLength !== undefined) number(p.maxLength, '字数限制', 1, 10000);
    if (p.min !== undefined) number(p.min, '最小值', -100000, 100000);
    if (p.max !== undefined) number(p.max, '最大值', p.min ?? -100000, 100000);
    if (p.step !== undefined) number(p.step, '步长', 0.000001, 100000);
    if (p.options) array(p.options, 100, '参数 '+p.key+' 的 options').forEach((v, i) => { if (typeof v !== 'string') fail('parameters['+p.key+'].options['+i+'] 必须是字符串；仅 editor 的 select.options 使用 {value,label}'); string(v, '参数 '+p.key+' 的选项 '+i, 200); });
    validateParameter(
      p,
      p.default,
      ['slideTarget', 'hotspotList'].includes(p.type) ? undefined : project,
      d,
    );
  }
  validateEditorSchema(d);
  if (project) for (const id of editorAssetIds(d.editor, Object.fromEntries(d.parameters.map(p => [p.key,p.default])))) if (!/^data:(image|audio|video)\//.test(project.assets[id] ?? '') && !(d.parameters.some(p=>p.type==='scratchProject'&&p.default===id)&&/^data:application\/x\.scratch\.sb[23];base64,UEs/.test(project.assets[id]??''))) fail('编辑面板默认素材不存在或类型无效：'+id);
  const target = (elementId: string, path: string) => {
    const e = d.elements.find((e) => e.id === elementId);
    if (!e || !Object.hasOwn(bindingTypes, path)) fail('绑定目标或路径无效');
    return e!;
  };
  array(d.bindings, 1024, '绑定');
  for (const b of d.bindings) {
    const p = d.parameters.find((p) => p.key === b.parameter);
    const e = target(b.target.elementId, b.target.path);
    if (!p || !bindingTypes[b.target.path].includes(p.type))
      fail(`参数绑定类型不匹配：${b.parameter}（${p?.type ?? '参数不存在'}）→ ${b.target.elementId}.${b.target.path}；允许类型：${bindingTypes[b.target.path].join('、')}${p && ['list','dictionary'].includes(p.type) && b.target.path === 'props.text' ? '。列表/字典显示为文字请使用dataBindings的value:{parameter:参数名}' : ''}`);
    if (
      (b.target.path === 'props.teachingWidget' && e.type !== 'teaching') ||
      (b.target.path === 'props.text' && e.type !== 'text') ||
      (b.target.path === 'props.assetId' && e.type !== 'image')
    )
      fail('绑定对象类型不匹配');
  }
  array(d.states, L.states, '状态');
  unique(d.states.map((s) => s.id));
  for (const s of d.states) {
    array(s.overrides, 1024, '状态覆盖');
    for (const o of s.overrides) {
      if (!['visible', 'props.fill', 'props.color'].includes(o.path))
        fail('当前状态只支持可见性、填充色和文字颜色');
      target(o.elementId, o.path);
      const type = bindingTypes[o.path][0];
      validateParameter(
        { key: 'state', label: '状态', type, default: o.value },
        o.value,
        project,
        d,
      );
    }
  }
  if (d.initialState && !d.states.some((s) => s.id === d.initialState)) fail('初始状态不存在');
  if (d.timers !== undefined) {
    array(d.timers, 8, '倒计时');
    unique(d.timers.map((t) => t.id));
    if (!d.requiredCapabilities?.includes('timer.v1')) fail('倒计时须声明timer.v1');
    const occupied = new Set<string>();
    for (const t of d.timers) {
      if (
        !t ||
        t.version !== 1 ||
        Object.keys(t).some(
          (k) =>
            ![
              'version',
              'id',
              'durationParameter',
              'displayElementId',
              'inputElementId',
              'completionElementId',
            ].includes(k),
        )
      )
        fail('倒计时结构或版本无效');
      const param = d.parameters.find((p) => p.key === t.durationParameter);
      if (!Number.isInteger(param?.default)) fail('倒计时默认秒数须为整数');
      if (
        !param ||
        param.type !== 'number' ||
        param.min === undefined ||
        param.min < 1 ||
        param.max === undefined ||
        param.max > 86400
      )
        fail('倒计时时长须为范围1..86400秒的number参数');
      for (const key of ['displayElementId', 'inputElementId', 'completionElementId'] as const) {
        const eid = t[key];
        if (key === 'displayElementId' || eid !== undefined) {
          id(eid);
          const e = d.elements.find((e) => e.id === eid);
          if (!e || e.type !== 'text' || occupied.has(eid!)) fail('倒计时部件须为独立文字对象');
          occupied.add(eid!);
        }
      }
    }
  }
  array(d.interactions, L.interactions, '交互');
  unique(d.interactions.map((i) => i.id));
  for (const rule of d.interactions) {
    if (
      ![
        'click',
        'networkEvent',
        'init',
        'dblclick',
        'pointerenter',
        'pointerleave',
        'timerTick',
        'timerThreshold',
        'timerComplete',
        'timerStart',
        'timerPause',
        'timerReset',
      ].includes(rule.source.event) ||
      !d.elements.some((e) => e.id === rule.source.elementId)
    )
      fail('事件源无效');
    if (rule.source.event === 'networkEvent') {
      if (!/^(activity|group|file|stream|rtc|events)\.[a-z]+$/.test(rule.source.networkType ?? ''))
        fail('联网事件名称无效');
      const cap = /^(activity|group)\./.test(rule.source.networkType!)
        ? 'network.activities.v1'
        : rule.source.networkType!.startsWith('rtc.')
          ? 'network.rtc.v1'
          : rule.source.networkType!.startsWith('stream.')
            ? 'network.streams.v1'
            : 'network.files.v1';
      if (!d.requiredCapabilities?.includes(cap)) fail('未声明联网事件能力');
      if (
        rule.source.eventVariable &&
        !d.variables?.some((v) => v.name === rule.source.eventVariable && v.type === 'dictionary')
      )
        fail('联网事件需要字典变量');
    }
    if (rule.source.event.startsWith('timer')) {
      if (
        !d.requiredCapabilities?.includes('timer.events.v1') ||
        !d.timers?.some((t) => t.id === rule.source.timerId)
      )
        fail('计时事件需要timer.events.v1及有效timerId');
      if (
        rule.source.remainingAtLeast !== undefined &&
        (!Number.isInteger(rule.source.remainingAtLeast) ||
          rule.source.remainingAtLeast < 0 ||
          rule.source.remainingAtLeast > 86400 ||
          (rule.source.remainingAtMost !== undefined &&
            rule.source.remainingAtLeast > rule.source.remainingAtMost))
      )
        fail('计时范围无效');
      if (
        rule.source.remainingAtMost !== undefined &&
        (!Number.isInteger(rule.source.remainingAtMost) ||
          rule.source.remainingAtMost < 0 ||
          rule.source.remainingAtMost > 86400)
      )
        fail('计时范围无效');
      if (
        rule.source.event === 'timerThreshold' &&
        (!Number.isInteger(rule.source.remainingSeconds) ||
          rule.source.remainingSeconds! < 0 ||
          rule.source.remainingSeconds! > 86400)
      )
        fail('计时阈值无效');
    }
    array(rule.actions, L.actions, '动作');
    for (const [i, a] of rule.actions.entries()) {
      if (a.type === 'playSequence') id(a.sequenceId);
      if (a.type === 'networkRequest') {
        if (!d.requiredCapabilities?.includes(transportCapability(a.operation)))
          fail('未声明联网操作能力');
        if (
          a.resultVariable &&
          !d.variables?.some((v) => v.name === a.resultVariable && v.type === 'dictionary')
        )
          fail('联网结果需要字典变量');
      }
      if (!componentCapabilities.includes('actions.' + a.type)) fail('动作不受支持');
      if ('targetElementId' in a && !d.elements.some((e) => e.id === a.targetElementId))
        fail('动作目标不存在');
      if ('timerId' in a && !d.timers?.some((t) => t.id === a.timerId))
        fail('倒计时动作目标不存在');
      if (a.type === 'showMedia' || a.type === 'showPage') {
        if (a.popup) validatePopup(a.popup);
        if (a.parameter !== undefined) {
          const fixed = a.type === 'showMedia' ? a.assetId : a.targetSlideId;
          if (fixed !== undefined) fail('弹窗动作只能指定parameter或固定目标，不能同时指定');
          id(a.parameter);
          const p = d.parameters.find(p => p.key === a.parameter);
          if (!p || !(a.type === 'showMedia' ? ['image','media'] : ['slideTarget']).includes(p.type)) fail('弹窗动作参数不存在或类型不匹配：'+a.parameter);
        } else if (a.type === 'showMedia') {
          id(a.assetId);
          if (project && !/^data:(image|audio|video)\//.test(project.assets[a.assetId!] ?? ''))
            fail('弹窗媒体资源无效');
        } else id(a.targetSlideId);
      }
      if (a.type === 'playAudio' || a.type === 'beep') {
        if (!d.requiredCapabilities?.includes('audio.v1')) fail('音频动作需要audio.v1');
        if (a.volume !== undefined && (!Number.isFinite(a.volume) || a.volume < 0 || a.volume > 1))
          fail('音量无效');
        if (
          a.type === 'playAudio' &&
          project &&
          !/^data:audio\//.test(project.assets[a.assetId] ?? '')
        )
          fail('音频资源无效');
        if (
          a.type === 'beep' &&
          ((a.frequency !== undefined &&
            (!Number.isFinite(a.frequency) || a.frequency < 20 || a.frequency > 20000)) ||
            (a.duration !== undefined &&
              (!Number.isFinite(a.duration) || a.duration < 10 || a.duration > 5000)))
        )
          fail('提示音参数无效');
      }
      if (a.type === 'setState' && !d.states.some((s) => s.id === a.stateId)) fail('状态不存在');
      if (
        a.type === 'toggleState' &&
        (!Array.isArray(a.states) ||
          a.states.length !== 2 ||
          a.states[0] === a.states[1] ||
          a.states.some((id) => !d.states.some((s) => s.id === id)))
      )
        fail('切换状态无效');
      if (a.type === 'navigateSlide') {
        if (rule.source.event === 'init' || i !== rule.actions.length - 1)
          fail('跳转只能是点击事件最后动作');
        if (a.parameter) {
          if (!d.parameters.some((p) => p.key === a.parameter && p.type === 'slideTarget'))
            fail('跳转参数无效');
        } else {
          id(a.targetSlideId);
        }
      }
      if (a.type === 'playAnimation') {
        if (a.parameter) {
          if (!d.parameters.some((p) => p.key === a.parameter && p.type === 'animationRef'))
            fail('动画参数无效');
        } else if (!animations.some((x) => x.id === a.animationId)) fail('动画不存在');
      }
    }
  }
  if (
    d.parameters.some((p) => p.type === 'teachingWidget') &&
    !d.requiredCapabilities?.includes('teaching.v1')
  )
    fail('未声明教学运行时能力');
  if (d.editorMediaTools !== undefined) {
    array(d.editorMediaTools, 8, '编辑阶段媒体工具');
    if (!d.requiredCapabilities?.includes('editor.media.v1'))
      fail('媒体工具需要声明editor.media.v1');
    const ids = new Set<string>();
    for (const tool of d.editorMediaTools) {
      if (
        !tool ||
        typeof tool.id !== 'string' ||
        !/^[a-zA-Z][\w.-]{0,63}$/.test(tool.id) ||
        ids.has(tool.id) ||
        typeof tool.label !== 'string' ||
        !tool.label.trim() ||
        tool.label.length > 60 ||
        !['probe', 'compress'].includes(tool.operation) ||
        Object.keys(tool).some((k) => !['id', 'label', 'operation'].includes(k))
      )
        fail('媒体工具声明无效');
      ids.add(tool.id);
    }
  }
  if (d.requiredCapabilities) {
    array(d.requiredCapabilities, 32, '能力');
    for (const c of d.requiredCapabilities)
      if (!componentCapabilities.includes(c)) fail('缺失能力 ' + c);
  }
  if (
    isPanorama(d) &&
    (d.elements.length ||
      d.parameters.length !== 1 ||
      d.parameters[0].type !== 'panoramaTour' ||
      d.parameters[0].key !== 'tour' ||
      !d.panorama ||
      Object.keys(d.panorama).length !== 2 ||
      (d.panorama as any).parameter !== 'tour' ||
      (d.panorama as any).runtimeVersion !== 1)
  )
    fail('全景适配器声明无效');
  if (!isPanorama(d) && (d.panorama || d.parameters.some((p) => p.type === 'panoramaTour')))
    fail('未声明全景运行时能力');
  if (
    d.hotspot &&
    (!d.elements.some((e) => e.id === d.hotspot!.imageElementId && e.type === 'image') ||
      !d.parameters.some((p) => p.key === d.hotspot!.parameter && p.type === 'hotspotList'))
  )
    fail('热点适配器配置无效');
  componentDataKernel().validate(d);
  validateCollection(d);
}
export function parameters(
  d: ComponentDefinition,
  overrides: Record<string, unknown>,
  project?: Project,
  strictTargets = false,
) {
  record(overrides, '参数覆盖');
  const values: Record<string, unknown> = {};
  const collection = collectionSpec(d);
  if(collection){
    if(overrides.allowSaveData!==undefined&&typeof overrides.allowSaveData!=='boolean')fail('允许保存数据须为布尔值');
    values.allowSaveData=overrides.allowSaveData===true;
  }
  for (const key of Object.keys(overrides))
    if (!(key==='allowSaveData'&&collection) && !d.parameters.some((p) => p.key === key)) fail('未知参数 ' + key);
  for (const p of d.parameters) {
    if(p.key==='allowSaveData'&&collection){if(p.type!=='boolean'||p.default!==false)fail('允许保存数据必须默认关闭');continue;}
    const v = Object.hasOwn(overrides, p.key) ? overrides[p.key] : p.default;
    validateParameter(
      p,
      v,
      !strictTargets && ['slideTarget', 'hotspotList'].includes(p.type) ? undefined : project,
      d,
    );
    values[p.key] = structuredClone(v);
    if (p.type === 'panoramaTour') validateTour(v, project, strictTargets);
  }
  for (const t of d.timers ?? [])
    if (
      !Number.isInteger(values[t.durationParameter]) ||
      Number(values[t.durationParameter]) < 1 ||
      Number(values[t.durationParameter]) > 86400
    )
      fail('倒计时秒数必须为1..86400的整数');
  if (d.editor) {
    const errors = editorValueErrors(d.editor, values);
    if (errors.length) fail(errors[0]);
    if (project) for (const id of editorAssetIds(d.editor, values)) if (!/^data:(image|audio|video)\//.test(project.assets[id] ?? '') && !(d.parameters.some(p=>p.type==='scratchProject'&&values[p.key]===id)&&/^data:application\/x\.scratch\.sb[23];base64,UEs/.test(project.assets[id]??''))) fail('编辑面板引用的素材不存在：'+id);
  }
  return values;
}
export function instanceData(e: CanvasElement): ComponentInstance {
  return e.props.component as ComponentInstance;
}
import { validateTour, isPanorama } from '../panorama/model.js';

import { validateWidget, type TeachingWidget } from '../teaching/widgets.js';
