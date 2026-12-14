import type { CanvasElement, Project } from '../model.js';
import { definitionFor } from './resolve.js';
import { instanceData, parameters } from './validation.js';
import { collectionSpec } from './collection.js';

/** Display names never identify classroom data. Only an explicit binding shares it. */
export function activityParameter(project: Project, element: CanvasElement) {
  if (element.type !== 'component') return;
  const d = definitionFor(project, element);
  if (!d.requiredCapabilities?.some((c) => c.startsWith('network.'))) return;
  const key =
    collectionSpec(d)?.idParameter ||
    ['activityId', 'wallId', 'taskId'].find((k) =>
      d.parameters.some((p) => p.key === k && p.type === 'shortText'),
    );
  return key && d.parameters.some((p) => p.key === key && p.type === 'shortText') ? key : undefined;
}
export function activityValues(project: Project, element: CanvasElement) {
  return parameters(definitionFor(project, element), instanceData(element).overrides, project);
}
export function newActivityId(project: Project, element: CanvasElement, key: string) {
  const limit = Math.min(
    80,
    definitionFor(project, element).parameters.find((p) => p.key === key)?.maxLength ?? 80,
  );
  const used = new Set(
    project.slides
      .flatMap((s) => s.elements)
      .filter((e) => e.type === 'component')
      .flatMap((e) => {
        const k = activityParameter(project, e);
        return k ? [activityValues(project, e)[k]] : [];
      }),
  );
  for (let i = 0; i < 32; i++) {
    const id = ('a' + crypto.randomUUID().replaceAll('-', '')).slice(0, limit);
    if (id && !used.has(id)) return id;
  }
  throw Error('活动编号长度限制过短，无法生成独立编号');
}
export function activityPeers(project: Project, element: CanvasElement) {
  const group = element.props.sharedActivity;
  return typeof group === 'string'
    ? project.slides
        .flatMap((s) => s.elements)
        .filter(
          (e) =>
            e.type === 'component' &&
            e.props.sharedActivity === group &&
            instanceData(e).definitionId === instanceData(element).definitionId,
        )
    : [element];
}
function sharedKey(key: string) {
  return (
    key !== 'allowSaveData' &&
    !/^(appearance|widget|font|textStyle|titleStyle|descriptionStyle|background|color|border|padding|gap|columns|showTitle|showDescription|card|preload)/i.test(
      key,
    )
  );
}
export function sharedPatch(values: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(values).filter(([key]) => sharedKey(key)));
}
export function bindActivity(project: Project, id: string, sourceId?: string): Project {
  const next = structuredClone(project),
    all = next.slides.flatMap((s) => s.elements);
  const target = all.find((e) => e.id === id);
  if (!target || target.locked) throw Error('组件不存在或已锁定');
  const key = activityParameter(next, target);
  if (!key) throw Error('组件未声明可共享的活动编号参数');
  if (!sourceId) {
    target.props.component = {
      ...instanceData(target),
      overrides: { ...instanceData(target).overrides, [key]: newActivityId(next, target, key) },
    };
    delete target.props.sharedActivity;
    return next;
  }
  const source = all.find((e) => e.id === sourceId && e.id !== id);
  if (
    !source ||
    source.locked ||
    instanceData(source).definitionId !== instanceData(target).definitionId ||
    activityParameter(next, source) !== key
  )
    throw Error('只能共享相同定义和版本的联网组件活动，且来源不能锁定');
  const group =
    typeof source.props.sharedActivity === 'string'
      ? source.props.sharedActivity
      : 'shared-' + crypto.randomUUID();
  source.props.sharedActivity = group;
  target.props.sharedActivity = group;
  target.props.component = {
    ...instanceData(target),
    overrides: { ...instanceData(target).overrides, ...sharedPatch(activityValues(next, source)) },
  };
  return next;
}
export function propagateActivity(
  project: Project,
  element: CanvasElement,
  patch: Record<string, unknown>,
) {
  const peers = activityPeers(project, element).filter((e) => e.id !== element.id);
  if (!peers.length) return project;
  const changes = sharedPatch(patch);
  if (!Object.keys(changes).length) return project;
  if (peers.some((e) => e.locked)) throw Error('共享活动的其他组件已锁定，请先解锁再修改活动配置');
  const ids = new Set(peers.map((e) => e.id));
  return {
    ...project,
    slides: project.slides.map((s) => ({
      ...s,
      elements: s.elements.map((e) =>
        ids.has(e.id)
          ? {
              ...e,
              props: {
                ...e.props,
                component: {
                  ...instanceData(e),
                  overrides: { ...instanceData(e).overrides, ...structuredClone(changes) },
                },
              },
            }
          : e,
      ),
    })),
  };
}
