import { withProjectionParts } from '../network/projectionAppearance.js';
import { editorAssetIds } from './editorSchema.js';
import { withAIChatStyles } from '../network/aiChatStyles.js';
import { componentDataKernel } from './data.js';
import { collectionSpec } from './collection.js';
import { declaredAssetIds } from './resourceReferences.js';
import { applyComponentAppearance } from '../componentAppearance.js';
import { assertProject } from '../projectValidation.js';
import { createElement, createProject, type CanvasElement, type Project } from '../model.js';
import { definitionKey, type ComponentDefinition, type ComponentInstance } from './model.js';
import { parameters, instanceData, validateDefinition } from './validation.js';
export function definitions(p: Project): Record<string, ComponentDefinition> {
  return (p.componentDefinitions ?? {}) as Record<string, ComponentDefinition>;
}
export function definitionFor(p: Project, e: CanvasElement) {
  const i = instanceData(e);
  if (!i || i.version !== '1.0.0') throw Error('未知组件实例版本，原始数据保留');
  const d = definitions(p)[i.definitionId];
  if (!d) throw Error('缺失组件定义');
  const collection = collectionSpec(d);
  if (collection)
    return {
      ...d,
      collection,
      parameters: d.parameters.some((p) => p.key === 'allowSaveData')
        ? d.parameters
        : [
            ...d.parameters,
            {
              key: 'allowSaveData',
              label: '允许保存数据',
              type: 'boolean' as const,
              default: false,
            },
          ],
    };
  return withProjectionParts(d);
}
export function setPath(e: CanvasElement, path: string, value: unknown) {
  if (path === 'props.appearanceSkin.media.assetId' || path === 'props.appearanceSkin.media.fit') {
    const skin = e.props.appearanceSkin ?? { x: 0, y: 0, width: 100, height: 100 };
    const media = { assetId: '', opacity: 1, fit: 'cover' as const, ...skin.media };
    if (path.endsWith('.assetId')) media.assetId = String(value);
    else media.fit = value as typeof media.fit;
    e.props.appearanceSkin = { ...skin, media: media.assetId ? media : null };
    return;
  }
  if (path.startsWith('props.')) {
    e.props[path.slice(6)] = structuredClone(value);
    if (path === 'props.text') delete e.props.paragraphs;
  } else (e as unknown as Record<string, unknown>)[path] = structuredClone(value);
}
export function resolveComponent(
  p: Project,
  instance: CanvasElement,
  stateId?: string,
  strictTargets = false,
) {
  const baseDefinition = definitionFor(p, instance);
  const appearance = instance.props.componentAppearance ?? baseDefinition.defaultAppearance;
  const d = appearance?.size ? { ...baseDefinition, size: appearance.size } : baseDefinition;
  validateDefinition(d, p);
  const values = parameters(d, instanceData(instance).overrides, p, strictTargets),
    elements = structuredClone(d.elements);
  if (strictTargets)
    for (const r of d.interactions)
      for (const a of r.actions)
        if (a.type === 'navigateSlide') {
          const id = a.parameter ? values[a.parameter] : a.targetSlideId;
          if (!p.slides.some((s) => s.id === id))
            throw Error('组件跳转页面不存在，请在参数面板重新选择目标');
        }
  for (const b of d.bindings)
    setPath(
      elements.find((e) => e.id === b.target.elementId)!,
      b.target.path,
      values[b.parameter],
    );
  for (const o of d.states.find((s) => s.id === (stateId ?? d.initialState))?.overrides ?? [])
    setPath(
      elements.find((e) => e.id === o.elementId)!,
      o.path,
      o.value,
    );
  for (const t of d.timers ?? []) {
    const seconds = Math.ceil(Number(values[t.durationParameter]));
    const display = elements.find((e) => e.id === t.displayElementId)!;
    setPath(
      display,
      'props.text',
      String(Math.floor(seconds / 60)).padStart(2, '0') +
        ':' +
        String(seconds % 60).padStart(2, '0'),
    );
    if (t.inputElementId)
      setPath(
        elements.find((e) => e.id === t.inputElementId)!,
        'props.text',
        String(seconds),
      );
  }
  for (const e of elements) {
    const style = instance.props.componentTextStyles?.[e.id];
    if (e.type === 'text' && style) {
      Object.assign(e.props, style);
      if (e.props.paragraphs)
        e.props.paragraphs = e.props.paragraphs.map((p) => ({
          ...p,
          fontSize: style.fontSize ?? p.fontSize,
          runs: p.runs?.map((r) => ({ ...r, style: { ...r.style, ...style } })),
        }));
    }
  }
  applyComponentAppearance(
    elements,
    instance.props.componentAppearance ?? d.defaultAppearance,
    d.size,
  );
  // Parameter media remains replaceable after applying the visual editor's layout.
  for (const b of d.bindings.filter((b) => b.target.path.startsWith('props.appearanceSkin.media.')))
    setPath(
      elements.find((e) => e.id === b.target.elementId)!,
      b.target.path,
      values[b.parameter],
    );
  if (d.dataBindings?.length) {
    const slide = p.slides.find((s) => s.elements.some((e) => e.id === instance.id));
    const initial = componentDataKernel().create(d, values, (name) => {
      const dot = name.indexOf('.');
      const definitions = name.slice(0, dot) === 'global' ? p.variables : slide?.variables;
      return definitions?.find((v) => v.name === name.slice(dot + 1))?.initial;
    });
    for (const b of d.dataBindings) {
      const value = componentDataKernel().bindingValue(b.path, initial.evaluate(b.value));
      setPath(
        elements.find((e) => e.id === b.elementId)!,
        b.path,
        b.path === 'props.text'
          ? typeof value === 'object'
            ? JSON.stringify(value)
            : String(value)
          : value,
      );
    }
  }
  // Only resources explicitly selected in the component editor enter its local HTML bridge.
  for (const e of elements) {
    const widget = e.props.teachingWidget;
    if (widget?.kind === 'web')
      widget.assetReferences = [
        ...new Set([...(widget.assetReferences ?? []), ...editorAssetIds(d.editor, values)]),
      ];
  }
  for (const e of elements)
    if (e.type === 'image' && e.props.assetId) e.props.src = p.assets[e.props.assetId];
  const check = {
    ...createProject(),
    schemaVersion: 13 as const,
    assets: Object.fromEntries(
      [...declaredAssetIds(elements)].filter((id) => p.assets[id]).map((id) => [id, p.assets[id]]),
    ),
    slides: [
      {
        id: 'component-check-' + instance.id,
        name: '组件校验',
        background: '#ffffff',
        // Computed progress bars may have zero extent. The data kernel validated
        // their nonnegative value; use a positive validation-only geometry while
        // retaining the exact zero in the returned rendering elements.
        elements: elements.map((e, zIndex) => ({ ...e, zIndex, width:e.width===0?0.001:e.width, height:e.height===0?0.001:e.height })),
      },
    ],
  };
  assertProject(check);
  return { definition: d, elements, values };
}
export function instantiate(
  p: Project,
  d: ComponentDefinition,
  overrides: Record<string, unknown> = {},
  assets: Record<string, string> = {},
) {
  d = withAIChatStyles(d);
  const next = structuredClone(p);
  next.schemaVersion = Math.max(
    d.requiredCapabilities?.includes('teaching.v1') ? 13 : 4,
    next.schemaVersion,
  ) as Project['schemaVersion'];
  for (const [id, src] of Object.entries(assets)) {
    if (next.assets[id] && next.assets[id] !== src) throw Error('资源 ID 冲突');
    next.assets[id] = src;
  }
  validateDefinition(d, next);
  parameters(d, overrides, next);
  const key = definitionKey(d),
    all = definitions(next);
  if (all[key] && JSON.stringify(all[key]) !== JSON.stringify(d))
    throw Error('同 ID 同版本组件内容冲突，请另存副本');
  for (const [id, child] of Object.entries(d.definitions ?? {})) {
    if (all[id] && JSON.stringify(all[id]) !== JSON.stringify(child)) throw Error('嵌套定义冲突');
  }
  next.componentDefinitions = {
    ...all,
    ...structuredClone(d.definitions ?? {}),
    [key]: structuredClone(d),
  };
  const e = createElement('component', 0);
  e.width = d.size.width;
  e.height = d.size.height;
  e.name = d.name;
  e.props.component = {
    version: '1.0.0',
    definitionId: key,
    overrides: structuredClone(overrides),
  } satisfies ComponentInstance;
  return { project: next, element: e };
}
