import {validateCommonUI} from './commonUI.js';
import { assertProject } from './projectValidation.js';
import { instantiateShape, type ShapePackage } from './libraries/shapes.js';
import { pasteSequences } from './sequenceClipboard.js';
import { remapEventConfig } from './mediaEnd.js';
import { pruneSequences, upgradeClickSequences } from './sequences.js';
import { remapDataProps } from './dataWidgets/model.js';
import { insertAnimationOrders } from './animationOrder.js';
import { reconcileText, replaceTextFonts } from './textRuns.js';
import { executeComponentCommand, type ComponentCommand } from './components/commands.js';
import { applyResource, type ResourceOperation } from './resources.js';
import { syncConnectors, remapConnector } from './connectors.js';
import { paragraphsOf, paragraphPatch } from './paragraphs.js';
import { instanceSlide } from './templates.js';
import { distribute } from './arrangement.js';
import {
  createElement,
  createProject,
  type CanvasElement,
  type ElementType,
  type Project,
  type Slide,
} from './model.js';
import { selectionBounds } from './geometry.js';
export interface EditorState {
  textRange?: { start: number; end: number };
  project: Project;
  slideId: string;
  selection: string[];
  editingId?: string;
  clipboard: CanvasElement[];
  clipboardSlide?: Slide;
  pasteCount: number;
}
export type Patch = Partial<Omit<CanvasElement, 'props'>> & {
  id: string;
  props?: Partial<CanvasElement['props']>;
};
export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type Action =
  | {type:'project.popupUI';value:import('./commonUI.js').CommonUIStyle}
  | { type: 'component.customizeVariables'; base: Project; project: Project; id: string }
  | { type: 'shape.insert'; item: ShapePackage }
  | { type: 'events.upgrade' }
  | {
      type: 'variables.set';
      scope: 'global' | 'page';
      variables: import('./components/data').DataVariable[];
    }
  | {
      type: 'teaching.asset';
      id: string;
      projectId: string;
      src: string;
      name: string;
      speech?: boolean;
    }
  | { type: 'ai.commit'; project: Project; expectedRevision: number; sessionId: string }
  | {
      type: 'component.command';
      command: ComponentCommand;
      prepared?: {
        base: Project;
        result: ReturnType<typeof executeComponentCommand>;
      };
    }
  | { type: 'resource.change'; operation: ResourceOperation }
  | { type: 'project.font'; from: string; to: string }
  | { type: 'project.theme'; theme: { background: string; text: string; accent: string } }
  | { type: 'connector.create' }
  | { type: 'template.insert'; project: Project }
  | { type: 'background.import'; src: string; slideId: string; name?: string }
  | { type: 'background.all' }
  | { type: 'transition.all' }
  | { type: 'text.range'; start: number; end: number }
  | { type: 'history.begin'; key: string }
  | { type: 'history.commit' }
  | { type: 'history.cancel' }
  | { type: 'history.undo' }
  | { type: 'history.redo' }
  | {
      type: 'document.load';
      project: Project;
      documentId?: string;
      name: string;
      imported?: boolean;
    }
  | {
      type: 'document.saved';
      sessionId: string;
      revision: number;
      documentId: string;
      name: string;
    }
  | { type: 'project.new' }
  | { type: 'project.aspect'; aspect: '16:9' | '4:3' }
  | { type: 'project.canvas'; width: number; height: number }
  | { type: 'slide.select'; id: string }
  | { type: 'slide.add' }
  | { type: 'slide.duplicate' }
  | { type: 'slide.remove' }
  | { type: 'slide.move'; id: string; index: number }
  | {
      type: 'slide.patch';
      patch: Partial<
        Pick<
          Slide,
          | 'name'
          | 'background'
          | 'backgroundImage'
          | 'transition'
          | 'hidden'
          | 'rulers'
          | 'guides'
          | 'sequences'
        >
      >;
    }
  | { type: 'selection.set'; ids: string[] }
  | { type: 'selection.manage'; ids: string[] }
  | { type: 'element.manage'; id: string; name?: string; visible?: boolean; locked?: boolean }
  | { type: 'editing.start'; id: string }
  | { type: 'editing.finish'; id?: string }
  | {
      type: 'element.insert';
      text?: string;
      kind: ElementType;
      outline?: CanvasElement['props']['outline'];
      image?: { src: string; width: number; height: number; name?: string };
      slideId?: string;
    }
  | {
      type: 'elements.patch';
      patches: Patch[];
      slideId?: string;
      assets?: Record<string, string>;
      assetNames?: Record<string, string>;
    }
  | { type: 'elements.delete' }
  | { type: 'elements.copy' }
  | { type: 'elements.cut' }
  | { type: 'elements.paste' }
  | { type: 'elements.nudge'; dx: number; dy: number }
  | { type: 'elements.reorder'; sourceId: string; targetId: string }
  | { type: 'elements.layer'; direction: 'top' | 'bottom' | 'up' | 'down' }
  | { type: 'elements.distribute'; axis: 'x' | 'y' }
  | { type: 'elements.align'; alignment: Alignment }
  | { type: 'elements.group' }
  | { type: 'elements.ungroup' };
export function initialState(): EditorState {
  const project = createProject();
  project.slides[0].name = '页面 1';
  return { project, slideId: project.slides[0].id, selection: [], clipboard: [], pasteCount: 0 };
}
export function currentSlide(state: EditorState) {
  return state.project.slides.find((s) => s.id === state.slideId)!;
}
export function expandedSelection(elements: CanvasElement[], ids: string[]) {
  const groups = new Set(
    elements.filter((e) => ids.includes(e.id) && e.groupId).map((e) => e.groupId),
  );
  return elements
    .filter(
      (e) => e.visible && !e.locked && (ids.includes(e.id) || (e.groupId && groups.has(e.groupId))),
    )
    .map((e) => e.id);
}
function normalize(elements: CanvasElement[]) {
  return elements.map((e, zIndex) => (e.zIndex === zIndex ? e : { ...e, zIndex }));
}
export function cloneElements(elements: CanvasElement[], offset = 0) {
  const groups = new Map<string, string>();
  const ids = new Map(elements.map((e) => [e.id, crypto.randomUUID()]));
  const animationIds = new Map(
    elements.flatMap((e) => (e.animations ?? []).map((a) => [a.id, crypto.randomUUID()] as const)),
  );
  return elements.map((e) => {
    if (e.groupId && !groups.has(e.groupId)) groups.set(e.groupId, crypto.randomUUID());
    return {
      ...structuredClone(e),
      id: ids.get(e.id)!,
      props: remapDataProps(e, ids, animationIds),
      connector: remapConnector(e, ids),
      mediaEnd: e.mediaEnd
        ? {
            version: 1 as const,
            actions: e.mediaEnd.actions.map((a) => ({
              ...a,
              ...('targetId' in a && !['page', 'pagePopup'].includes(a.type)
                ? { targetId: ids.get(a.targetId) ?? a.targetId }
                : {}),
              ...(a.type === 'animation'
                ? { animationIds: a.animationIds.map((id) => animationIds.get(id) ?? id) }
                : {}),
            })),
          }
        : undefined,
      dropActions: e.dropActions
        ? {
            version: 1 as const,
            actions: e.dropActions.actions.map((a) => ({
              ...a,
              ...('targetId' in a && !['page', 'pagePopup'].includes(a.type)
                ? { targetId: ids.get(a.targetId) ?? a.targetId }
                : {}),
              ...(a.type === 'animation'
                ? { animationIds: a.animationIds.map((id) => animationIds.get(id) ?? id) }
                : {}),
            })),
          }
        : undefined,
      teachingState: e.teachingState
        ? {
            ...structuredClone(e.teachingState),
            actions: e.teachingState.actions.map((a) =>
              'targetId' in a ? { ...a, targetId: ids.get(a.targetId) ?? a.targetId } : { ...a },
            ),
          }
        : undefined,
      playbackDrag: e.playbackDrag
        ? {
            ...e.playbackDrag,
            regions: e.playbackDrag.regions?.map((r) => ({
              ...r,
              targetId: ids.get(r.targetId) ?? r.targetId,
            })),
            pathId: e.playbackDrag.pathId
              ? (ids.get(e.playbackDrag.pathId) ?? e.playbackDrag.pathId)
              : undefined,
            targetId: e.playbackDrag.targetId
              ? (ids.get(e.playbackDrag.targetId) ?? e.playbackDrag.targetId)
              : undefined,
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
      eventBindings: e.eventBindings?.map((c) => remapEventConfig(c, ids, animationIds)!),
      ...Object.fromEntries(
        ['mediaEnd', 'dropActions', 'eventActions'].map((key) => [
          key,
          remapEventConfig(
            key === 'dropActions' && e.dropActions
              ? { ...e.dropActions, trigger: 'drop' }
              : e[key as 'mediaEnd'],
            ids,
            animationIds,
          ),
        ]),
      ),
      animations: e.animations?.map((a) => ({
        ...structuredClone(a),
        id: animationIds.get(a.id)!,
        targetId: ids.get(e.id)!,
      })),
      groupId: e.groupId ? groups.get(e.groupId) : undefined,
      x: e.x + offset,
      y: e.y + offset,
    };
  });
}
function replaceElements(
  state: EditorState,
  elements: CanvasElement[],
  slideId = state.slideId,
): EditorState {
  const original = state.project.slides.find((s) => s.id === slideId);
  const normalized = normalize(
    syncConnectors(insertAnimationOrders(original?.elements ?? [], elements)),
  );
  if (
    original &&
    original.elements.length === normalized.length &&
    original.elements.every((e, i) => e === normalized[i])
  )
    return state;
  return {
    ...state,
    project: {
      ...state.project,
      schemaVersion: Math.max(
        state.project.schemaVersion,
        normalized.some((e) => e.props.linePattern) ? 16 : 1,
        normalized.some(
          (e) =>
            e.playbackDrag?.version === 2 ||
            e.dropActions?.sourceId ||
            [e.eventActions, ...(e.eventBindings ?? [])].some(
              (b) => b?.trigger === 'drop' && b.sourceId,
            ),
        )
          ? 15
          : 1,
        normalized.some(
          (e) =>
            e.eventBindings?.length ||
            e.eventActions ||
            e.props.mediaSegment ||
            ['freehand', 'bezier'].includes(e.props.outline?.type ?? '') ||
            e.playbackDrag?.pathId ||
            e.playbackDrag?.success ||
            e.props.initiallyHidden ||
            e.props.variableText,
        )
          ? 14
          : 1,
        normalized.some((e) => e.type === 'teaching') ? 13 : 1,
        normalized.some((e) => e.teachingState) ? 12 : 1,
        normalized.some((e) => e.playbackDrag) ? 11 : 1,
        normalized.some(
          (e) =>
            e.textInteractions?.some((b) => b.animationIds || b.hotspotId) ||
            (e.type !== 'text' && e.textInteractions?.length),
        )
          ? 10
          : normalized.some((e) => e.textInteractions?.some((b) => b.alternateAnimationId))
            ? 9
            : normalized.some((e) => e.textInteractions?.some((b) => b.mode === 'animation'))
              ? 8
              : normalized.some((e) => e.textInteractions?.length)
                ? 7
                : normalized.some((e) => e.props.paragraphs?.some((p) => p.runs?.length))
                  ? 6
                  : normalized.some((e) => e.clickBehavior)
                    ? 5
                    : 1,
      ) as Project['schemaVersion'],
      slides: state.project.slides.map((s) =>
        s.id === slideId
          ? {
              ...s,
              elements: normalized,
              sequences: pruneSequences(s.sequences, normalized, s.elements),
            }
          : s,
      ),
    },
  };
}
function setSlide(state: EditorState, slides: Slide[], id: string): EditorState {
  return {
    ...state,
    project: { ...state.project, slides },
    slideId: id,
    selection: [],
    editingId: undefined,
  };
}
export function editorReducer(state: EditorState, action: Action): EditorState {
  const slide = currentSlide(state),
    elements = slide.elements,
    selected = elements.filter((e) => state.selection.includes(e.id));
  if (
    selected.some((e) => e.locked) &&
    [
      'elements.patch',
      'elements.delete',
      'elements.nudge',
      'elements.layer',
      'elements.group',
      'elements.ungroup',
      'elements.align',
      'elements.distribute',
    ].includes(action.type)
  )
    return state;
  switch (action.type) {
    case 'teaching.asset': {
      if (state.project.projectId !== action.projectId) return state;
      const target = elements.find((e) => e.id === action.id && !e.locked && e.type === 'teaching');
      if (!target) return state;
      const project = applyResource(state.project, {
        kind: 'import',
        src: action.src,
        name: action.name,
      });
      const assetId = Object.keys(project.assets).find((id) => project.assets[id] === action.src)!;
      return replaceElements(
        { ...state, project },
        elements.map((e) =>
          e.id === target.id
            ? {
                ...e,
                props: {
                  ...e.props,
                  teachingWidget: {
                    ...e.props.teachingWidget!,
                    ...(action.speech ? { speechModelAssetId: assetId } : { assetId, url: '' }),
                  },
                },
              }
            : e,
        ),
      );
    }
    case 'component.customizeVariables': {
      if (state.project !== action.base || !elements.some((e) => e.id === action.id && !e.locked))
        return state;
      assertProject(action.project);
      return { ...state, project: action.project };
    }
    case 'component.command': {
      // The panel already validates for inline feedback. Reuse only against the same snapshot.
      const r =
        action.prepared?.base === state.project
          ? action.prepared.result
          : executeComponentCommand(action.command, {
              project: state.project,
              permissions: ['read', 'edit', 'delete'],
              revision: 0,
            });
      if (!r.ok) return state;
      const id = (r.data as { instanceId?: string })?.instanceId;
      return { ...state, project: r.project, selection: id ? [id] : state.selection };
    }
    case 'transition.all':
      return {
        ...state,
        project: {
          ...state.project,
          slides: state.project.slides.map((s) => ({
            ...s,
            transition: slide.transition ? { ...slide.transition } : undefined,
          })),
        },
      };
    case 'template.insert': {
      if (
        action.project.canvas.width !== state.project.canvas.width ||
        action.project.canvas.height !== state.project.canvas.height
      )
        return state;
      const newSlide = instanceSlide(action.project.slides[0]),
        assets = { ...state.project.assets },
        mapping = new Map<string, string>();
      for (const [id, src] of Object.entries(action.project.assets)) {
        const reuse = Object.entries(assets).find(([, value]) => value === src)?.[0];
        const target = reuse ?? (assets[id] && assets[id] !== src ? crypto.randomUUID() : id);
        assets[target] = src;
        mapping.set(id, target);
      }
      if (newSlide.backgroundImage)
        newSlide.backgroundImage.assetId =
          mapping.get(newSlide.backgroundImage.assetId) ?? newSlide.backgroundImage.assetId;
      for (const e of newSlide.elements)
        if (e.props.assetId) e.props.assetId = mapping.get(e.props.assetId) ?? e.props.assetId;
      const fonts = [...(state.project.fonts ?? [])],
        fontMapping = new Map<string, string>();
      for (const f of action.project.fonts ?? []) {
        const assetId = mapping.get(f.assetId) ?? f.assetId;
        const existing = fonts.find((g) => g.assetId === assetId);
        let family = existing?.family ?? f.family;
        if (!existing) {
          let suffix = 1;
          while (fonts.some((g) => g.family === family))
            family = f.family.slice(0, 80) + '-' + suffix++;
          fonts.push({ family, assetId });
        }
        fontMapping.set(f.family, family);
      }
      newSlide.elements = newSlide.elements.map((e) =>
        e.type === 'text' ? replaceTextFonts(e, (f) => fontMapping.get(f) ?? f) : e,
      );
      const slides = [...state.project.slides];
      slides.splice(slides.findIndex((s) => s.id === state.slideId) + 1, 0, newSlide);
      return {
        ...state,
        project: {
          ...state.project,
          schemaVersion: Math.max(
            state.project.schemaVersion,
            action.project.schemaVersion,
          ) as Project['schemaVersion'],
          slides,
          assets,
          fonts,
        },
        slideId: newSlide.id,
        selection: [],
        editingId: undefined,
      };
    }
    case 'background.import': {
      if (!state.project.slides.some((s) => s.id === action.slideId)) return state;
      const id =
        Object.entries(state.project.assets).find(([, src]) => src === action.src)?.[0] ??
        crypto.randomUUID();
      return {
        ...state,
        project: {
          ...state.project,
          assets: { ...state.project.assets, [id]: action.src },
          assetNames: {
            ...state.project.assetNames,
            ...(action.name ? { [id]: action.name } : {}),
          },
          slides: state.project.slides.map((s) =>
            s.id === action.slideId ? { ...s, backgroundImage: { assetId: id, fit: 'cover' } } : s,
          ),
        },
      };
    }
    case 'background.all':
      return {
        ...state,
        project: {
          ...state.project,
          slides: state.project.slides.map((s) => ({
            ...s,
            background: slide.background,
            backgroundImage: slide.backgroundImage ? { ...slide.backgroundImage } : undefined,
          })),
        },
      };
    case 'text.range':
      if (state.textRange?.start === action.start && state.textRange?.end === action.end)
        return state;
      return { ...state, textRange: { start: action.start, end: action.end } };
    case 'project.popupUI':
      validateCommonUI(action.value);
      if(JSON.stringify(state.project.popupUI)===JSON.stringify(action.value))return state;
      return {...state,project:{...state.project,popupUI:action.value}};
    case 'project.new':
      return { ...initialState(), clipboard: state.clipboard };
    case 'project.aspect':
      return editorReducer(state, {
        type: 'project.canvas',
        width: action.aspect === '16:9' ? 1920 : 1440,
        height: 1080,
      });
    case 'project.canvas':
      if (![action.width, action.height].every((v) => Number.isFinite(v) && v >= 1 && v <= 10000))
        return state;
      if (
        state.project.canvas.width === action.width &&
        state.project.canvas.height === action.height
      )
        return state;
      return {
        ...state,
        project: {
          ...state.project,
          canvas: { width: action.width, height: action.height },
        },
      };
    case 'slide.select':
      return state.project.slides.some((s) => s.id === action.id)
        ? { ...state, slideId: action.id, selection: [], editingId: undefined }
        : state;
    case 'slide.add': {
      const blank = createProject().slides[0];
      blank.name = `页面 ${state.project.slides.length + 1}`;
      const slides = [...state.project.slides];
      slides.splice(slides.findIndex((s) => s.id === state.slideId) + 1, 0, blank);
      return setSlide(state, slides, blank.id);
    }
    case 'slide.duplicate': {
      const copy = instanceSlide(slide);
      copy.name = `${slide.name} 副本`;
      const slides = [...state.project.slides];
      slides.splice(slides.findIndex((s) => s.id === slide.id) + 1, 0, copy);
      return setSlide(state, slides, copy.id);
    }
    case 'slide.remove': {
      const index = state.project.slides.findIndex((s) => s.id === slide.id);
      let slides = state.project.slides.filter((s) => s.id !== slide.id);
      if (!slides.length) {
        slides = createProject().slides;
        slides[0].name = '页面 1';
      }
      return setSlide(state, slides, slides[Math.min(index, slides.length - 1)].id);
    }
    case 'slide.move': {
      const slides = [...state.project.slides],
        index = slides.findIndex((s) => s.id === action.id);
      if (index < 0) return state;
      if (index === Math.max(0, Math.min(slides.length - 1, action.index))) return state;
      const [item] = slides.splice(index, 1);
      slides.splice(Math.max(0, Math.min(slides.length, action.index)), 0, item);
      return { ...state, project: { ...state.project, slides } };
    }
    case 'events.upgrade':
      return {
        ...state,
        project: {
          ...state.project,
          schemaVersion: state.project.schemaVersion > 14 ? state.project.schemaVersion : 14,
          slides: state.project.slides.map((s) =>
            s.id === state.slideId ? upgradeClickSequences(s) : s,
          ),
        },
      };
    case 'variables.set':
      return {
        ...state,
        project: {
          ...state.project,
          schemaVersion: state.project.schemaVersion > 14 ? state.project.schemaVersion : 14,
          ...(action.scope === 'global'
            ? { variables: action.variables }
            : {
                slides: state.project.slides.map((s) =>
                  s.id === state.slideId ? { ...s, variables: action.variables } : s,
                ),
              }),
        },
      };
    case 'slide.patch':
      if (Object.entries(action.patch).every(([key, value]) => slide[key as keyof Slide] === value))
        return state;
      return {
        ...state,
        project: {
          ...state.project,
          schemaVersion:
            action.patch.transition?.type === 'custom'
              ? 16
              : action.patch.sequences && state.project.schemaVersion < 14
                ? 14
                : state.project.schemaVersion,
          slides: state.project.slides.map((s) =>
            s.id === slide.id ? { ...s, ...action.patch } : s,
          ),
        },
      };
    case 'selection.manage':
      return {
        ...state,
        selection: [...new Set(action.ids)].filter((id) => elements.some((e) => e.id === id)),
        editingId: undefined,
      };
    case 'element.manage': {
      const target = elements.find((e) => e.id === action.id);
      if (!target || (target.locked && action.locked !== false)) return state;
      const { type: ignored, id, ...values } = action;
      if (values.name !== undefined && (!values.name.trim() || values.name.length > 60))
        return state;
      return replaceElements(
        state,
        elements.map((e) => (e.id === id ? { ...e, ...values } : e)),
      );
    }
    case 'selection.set':
      return { ...state, selection: expandedSelection(elements, action.ids), editingId: undefined };
    case 'editing.start':
      return elements.some((e) => e.id === action.id && e.type === 'text' && !e.locked && e.visible)
        ? { ...state, selection: expandedSelection(elements, [action.id]), editingId: action.id }
        : state;
    case 'editing.finish':
      return !action.id || state.editingId === action.id
        ? { ...state, editingId: undefined }
        : state;
    case 'resource.change': {
      const project = applyResource(state.project, action.operation, state.clipboard);
      const inserted =
        action.operation.kind === 'insert' &&
        project.slides.find((s) => s.id === state.slideId)?.elements.length !== elements.length;
      return {
        ...state,
        project,
        ...(inserted
          ? { selection: [project.slides.find((s) => s.id === state.slideId)!.elements.at(-1)!.id] }
          : {}),
      };
    }
    case 'project.font':
      return {
        ...state,
        project: {
          ...state.project,
          slides: state.project.slides.map((s) => ({
            ...s,
            elements: s.elements.map((e) =>
              e.type === 'text'
                ? replaceTextFonts(e, (f) =>
                    action.from === '*' || f === action.from ? action.to : f,
                  )
                : e,
            ),
          })),
        },
      };
    case 'project.theme':
      return {
        ...state,
        project: {
          ...state.project,
          slides: state.project.slides.map((s) => ({
            ...s,
            background: action.theme.background,
            elements: s.elements.map((e) => ({
              ...e,
              props: {
                ...e.props,
                ...(e.type === 'text'
                  ? { color: action.theme.text }
                  : ['rectangle', 'ellipse', 'line', 'arrow'].includes(e.type)
                    ? {
                        fill: action.theme.accent,
                        stroke: action.theme.accent,
                        ...(e.props.gradient
                          ? {
                              gradient: {
                                ...e.props.gradient,
                                start: action.theme.accent,
                                stops:e.props.gradient.stops?.map(s=>({...s,color:s.color===e.props.gradient!.start?action.theme.accent:s.color===e.props.gradient!.end?action.theme.background:s.color})),
                                end: action.theme.background,
                              },
                            }
                          : {}),
                      }
                    : {}),
              },
            })),
          })),
        },
      };
    case 'connector.create': {
      if (
        selected.length !== 2 ||
        selected.some((e) => e.connector || ['line', 'arrow'].includes(e.type))
      )
        return state;
      const item = createElement('arrow', elements.length);
      item.connector = { from: selected[0].id, to: selected[1].id };
      return { ...replaceElements(state, [...elements, item]), selection: [item.id] };
    }
    case 'shape.insert': {
      const r = instantiateShape(state.project, action.item, elements.length);
      return {
        ...replaceElements({ ...state, project: r.project }, [...elements, ...r.elements]),
        selection: r.elements.map((e) => e.id),
      };
    }
    case 'element.insert': {
      const target = state.project.slides.find((s) => s.id === (action.slideId ?? state.slideId));
      if (!target) return state;
      const item = createElement(action.kind, target.elements.length);
      if (action.text !== undefined && action.kind === 'text') {item.props.text=action.text;item.name=action.text.trim().slice(0,60)||'粘贴文字';}
      if (action.outline) item.props.outline = action.outline;
      if (action.image) {
        const id =
          Object.keys(state.project.assets).find(
            (id) => state.project.assets[id] === action.image!.src,
          ) ?? crypto.randomUUID();
        state = {
          ...state,
          project: {
            ...state.project,
            assets: { ...state.project.assets, [id]: action.image.src },
            assetNames: {
              ...state.project.assetNames,
              ...(action.image.name ? { [id]: action.image.name } : {}),
            },
          },
        };
        item.props.assetId = id;
        if (action.image.name) item.name = action.image.name.slice(0, 60);
        item.props.src = action.image.src;
        item.props.sourceWidth = action.image.width;
        item.props.sourceHeight = action.image.height;
        item.props.fit = 'contain';
        item.width = Math.min(640, Math.max(64, action.image.width));
        item.height = (item.width * action.image.height) / action.image.width;
      }
      const next = replaceElements(state, [...target.elements, item], target.id);
      return target.id === state.slideId
        ? { ...next, selection: [item.id], editingId: undefined }
        : next;
    }
    case 'elements.patch': {
      if (action.assets)
        state = {
          ...state,
          project: {
            ...state.project,
            assets: { ...state.project.assets, ...action.assets },
            assetNames: { ...state.project.assetNames, ...action.assetNames },
          },
        };
      const target = state.project.slides.find((s) => s.id === (action.slideId ?? state.slideId));
      if (!target) return state;
      const patches = new Map(action.patches.map((p) => [p.id, p]));
      return replaceElements(
        state,
        target.elements.map((e) => {
          const p = e.locked ? undefined : patches.get(e.id);
          if (
            p &&
            Object.entries(p).every(([key, value]) =>
              key === 'props'
                ? Object.entries(p.props ?? {}).every(
                    ([k, v]) => e.props[k as keyof CanvasElement['props']] === v,
                  )
                : e[key as keyof CanvasElement] === value,
            )
          )
            return e;
          if (!p) return e;
          const next = { ...e, ...p, id: e.id, props: { ...e.props, ...p.props } };
          if (p.props?.text !== undefined && !p.props.paragraphs && e.props.paragraphs) {
            const old = paragraphsOf(e);
            next.props = {
              ...next.props,
              ...paragraphPatch(
                p.props.text
                  .split('\n')
                  .map((text, i) => reconcileText(old[Math.min(i, old.length - 1)], text)),
              ),
            };
          }
          return next;
        }),
        target.id,
      );
    }
    case 'elements.delete':
      return {
        ...replaceElements(
          state,
          elements.filter((e) => !state.selection.includes(e.id)),
        ),
        selection: [],
        editingId: undefined,
      };
    case 'elements.cut': {
      if(!selected.length || selected.some(e=>e.locked))return state;
      const copied=editorReducer(state,{type:'elements.copy'});
      return editorReducer(copied,{type:'elements.delete'});
    }
    case 'elements.copy':
      return selected.length
        ? {
            ...state,
            clipboard: structuredClone(selected),
            clipboardSlide: structuredClone(slide),
            pasteCount: 0,
          }
        : state;
    case 'elements.paste': {
      if (!state.clipboard.length) return state;
      const pasteCount = state.pasteCount + 1,
        payload = state.clipboardSlide?.sequences
          ? pasteSequences(
              state.clipboardSlide,
              state.clipboard,
              slide,
              cloneElements,
              pasteCount * 24,
            )
          : undefined,
        items = payload?.items ?? cloneElements(state.clipboard, pasteCount * 24);
      let next = replaceElements(state, [...elements, ...items]);
      if (payload)
        next = {
          ...next,
          project: {
            ...next.project,
            slides: next.project.slides.map((s) =>
              s.id === slide.id
                ? { ...s, sequences: payload.sequences, variables: payload.variables }
                : s,
            ),
          },
        };
      return {
        ...next,
        pasteCount,
        selection: items.map((e) => e.id),
        editingId: undefined,
      };
    }
    case 'elements.nudge':
      return replaceElements(
        state,
        elements.map((e) =>
          state.selection.includes(e.id) ? { ...e, x: e.x + action.dx, y: e.y + action.dy } : e,
        ),
      );
    case 'elements.reorder': {
      const source = elements.find((e) => e.id === action.sourceId),
        target = elements.find((e) => e.id === action.targetId);
      if (!source || !target || source.id === target.id) return state;
      const moving = elements.filter(
        (e) => e.id === source.id || (source.groupId && e.groupId === source.groupId),
      );
      if (moving.some((e) => e.locked) || moving.some((e) => e.id === target.id)) return state;
      const rest = elements.filter((e) => !moving.includes(e));
      const targetGroup = rest.filter(
        (e) => e.id === target.id || (target.groupId && e.groupId === target.groupId),
      );
      const index = Math.max(...targetGroup.map((e) => rest.indexOf(e))) + 1;
      rest.splice(index, 0, ...moving);
      return replaceElements(state, rest);
    }
    case 'elements.layer': {
      const ids = new Set(state.selection),
        items = [...elements];
      if (action.direction === 'top' || action.direction === 'bottom') {
        const chosen = items.filter((e) => ids.has(e.id)),
          other = items.filter((e) => !ids.has(e.id));
        return replaceElements(
          state,
          action.direction === 'top' ? [...other, ...chosen] : [...chosen, ...other],
        );
      }
      if (action.direction === 'up') {
        for (let i = items.length - 2; i >= 0; i--)
          if (ids.has(items[i].id) && !ids.has(items[i + 1].id))
            [items[i], items[i + 1]] = [items[i + 1], items[i]];
      } else
        for (let i = 1; i < items.length; i++)
          if (ids.has(items[i].id) && !ids.has(items[i - 1].id))
            [items[i], items[i - 1]] = [items[i - 1], items[i]];
      return replaceElements(state, items);
    }
    case 'elements.group': {
      if (selected.length < 2) return state;
      if (selected.every((e) => e.groupId && e.groupId === selected[0].groupId)) return state;
      const groupId = crypto.randomUUID();
      return replaceElements(
        state,
        elements.map((e) => (state.selection.includes(e.id) ? { ...e, groupId } : e)),
      );
    }
    case 'elements.ungroup':
      if (!selected.some((e) => e.groupId)) return state;
      return replaceElements(
        state,
        elements.map((e) =>
          state.selection.includes(e.id) ? { ...e, groupId: undefined, groupAction: undefined } : e,
        ),
      );
    case 'elements.distribute':
      return editorReducer(state, {
        type: 'elements.patch',
        patches: distribute(selected, action.axis),
      });
    case 'elements.align': {
      if (!selected.length) return state;
      const units = new Map<string, CanvasElement[]>();
      for (const e of selected) {
        const key = e.groupId ?? e.id;
        units.set(key, [...(units.get(key) ?? []), e]);
      }
      const boxes = [...units.values()].map((items) => ({ items, box: selectionBounds(items) }));
      const target =
        boxes.length === 1 ? { x: 0, y: 0, ...state.project.canvas } : selectionBounds(selected);
      const patches = new Map<string, { x: number; y: number }>();
      for (const { items, box } of boxes) {
        let dx = 0,
          dy = 0;
        switch (action.alignment) {
          case 'left':
            dx = target.x - box.x;
            break;
          case 'center':
            dx = target.x + target.width / 2 - box.x - box.width / 2;
            break;
          case 'right':
            dx = target.x + target.width - box.x - box.width;
            break;
          case 'top':
            dy = target.y - box.y;
            break;
          case 'middle':
            dy = target.y + target.height / 2 - box.y - box.height / 2;
            break;
          case 'bottom':
            dy = target.y + target.height - box.y - box.height;
            break;
        }
        for (const e of items) patches.set(e.id, { x: e.x + dx, y: e.y + dy });
      }
      return replaceElements(
        state,
        elements.map((e) => {
          const p = e.locked ? undefined : patches.get(e.id);
          return p && (p.x !== e.x || p.y !== e.y) ? { ...e, ...p } : e;
        }),
      );
    }
  }
  return state;
}
