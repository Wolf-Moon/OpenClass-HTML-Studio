import { declaredAssetIds } from './components/resourceReferences.js';
import { remapEventConfig } from './mediaEnd.js';
import { remapConnector } from './connectors.js';
import { addCurtains } from './teaching/curtainTemplate.js';
import { assemblyFixture } from './teaching/assemblyTemplate.js';
import { createElement, createProject, type Project, type Slide } from './model.js';
export const templateNames = [
  '封面',
  '章节目录',
  '标题加正文',
  '左右图文',
  '幕布时代切换',
  '人偶拼装',
] as const;
export function builtInTemplate(kind: string, width: number, height = 1080): Project {
  if (kind === '人偶拼装') {
    const p = assemblyFixture();
    p.slides = [p.slides[0]];
    p.canvas = { width, height };
    for (const e of p.slides[0].elements) {
      e.x *= width / 1920;
      e.y *= height / 1080;
      e.width *= width / 1920;
      e.height *= height / 1080;
    }
    return p;
  }
  if (kind === '幕布时代切换') {
    const p = createProject();
    p.canvas = { width, height };
    p.slides[0].name = '幕布时代切换';
    const e = createElement('text', 0);
    e.props.text = '第一次单击：合幕与时代标题；第二次单击：开幕。';
    p.slides[0].elements = [e];
    addCurtains(p.slides[0], '新的时代', width, height);
    return p;
  }
  if (height !== 1080 || (width !== 1920 && width !== 1440)) {
    const p = builtInTemplate(kind, 1920);
    const scale = Math.min(width / 1920, height / 1080);
    const dx = (width - 1920 * scale) / 2,
      dy = (height - 1080 * scale) / 2;
    p.canvas = { width, height };
    for (const e of p.slides[0].elements) {
      e.x = e.x * scale + dx;
      e.y = e.y * scale + dy;
      e.width *= scale;
      e.height *= scale;
      if (typeof e.props.fontSize === 'number')
        e.props.fontSize = Math.max(8, Math.min(240, e.props.fontSize * scale));
      if (typeof e.props.cornerRadius === 'number') e.props.cornerRadius *= scale;
    }
    return p;
  }
  const p = createProject();
  p.canvas.width = width;
  const s = p.slides[0];
  s.name = kind;
  const text = (value: string, x: number, y: number, w: number, size: number) => {
    const e = createElement('text', s.elements.length);
    Object.assign(e, { x, y, width: w, height: size * 3 });
    Object.assign(e.props, { text: value, fontSize: size });
    s.elements.push(e);
  };
  const shape = (x: number, y: number, w: number, h: number) => {
    const e = createElement('rectangle', s.elements.length);
    Object.assign(e, { x, y, width: w, height: h });
    Object.assign(e.props, { fill: '#e7efff', strokeWidth: 0, cornerRadius: 24 });
    s.elements.push(e);
  };
  if (kind === '封面') {
    shape(80, 120, width - 160, 840);
    text('课程标题', 160, 300, width - 320, 88);
    text('副标题 · 授课人 · 日期', 165, 540, width - 330, 40);
  } else if (kind === '章节目录') {
    text('课程目录', 120, 100, width - 240, 72);
    text('01  学习目标\n02  核心知识\n03  课堂练习\n04  总结回顾', 160, 300, width - 320, 52);
    s.elements.at(-1)!.height = 600;
  } else if (kind === '标题加正文') {
    text('本页标题', 120, 100, width - 240, 72);
    text('在这里输入教学内容\n\n添加重点、例子与思考问题', 120, 280, width - 240, 48);
    s.elements.at(-1)!.height = 680;
  } else if (kind === '左右图文') {
    text('图文讲解', 120, 100, width - 240, 72);
    shape(120, 290, width * 0.43, 620);
    text('在此插入图片', 160, 540, width * 0.35, 36);
    text('知识点标题\n\n在这里补充说明文字和课堂问题', width * 0.56, 300, width * 0.36, 44);
    s.elements.at(-1)!.height = 650;
  } else throw Error('未知模板类型');
  return p;
}
export function instanceSlide(source: Slide): Slide {
  const slide = structuredClone(source);
  slide.id = crypto.randomUUID();
  const groups = new Map<string, string>();
  const ids = new Map(slide.elements.map((e) => [e.id, crypto.randomUUID()]));
  const animationIds = new Map(
    slide.elements.flatMap((e) =>
      (e.animations ?? []).map((a) => [a.id, crypto.randomUUID()] as const),
    ),
  );
  if (slide.sequences) {
    const remap = (r: import('./sequences').AnimationReference) => ({
      ...r,
      id: crypto.randomUUID(),
      animationId: animationIds.get(r.animationId) ?? r.animationId,
    });
    slide.sequences = {
      ...slide.sequences,
      main: slide.sequences.main.map(remap),
      sub: slide.sequences.sub.map((s) => ({ ...s, entries: s.entries.map(remap) })),
    };
  }
  slide.elements = slide.elements.map((e, i) => {
    if (e.groupId && !groups.has(e.groupId)) groups.set(e.groupId, crypto.randomUUID());
    return {
      ...e,
      id: ids.get(e.id)!,
      connector: remapConnector(e, ids),
      dropActions: e.dropActions
        ? {
            version: 1 as const,
            actions: e.dropActions.actions.map((a) => ({
              ...a,
              ...('targetId' in a
                ? {
                    targetId: ['page', 'pagePopup'].includes(a.type)
                      ? a.targetId === source.id
                        ? slide.id
                        : a.targetId
                      : (ids.get(a.targetId) ?? a.targetId),
                  }
                : {}),
              ...(a.type === 'animation'
                ? { animationIds: a.animationIds.map((id) => animationIds.get(id) ?? id) }
                : {}),
            })),
          }
        : undefined,
      playbackDrag: e.playbackDrag
        ? {
            ...e.playbackDrag,
            regions: e.playbackDrag.regions?.map((r) => ({
              ...r,
              targetId: ids.get(r.targetId) ?? r.targetId,
              pageId: r.pageId === source.id ? slide.id : r.pageId,
            })),
            pathId: e.playbackDrag.pathId
              ? (ids.get(e.playbackDrag.pathId) ?? e.playbackDrag.pathId)
              : undefined,
            targetId: e.playbackDrag.targetId
              ? (ids.get(e.playbackDrag.targetId) ?? e.playbackDrag.targetId)
              : undefined,
            pageId: e.playbackDrag.pageId === source.id ? slide.id : e.playbackDrag.pageId,
          }
        : undefined,
      teachingState: e.teachingState
        ? {
            ...e.teachingState,
            actions: e.teachingState.actions.map((a) =>
              'targetId' in a ? { ...a, targetId: ids.get(a.targetId) ?? a.targetId } : { ...a },
            ),
          }
        : undefined,
      textInteractions: e.textInteractions?.map((b) => ({
        ...b,
        animationIds: b.animationIds?.map((id) => animationIds.get(id) ?? id),
        targetId: ids.get(b.targetId) ?? b.targetId,
        animationId: b.animationId ? (animationIds.get(b.animationId) ?? b.animationId) : undefined,
        alternateAnimationId: b.alternateAnimationId
          ? (animationIds.get(b.alternateAnimationId) ?? b.alternateAnimationId)
          : undefined,
      })),
      clickBehavior: e.clickBehavior
        ? {
            ...e.clickBehavior,
            targetId: ids.get(e.clickBehavior.targetId) ?? e.clickBehavior.targetId,
          }
        : undefined,
      eventBindings: e.eventBindings?.map((c) =>
        remapEventConfig(c, ids, animationIds, source.id, slide.id)!,
      ),
      ...Object.fromEntries(
        ['mediaEnd', 'dropActions', 'eventActions'].map((key) => [
          key,
          remapEventConfig(
            key === 'dropActions' && e.dropActions
              ? { ...e.dropActions, trigger: 'drop' }
              : e[key as 'mediaEnd'],
            ids,
            animationIds,
            source.id,
            slide.id,
          ),
        ]),
      ),
      animations: e.animations?.map((a) => ({
        ...structuredClone(a),
        id: animationIds.get(a.id)!,
        targetId: ids.get(e.id)!,
      })),
      zIndex: i,
      groupId: e.groupId ? groups.get(e.groupId) : undefined,
    };
  });
  return slide;
}
export function templateProject(project: Project, slide: Slide, name: string): Project {
  const p = structuredClone(project);
  p.projectId = crypto.randomUUID();
  p.slides = [structuredClone(slide)];
  p.slides[0].name = name;
  for (const e of p.slides[0].elements)
    for (const key of ['action', 'groupAction'] as const)
      if (e[key]?.type === 'page') delete e[key];
  p.assets = Object.fromEntries(
    Object.entries(p.assets).filter(
      ([id]) =>
        slide.backgroundImage?.assetId === id ||
        slide.elements.some((e) => declaredAssetIds(e).has(id)) ||
        p.fonts?.some((f) => f.assetId === id),
    ),
  );
  delete p.assetMetadata;
  return p;
}
