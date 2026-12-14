import { textInteractionsOf, unifyTextInteractions } from './interactions.js';
import { boundAnimationIds } from './animationOperations.js';
import { objectLabel } from './displayNames.js';
import type { Slide } from './model.js';
import { animationCore, type AnimationConfig } from './animationCore.js';
export interface AnimationReference {
  id: string;
  animationId: string;
  trigger: 'click' | 'with' | 'after';
  delay: number;
  duration?: number;
}
export interface AnimationSequence {
  id: string;
  name: string;
  entries: AnimationReference[];
  conflict: 'ignore' | 'restart' | 'queue';
}
export interface SequenceSet {
  version: 1;
  main: AnimationReference[];
  sub: AnimationSequence[];
}
export function validateSequences(value: unknown, slide: Slide) {
  const v = value as SequenceSet;
  if (!v || v.version !== 1 || !Array.isArray(v.main) || !Array.isArray(v.sub) || v.sub.length > 64)
    throw Error('动画序列配置无效');
  const definitions = slide.elements.flatMap((e) => e.animations ?? []),
    ids = new Set<string>();
  for (const s of [{ id: 'main', name: '主序列', entries: v.main, conflict: 'ignore' }, ...v.sub]) {
    if (
      !s ||
      typeof s.id !== 'string' ||
      !s.id ||
      s.id.length > 128 ||
      ids.has(s.id) ||
      typeof s.name !== 'string' ||
      s.name.length > 100 ||
      !['ignore', 'restart', 'queue'].includes(s.conflict) ||
      !Array.isArray(s.entries) ||
      s.entries.length > 512
    )
      throw Error('动画序列名称、编号或数量无效');
    ids.add(s.id);
    const entryIds = new Set<string>();
    const list = s.entries.map((r, i) => {
      const a = definitions.find((a) => a.id === r.animationId);
      if (
        !a ||
        !r.id ||
        entryIds.has(r.id) ||
        !['with', 'after', ...(s.id === 'main' ? ['click'] : [])].includes(r.trigger) ||
        !Number.isFinite(r.delay) ||
        r.delay < 0 ||
        r.delay > 60000 ||
        (r.duration !== undefined &&
          (!Number.isFinite(r.duration) || r.duration < 1 || r.duration > 60000))
      )
        throw Error('动画引用目标或时序无效');
      entryIds.add(r.id);
      return { ...a, ...r, id: r.id, order: i };
    });
    if (s.conflict === 'queue' && list.some(a => a.repeatForever)) throw Error('无限循环子序列不能排队，请选择忽略或重启');
    let problem = '';
    animationCore.schedule(list, (s) => (problem = s));
    if (problem) throw Error(problem);
  }
}
export function pruneSequences(
  value: SequenceSet | undefined,
  elements: Slide['elements'],
  previous: Slide['elements'] = elements,
) {
  if (!value) return value;
  const ids = new Set(elements.flatMap((e) => (e.animations ?? []).map((a) => a.id)));
  const previousIds = new Set(previous.flatMap((e) => (e.animations ?? []).map((a) => a.id)));
  const added = elements
    .flatMap((e) => e.animations ?? [])
    .filter((a) => !previousIds.has(a.id))
    .sort((a, b) => a.order - b.order)
    .map(reference);
  return {
    ...value,
    main: [...value.main.filter((r) => ids.has(r.animationId)), ...added],
    sub: value.sub.map((s) => ({ ...s, entries: s.entries.filter((r) => ids.has(r.animationId)) })),
  };
}
export function reference(a: AnimationConfig): AnimationReference {
  return {
    id: crypto.randomUUID(),
    animationId: a.id,
    trigger: a.trigger,
    delay: a.delay,
    duration: a.duration,
  };
}

/** Explicit, undoable conversion: every old click step becomes a separate event round. */
export function upgradeClickSequences(input: Slide): Slide {
  const slide = structuredClone(unifyTextInteractions(input)),
    bound = boundAnimationIds(slide);
  slide.sequences ??= {
    version: 1,
    main: slide.elements
      .flatMap((e) => e.animations ?? [])
      .filter((a) => !bound.has(a.id))
      .sort((a, b) => a.order - b.order)
      .map(reference),
    sub: [],
  };
  for (const e of slide.elements) {
    const old = textInteractionsOf(e);
    if (!old.length) continue;
    for (const b of old) {
      if (b.mode !== 'animation') throw Error('存在无法迁移的旧触发器，请先修复其目标');
      const ids = b.animationIds ?? [
        b.animationId!,
        ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
      ];
      const rounds = ids.map((id, i) => {
        const a = slide.elements.flatMap((e) => e.animations ?? []).find((a) => a.id === id);
        if (!a) throw Error('旧动画引用失效');
        const sequenceId = crypto.randomUUID();
        slide.sequences!.sub.push({
          id: sequenceId,
          name: (objectLabel(e, slide.elements) + ' · ' + (b.word ?? '点击') + ' ' + (i + 1)).slice(
            0,
            100,
          ),
          conflict: 'ignore',
          entries: [{ ...reference(a), trigger: 'with' }],
        });
        return [{ type: 'sequence' as const, sequenceId }];
      });
      e.eventBindings ??= [];
      if (e.eventBindings.length >= 128) throw Error('此对象已有128个事件绑定，无法继续合并');
      e.eventBindings.push({
        version: 1,
        trigger: 'click',
        word: b.word,
        occurrence: b.occurrence,
        hotspotId: b.hotspotId,
        actions: rounds[0],
        rounds,
        completion: b.completion ?? 'restart',
      });
    }
    delete e.textInteractions;
    delete e.clickBehavior;
  }
  validateSequences(slide.sequences, slide);
  return slide;
}
