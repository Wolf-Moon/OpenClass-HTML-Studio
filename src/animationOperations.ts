import {
  pruneEventConfig,
  mediaEndAnimationBindings,
  dataClickActions,
  type MediaEndAction,
} from './mediaEnd.js';
import { panoramaAnimationBindings } from './panorama/animationBindings.js';
import { animationCore, type AnimationConfig } from './animationCore.js';
import { textInteractionsOf } from './interactions.js';
import type { Slide } from './model';
import type { Patch } from './store';

export type AnimationFilter = 'ordinary' | 'trigger' | 'all';
export type AnimationProperties = Pick<
  AnimationConfig,
  | 'order'
  | 'duration'
  | 'delay'
  | 'repeat'
  | 'repeatForever'
  | 'autoReverse'
  | 'textParagraph'
  | 'trigger'
  | 'end'
  | 'enabled'
>;
export function boundAnimationIds(slide: Slide) {
  const ids = new Set(
    slide.elements
      .flatMap((e) => [
        ...textInteractionsOf(e),
        ...panoramaAnimationBindings(e),
        ...mediaEndAnimationBindings(e),
      ])
      .filter((b) => b.mode === 'animation')
      .flatMap(
        (b) =>
          b.animationIds ?? [
            b.animationId!,
            ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
          ],
      ),
  );
  for (const seq of slide.sequences?.sub ?? [])
    for (const r of seq.entries)
      if (!slide.sequences?.main.some((m) => m.animationId === r.animationId))
        ids.add(r.animationId);
  return ids;
}
/** One atomic patch list, including any source bindings affected by deletion. */
export function animationEditPatches(
  slide: Slide,
  targets: string[],
  change: {
    kind: 'update' | 'delete';
    animationId?: string;
    filter?: AnimationFilter;
    patch?: Partial<AnimationProperties>;
  },
): Patch[] {
  if (!!change.animationId === !!change.filter)
    throw Error('指定 animationId 或 filter，且只能选一个');
  if (change.kind === 'update' && !Object.keys(change.patch ?? {}).length)
    throw Error('动画属性不能为空');
  const bound = boundAnimationIds(slide),
    patches = new Map<string, Patch>(),
    removed = new Set<string>();
  for (const id of targets) {
    const e = slide.elements.find((e) => e.id === id);
    if (!e) throw Error('对象不存在');
    if (e.locked) throw Error('对象已锁定，批量操作未执行');
    const selected = (e.animations ?? []).filter((a) =>
      change.animationId
        ? a?.id === change.animationId
        : change.filter === 'all' || bound.has(a?.id) === (change.filter === 'trigger'),
    );
    if (change.animationId && !selected.length) throw Error('动画不存在于指定对象');
    const selectedIds = new Set(selected.map((a) => a.id));
    const animations = (e.animations ?? []).flatMap((a) => {
      if (!selectedIds.has(a?.id)) return [a];
      if (change.kind === 'delete') {
        removed.add(a.id);
        return [];
      }
      if (
        bound.has(a.id) &&
        (change.patch?.trigger !== undefined || change.patch?.enabled === false)
      )
        throw Error('触发器动画不能修改普通触发方式或直接停用；请选择普通动画，或删除该触发动画');
      const next = { ...a, ...change.patch };
      animationCore.validate(next);
      return [next];
    });
    if (selected.length) patches.set(id, { id, animations });
  }
  if (removed.size)
    for (const e of slide.elements) {
      const component = e.props.component as any;
      const tour = component?.overrides?.tour;
      if (
        tour?.scenes?.some((s: any) =>
          s.hotspots.some((h: any) => h.action === 'animation' && removed.has(h.animationId)),
        )
      ) {
        if (e.locked) throw Error('引用该动画的全景组件已锁定，未删除动画');
        const next = structuredClone(tour);
        for (const scene of next.scenes)
          for (const h of scene.hotspots) {
            if (h.action === 'animation' && removed.has(h.animationId)) {
              h.action = 'info';
              h.text = '原绑定动画已删除，请重新配置热点动作';
              delete h.animationId;
              delete h.targetId;
            }
          }
        patches.set(e.id, {
          ...patches.get(e.id),
          id: e.id,
          props: {
            ...patches.get(e.id)?.props,
            component: { ...component, overrides: { ...component.overrides, tour: next } },
          },
        });
      }
      if (e.eventBindings)
        patches.set(e.id, {
          ...patches.get(e.id),
          id: e.id,
          eventBindings: e.eventBindings.map((c) => pruneEventConfig(c, removed)!),
        });
      for (const key of ['mediaEnd', 'dropActions', 'eventActions'] as const) {
        const config = pruneEventConfig(e[key], removed);
        if (JSON.stringify(config) !== JSON.stringify(e[key]))
          patches.set(e.id, { ...patches.get(e.id), id: e.id, [key]: config });
      }
      if (
        dataClickActions(e).some(
          (a) => a.type === 'animation' && a.animationIds.some((id) => removed.has(id)),
        )
      ) {
        if (e.locked) throw Error('数据点击触发源已锁定');
        const props = structuredClone({ ...e.props, ...patches.get(e.id)?.props });
        const w = props.teachingWidget ?? (props.component as any)?.overrides?.widget;
        for (const key of Object.keys(w.data.events))
          w.data.events[key] = w.data.events[key].flatMap((a: MediaEndAction) =>
            a.type === 'animation'
              ? ((ids: string[]) => (ids.length ? [{ ...a, animationIds: ids }] : []))(
                  a.animationIds.filter((id) => !removed.has(id)),
                )
              : [a],
          );
        patches.set(e.id, { ...patches.get(e.id), id: e.id, props });
      }
      let changed = false;
      const rules = textInteractionsOf(e).flatMap((b) => {
        if (b.mode !== 'animation') return [b];
        const ids = b.animationIds ?? [
          b.animationId!,
          ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
        ];
        if (!ids.some((id) => removed.has(id))) return [b];
        changed = true;
        const remaining = ids.filter((id) => !removed.has(id));
        if (!remaining.length) return [];
        if (b.animationIds) return [{ ...b, animationId: remaining[0], animationIds: remaining }];
        return [{ ...b, animationId: remaining[0], alternateAnimationId: remaining[1] }];
      });
      if (changed) {
        if (e.locked) throw Error('引用该动画的触发源已锁定，未删除动画');
        patches.set(e.id, {
          ...patches.get(e.id),
          id: e.id,
          textInteractions: rules.length ? rules : undefined,
          clickBehavior: undefined,
        });
      }
    }
  return [...patches.values()];
}
