import { dataClickActions, allEventActions } from './mediaEnd.js';
import {
  declaredAssetIds,
  definitionAssetIds,
  resourceParameterValues,
} from './components/resourceReferences.js';
import { validateDefinition } from './components/validation.js';
import { resolveComponent } from './components/resolve.js';
import type { ComponentDefinition } from './components/model.js';
import { projectFontFamilies } from './fontUsage.js';
import { usedFontFamilies, cssFontFamily } from './fontNames.js';
import { resourceLabel, objectLabel } from './displayNames.js';
import { createElement, KNOWN_ELEMENT_TYPES, type CanvasElement, type Project } from './model.js';
export type ResourceOperation =
  | {
      kind: 'import' | 'insert';
      src: string;
      name: string;
      width?: number;
      height?: number;
      family?: string;
      slideId?: string;
    }
  | { kind: 'rename'; src: string; name: string }
  | { kind: 'replace'; src: string; replacement: string; width?: number; height?: number }
  | { kind: 'clean' };
export function resourceKind(src: string) {
  const mime = src.slice(5, src.indexOf(';'));
  return mime.startsWith('image/')
    ? 'image'
    : mime.startsWith('audio/')
      ? 'audio'
      : mime.startsWith('video/')
        ? 'video'
        : mime.startsWith('font/')
          ? 'font'
          : 'other';
}
export function fontCSS(p: Project, onlyUsed = true) {
  if (!p.fonts?.length) return '';
  const used = onlyUsed ? new Set(projectFontFamilies(p)) : undefined;
  return (p.fonts ?? [])
    .filter((f) => !used || used.has(f.family))
    .map(
      (f) =>
        `@font-face{font-family:${cssFontFamily(f.family)};src:url("${p.assets[f.assetId]}");font-weight:${f.weight ?? 400};font-style:${f.style ?? 'normal'};font-display:block;}`,
    )
    .join('');
}
/** Project definitions are instance dependencies, not a second component library. */
export function referencedComponentDefinitions(p: Project, clipboard: CanvasElement[] = []) {
  const all = (p.componentDefinitions ?? {}) as Record<string, ComponentDefinition>;
  const retained = new Set<string>();
  let uncertain = false;
  const visit = (elements: CanvasElement[], local = all) => {
    for (const e of elements) {
      if (!KNOWN_ELEMENT_TYPES.includes(e.type)) {
        uncertain = true;
        continue;
      }
      if (e.type !== 'component') continue;
      const instance = e.props.component as any;
      if (instance?.version !== '1.0.0' || typeof instance.definitionId !== 'string') {
        uncertain = true;
        continue;
      }
      const key = instance.definitionId;
      if (retained.has(key)) continue;
      retained.add(key);
      const definition = local[key] ?? all[key];
      if (!definition || !Array.isArray(definition.elements)) {
        uncertain = true;
        continue;
      }
      visit(definition.elements, { ...all, ...definition.definitions });
    }
  };
  visit([...p.slides.flatMap((s) => s.elements), ...clipboard]);
  return uncertain
    ? all
    : Object.fromEntries(Object.entries(all).filter(([id]) => retained.has(id)));
}
export function resourceInventory(p: Project, clipboard: CanvasElement[] = []) {
  const rows = new Map<
    string,
    {
      src: string;
      ids: string[];
      name: string;
      bytes: number;
      kind: string;
      refs: { slideId?: string; elementId?: string; label: string }[];
    }
  >();
  const add = (src: string, id?: string) => {
    let row = rows.get(src);
    if (!row) {
      const base = src.slice(src.indexOf(',') + 1);
      row = {
        src,
        ids: [],
        name: id
          ? resourceLabel(p, id)
          : `${({ image: '图片', audio: '音频', video: '视频', font: '字体' } as Record<string, string>)[resourceKind(src)] ?? '素材'} ${rows.size + 1}（旧工程未记录文件名）`,
        bytes:
          Math.floor((base.length * 3) / 4) -
          (base.endsWith('==') ? 2 : base.endsWith('=') ? 1 : 0),
        kind: resourceKind(src),
        refs: [],
      };
      rows.set(src, row);
    }
    if (id && !row.ids.includes(id)) row.ids.push(id);
    return row;
  };
  for (const [id, src] of Object.entries(p.assets)) add(src, id);
  let unknown =
    p.slides.some((s) => s.elements.some((e) => !KNOWN_ELEMENT_TYPES.includes(e.type))) ||
    clipboard.some((e) => !KNOWN_ELEMENT_TYPES.includes(e.type));
  const registerRefs = (value: unknown, label: string, slideId?: string, elementId?: string) => {
    const e = value as CanvasElement | undefined;
    const instance = e?.type === 'component' ? (e.props.component as any) : undefined;
    const definition = instance
      ? (p.componentDefinitions as Record<string, ComponentDefinition> | undefined)?.[
          instance.definitionId
        ]
      : undefined;
    if (definition)
      value = {
        ...e,
        props: {
          ...e!.props,
          component: {
            ...instance,
            overrides: resourceParameterValues(definition, instance.overrides ?? {}),
          },
        },
      };
    for (const id of declaredAssetIds(value))
      if (p.assets[id]) add(p.assets[id], id).refs.push({ label, slideId, elementId });
  };
  for (const d of Object.values(referencedComponentDefinitions(p, clipboard))) {
    try {
      validateDefinition(d, p);
      for (const f of p.fonts ?? [])
        if (usedFontFamilies(d).includes(f.family) && p.assets[f.assetId])
          add(p.assets[f.assetId], f.assetId).refs.push({ label: '组件定义字体 / ' + d.name });
      for (const id of definitionAssetIds(d))
        if (p.assets[id]) add(p.assets[id], id).refs.push({ label: '组件定义 / ' + d.name });
    } catch {
      unknown = true;
    }
  }
  for (const s of p.slides) {
    if (s.backgroundImage)
      add(p.assets[s.backgroundImage.assetId], s.backgroundImage.assetId).refs.push({
        slideId: s.id,
        label: `${s.name} / 背景`,
      });
    for (const e of s.elements) {
      registerRefs(e, `${s.name} / ${objectLabel(e, s.elements)}`, s.id, e.id);
      if (e.type === 'component')
        try {
          const r = resolveComponent(p, e);
          registerRefs(r.elements, `${s.name} / 组件内容`, s.id, e.id);
          registerRefs(
            resourceParameterValues(r.definition, r.values),
            `${s.name} / 组件参数`,
            s.id,
            e.id,
          );
          for (const param of r.definition.parameters)
            if (['image', 'media'].includes(param.type)) {
              const id = String(r.values[param.key] ?? '');
              if (p.assets[id])
                add(p.assets[id], id).refs.push({
                  label: `${s.name} / ${param.label}`,
                  slideId: s.id,
                  elementId: e.id,
                });
            }
        } catch {
          unknown = true;
        }

      for (const a of [...allEventActions(e), ...dataClickActions(e, p)])
        if (a.type === 'media' && p.assets[a.assetId])
          add(p.assets[a.assetId], a.assetId).refs.push({ label: '媒体结束弹窗' });
      const widgetId = e.props.teachingWidget?.assetId;
      const speechId = e.props.teachingWidget?.speechModelAssetId;
      if (speechId && p.assets[speechId])
        add(p.assets[speechId], speechId).refs.push({
          slideId: s.id,
          elementId: e.id,
          label: `${s.name} / 中文语音模型`,
        });
      if (widgetId && p.assets[widgetId])
        add(p.assets[widgetId], widgetId).refs.push({
          slideId: s.id,
          elementId: e.id,
          label: `${s.name} / ${e.name ?? '教学组件'}`,
        });
      if (['image', 'audio', 'video'].includes(e.type) && e.props.src)
        add(e.props.src, e.props.assetId).refs.push({
          slideId: s.id,
          elementId: e.id,
          label: `${s.name} / ${objectLabel(e, s.elements)}`,
        });
      for (const f of p.fonts ?? [])
        if (usedFontFamilies(e).includes(f.family))
          add(p.assets[f.assetId], f.assetId).refs.push({
            slideId: s.id,
            elementId: e.id,
            label: `${s.name} / 字体 ${f.family}`,
          });
    }
  }
  for (const e of clipboard) {
    registerRefs(e, '剪贴板');
    if (e.type === 'component')
      try {
        const r = resolveComponent(p, e);
        registerRefs(r.elements, '剪贴板组件');
        registerRefs(resourceParameterValues(r.definition, r.values), '剪贴板组件参数');
        for (const param of r.definition.parameters)
          if (['image', 'media'].includes(param.type)) {
            const id = String(r.values[param.key] ?? '');
            if (p.assets[id]) add(p.assets[id], id).refs.push({ label: '剪贴板组件参数' });
          }
      } catch {
        unknown = true;
      }
    if (
      e.props.teachingWidget?.speechModelAssetId &&
      p.assets[e.props.teachingWidget.speechModelAssetId]
    )
      add(
        p.assets[e.props.teachingWidget.speechModelAssetId],
        e.props.teachingWidget.speechModelAssetId,
      ).refs.push({ label: '剪贴板中文模型' });
    if (e.props.teachingWidget?.assetId && p.assets[e.props.teachingWidget.assetId])
      add(p.assets[e.props.teachingWidget.assetId], e.props.teachingWidget.assetId).refs.push({
        label: '剪贴板教学组件',
      });
    if (e.props.src) add(e.props.src, e.props.assetId).refs.push({ label: '剪贴板' });
    for (const f of p.fonts ?? [])
      if (usedFontFamilies(e).includes(f.family))
        add(p.assets[f.assetId], f.assetId).refs.push({ label: '剪贴板字体' });
  }
  if (unknown)
    for (const row of rows.values()) row.refs.push({ label: '未知对象保护：不能确定是否引用' });
  return [...rows.values()];
}
export function applyResource(
  input: Project,
  op: ResourceOperation,
  clipboard: CanvasElement[] = [],
): Project {
  const p = {
    ...input,
    componentDefinitions: input.componentDefinitions,
    assets: { ...input.assets },
    assetNames: { ...input.assetNames },
    assetMetadata: { ...input.assetMetadata },
    fonts: [...(input.fonts ?? [])],
    slides: input.slides,
  };
  const register = (src: string, name?: string) => {
    const id =
      Object.keys(p.assets).find((id) => p.assets[id] === src) ?? `asset-${crypto.randomUUID()}`;
    p.assets[id] = src;
    if (name) p.assetNames[id] = name.slice(0, 100);
    return id;
  };
  if (op.kind === 'clean') {
    // Drop unreachable definitions together with their resources, without mutating undo snapshots.
    p.componentDefinitions = referencedComponentDefinitions(p, clipboard);
    const used = new Set(
      resourceInventory(p, clipboard)
        .filter((r) => r.refs.length)
        .map((r) => r.src),
    );
    for (const [id, src] of Object.entries(p.assets))
      if (!used.has(src)) {
        delete p.assets[id];
        delete p.assetNames[id];
        delete p.assetMetadata[id];
      }
    p.fonts = p.fonts.filter((f) => p.assets[f.assetId]);
    return p;
  }
  if (op.kind === 'rename') {
    register(op.src, op.name);
    return p;
  }
  if (op.kind === 'replace') {
    for (const id of Object.keys(p.assets))
      if (p.assets[id] === op.src) {
        p.assets[id] = op.replacement;
        delete p.assetMetadata[id];
      }
    p.slides = p.slides.map((s) => ({
      ...s,
      elements: s.elements.map((e) =>
        e.props.src === op.src
          ? {
              ...e,
              props: {
                ...e.props,
                src: op.replacement,
                ...(e.type === 'image'
                  ? {
                      fit: 'contain' as const,
                      crop: undefined,
                      sourceWidth: op.width,
                      sourceHeight: op.height,
                    }
                  : {}),
              },
            }
          : e,
      ),
    }));
    return p;
  }
  const id = register(op.src, op.name),
    kind = resourceKind(op.src);
  if (kind === 'font' && op.family && !p.fonts.some((f) => f.assetId === id)) {
    let family = op.family;
    let suffix = 1;
    while (p.fonts.some((f) => f.family === family))
      family = op.family.slice(0, 80) + '-' + suffix++;
    p.fonts.push({ family, assetId: id });
  }
  if (op.kind === 'insert' && ['image', 'audio', 'video'].includes(kind)) {
    p.slides = p.slides.map((s) => {
      if (s.id !== op.slideId) return s;
      const e = createElement(kind, s.elements.length);
      e.name = op.name.slice(0, 60);
      e.props.src = op.src;
      e.props.assetId = id;
      e.props.fit = 'contain';
      e.props.sourceWidth = op.width;
      e.props.sourceHeight = op.height;
      e.width = kind === 'audio' ? 480 : Math.min(640, op.width ?? 640);
      e.height = kind === 'audio' ? 100 : (e.width * (op.height ?? 360)) / (op.width ?? 640);
      return { ...s, elements: [...s.elements, e] };
    });
  }
  return p;
}
