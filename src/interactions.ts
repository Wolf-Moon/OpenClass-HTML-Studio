import { makeAnimation } from './animationPresets.js';
import type { CanvasElement, Slide, TextInteraction, Project } from './model.js';

export function textInteractionsOf(e: CanvasElement): TextInteraction[] {
  return e.textInteractions ?? (e.clickBehavior ? [e.clickBehavior] : []);
}
/** Convert legacy commands into ordinary animations, without changing unrelated targets. */
export function unifyTextInteractions(slide: Slide, targetIds?: Set<string>): Slide {
  const elements = [...slide.elements];
  for (const source of slide.elements) {
    let changed = false;
    const rules = textInteractionsOf(source).map((b) => {
      if (b.mode === 'animation' || (targetIds && !targetIds.has(b.targetId))) return b;
      const index = elements.findIndex((e) => e.id === b.targetId);
      if (index < 0) return b;
      const target = elements[index];
      const animations = [...(target.animations ?? [])];
      const add = (preset: string) => {
        const a = makeAnimation(
          preset,
          target.id,
          Math.max(-1, ...animations.map((a) => a.order)) + 1,
        );
        animations.push(a);
        return a;
      };
      const a = add(b.mode === 'move' ? 'line' : 'appear');
      if (b.mode === 'move') {
        a.name = '词语触发位移';
        a.duration = Math.max(100, b.duration ?? 500);
        a.tracks = [
          {
            property: 'x',
            keys: [
              { time: 0, value: 0 },
              { time: 1, value: b.dx ?? 0 },
            ],
          },
          {
            property: 'y',
            keys: [
              { time: 0, value: 0 },
              { time: 1, value: b.dy ?? 0 },
            ],
          },
        ];
      }
      const alternateAnimationId = b.mode === 'toggle' ? add('disappear').id : undefined;
      elements[index] = { ...target, animations };
      changed = true;
      return {
        version: 1 as const,
        targetId: b.targetId,
        mode: 'animation' as const,
        initialHidden: false,
        word: b.word,
        occurrence: b.occurrence,
        ...(b.hotspotId ? { hotspotId: b.hotspotId } : {}),
        animationId: a.id,
        ...(alternateAnimationId ? { alternateAnimationId } : {}),
      };
    });
    if (changed) {
      const index = elements.findIndex((e) => e.id === source.id);
      elements[index] = { ...elements[index], clickBehavior: undefined, textInteractions: rules };
    }
  }
  return { ...slide, elements };
}
export function interactionHotspots(
  project: Project | undefined,
  e: CanvasElement,
): { id: string; label: string }[] {
  if (!project || e.type !== 'component') return [];
  const instance = e.props.component as
    { definitionId: string; overrides: Record<string, unknown> } | undefined;
  const d =
    instance &&
    (
      project.componentDefinitions as
        Record<string, import('./components/model').ComponentDefinition> | undefined
    )?.[instance.definitionId];
  if (!d?.hotspot) return [];
  const parameter = d.parameters.find((p) => p.key === d.hotspot!.parameter);
  const values = instance!.overrides[d.hotspot.parameter] ?? parameter?.default;
  return Array.isArray(values) ? values : [];
}
export function interactionProblem(
  source: CanvasElement,
  slide: Slide,
  project?: Project,
): string | undefined {
  const list = textInteractionsOf(source),
    ranges: { start: number; end: number }[] = [];
  if (list.length > 32) return '每个文本框最多32个词语交互';
  for (const b of list) {
    const target = slide.elements.find((e) => e.id === b.targetId);
    if (['audio', 'video'].includes(source.type)) return '媒体控件不能作为动画触发源';
    if (source.type !== 'text' && b.word) return '只有文字可以绑定关键词';
    if (
      source.type === 'component' &&
      (!b.hotspotId || !interactionHotspots(project, source).some((h) => h.id === b.hotspotId))
    )
      return '请选择组件中存在的热点';
    if (b.hotspotId) {
      if (list.filter((r) => r.hotspotId === b.hotspotId).length > 1)
        return '同一热点只能绑定一个动画序列';
    }
    if (!target || target.id === source.id) return '请指定同页的另一个目标对象';
    if (!source.visible || !target.visible) return '交互源和目标必须在编辑器中可见';
    if (target.type === 'component') return '此点击交互暂不控制组件，请使用组件自身交互';
    if (
      b.mode === 'animation' &&
      !target.animations?.some((a) => a.id === b.animationId && a.enabled)
    )
      return '请选择目标对象中已启用的动画';
    if (
      b.alternateAnimationId &&
      !target.animations?.some(
        (a) => a.id === b.alternateAnimationId && a.enabled && a.category === 'exit',
      )
    )
      return '请选择已启用的退出动画';
    if (
      b.alternateAnimationId &&
      !target.animations?.some((a) => a.id === b.animationId && a.category === 'enter')
    )
      return '再次点击退出需要配对进入动画';
    if (
      b.mode === 'animation' &&
      slide.elements.some((s) =>
        textInteractionsOf(s.id === source.id ? source : s).some(
          (r) => r.targetId === target.id && r.mode !== 'animation',
        ),
      )
    )
      return '同一目标不能混用动画触发器与显示/移动交互';
    if (
      (b.mode !== 'animation' && target.animations?.some((a) => a.enabled)) ||
      (target.reveal?.step ?? 0) > 0
    )
      return '目标已有页面点击动画或出现步骤，请先移除，避免任意点击触发';
    if (
      b.animationIds &&
      b.animationIds.some((id) => !target.animations?.some((a) => a.id === id && a.enabled))
    )
      return '序列包含已删除或停用的动画';
    if (source.groupId || (source.action && source.action.type !== 'none'))
      return '请先解除源对象组合或已有点击动作';
    if (source.type === 'component') continue;
    const text = source.type === 'text' ? (source.props.text ?? '') : '整个对象';
    let start = 0;
    if (b.word) {
      if (b.word.includes('\n')) return '触发词语不能跨段';
      let from = 0;
      for (let i = 0; i < (b.occurrence ?? 1); i++) {
        start = text.indexOf(b.word, from);
        if (start < 0) return '源文字中找不到指定词语及出现次数，请修复词语绑定';
        from = start + b.word.length;
      }
    }
    const end = b.word ? start + b.word.length : text.length;
    if (ranges.some((r) => start < r.end && end > r.start)) return '多个交互的触发词语范围不能重叠';
    ranges.push({ start, end });
  }
}

/** Self-contained runtime shared by playback preview and file HTML. */
export function mountTextInteractions(
  scene: HTMLElement,
  playAnimation: (id: string, restart?: boolean) => boolean | void = () => false,
) {
  const cleanup: (() => void)[] = [];
  const nodes = new Map(
    Array.from(scene.querySelectorAll<HTMLElement>('[data-object]')).map((n) => [
      n.dataset.object!,
      n,
    ]),
  );
  const targets = new Map<HTMLElement, boolean>();
  const moves = new Map<HTMLElement, { left: string; top: string; animation?: Animation }>();
  scene.querySelectorAll<HTMLElement>('[data-click-behavior]').forEach((source) => {
    const data = JSON.parse(source.dataset.clickBehavior!);
    (Array.isArray(data) ? data : [data]).forEach((b) => {
      const target = nodes.get(b.targetId);
      if (!target) return;
      let trigger: HTMLElement = source;
      if (b.hotspotId) {
        const hotspot = Array.from(source.querySelectorAll<HTMLElement>('[data-hotspot]')).find(
          (n) =>
            n.closest('[data-component]') === source &&
            JSON.parse(n.dataset.hotspot!).id === b.hotspotId,
        );
        if (!hotspot) return;
        trigger = hotspot;
      }
      let sequenceIndex = 0;
      if (b.word) {
        let occurrence = 0,
          found = false;
        const paragraphs = Array.from(source.querySelectorAll('[data-paragraph-text]'));
        for (const root of paragraphs.length ? paragraphs : [source]) {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
            texts: Text[] = [];
          let n: Node | null;
          while ((n = walker.nextNode()))
            if (!n.parentElement?.closest('.list-marker')) texts.push(n as Text);
          const text = texts.map((n) => n.data).join('');
          let from = 0,
            index: number;
          while ((index = text.indexOf(b.word, from)) !== -1) {
            from = index + b.word.length;
            if (++occurrence !== (b.occurrence ?? 1)) continue;
            const point = (offset: number): [Node, number] => {
              for (const n of texts) {
                if (offset <= n.length) return [n, offset];
                offset -= n.length;
              }
              return [root, root.childNodes.length];
            };
            const range = document.createRange();
            range.setStart(...point(index));
            range.setEnd(...point(index + b.word.length));
            const span = document.createElement('span');
            span.dataset.wordTrigger = 'true';
            span.append(range.extractContents());
            range.insertNode(span);
            trigger = span;
            found = true;
            cleanup.push(() => {
              span.replaceWith(...Array.from(span.childNodes));
              source.normalize();
            });
            break;
          }
          if (found) break;
        }
        if (!found) return;
      }
      if (['show', 'toggle'].includes(b.mode) && !targets.has(target)) {
        targets.set(target, target.inert);
        target.dataset.interactionHidden = 'true';
        target.inert = true;
      }
      const previous = {
        role: trigger.getAttribute('role'),
        tabindex: trigger.getAttribute('tabindex'),
        style: trigger.getAttribute('style'),
      };
      trigger.setAttribute('role', 'button');
      trigger.tabIndex = 0;
      trigger.style.cursor = 'pointer';

      const activate = (event: Event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (b.mode === 'animation') {
          if (b.animationIds) {
            const restart = sequenceIndex >= b.animationIds.length;
            if (restart && b.completion !== 'restart') return;
            const next = restart ? 0 : sequenceIndex;
            if (playAnimation(b.animationIds[next], restart) !== false) sequenceIndex = next + 1;
            return;
          }
          playAnimation(
            b.alternateAnimationId && getComputedStyle(target).visibility !== 'hidden'
              ? b.alternateAnimationId
              : b.animationId,
          );
          return;
        }
        if (b.mode === 'move') {
          if (target.dataset.interactionHidden === 'true') return;
          let move = moves.get(target);
          if (move?.animation?.playState === 'running') return;
          if (!move) {
            move = { left: target.style.left, top: target.style.top };
            moves.set(target, move);
          }
          const fromX = parseFloat(target.style.left) || 0,
            fromY = parseFloat(target.style.top) || 0;
          const x = Math.max(-100000, Math.min(100000, fromX + b.dx)),
            y = Math.max(-100000, Math.min(100000, fromY + b.dy));
          target.style.left = x + 'px';
          target.style.top = y + 'px';
          const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : b.duration;
          if (duration > 0)
            move.animation = target.animate(
              [
                { left: fromX + 'px', top: fromY + 'px' },
                { left: x + 'px', top: y + 'px' },
              ],
              { duration, easing: 'ease-in-out' },
            );
          return;
        }
        const hidden = b.mode === 'toggle' ? target.dataset.interactionHidden !== 'true' : false;
        target.dataset.interactionHidden = String(hidden);
        target.inert = hidden;
        if (hidden)
          target.querySelectorAll<HTMLMediaElement>('audio,video').forEach((m) => m.pause());
      };
      const key = (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') activate(event);
      };
      trigger.addEventListener('click', activate);
      trigger.addEventListener('keydown', key);
      cleanup.push(() => {
        trigger.removeEventListener('click', activate);
        trigger.removeEventListener('keydown', key);
        for (const [name, value] of Object.entries(previous)) {
          if (value === null) trigger.removeAttribute(name);
          else trigger.setAttribute(name, value);
        }
      });
    });
  });
  return () => {
    moves.forEach((m, t) => {
      m.animation?.cancel();
      t.style.left = m.left;
      t.style.top = m.top;
    });
    cleanup.reverse().forEach((fn) => fn());
    targets.forEach((inert, target) => {
      delete target.dataset.interactionHidden;
      target.inert = inert;
    });
  };
}
