import { configurePopup, validatePopup, type PopupOptions } from './popup.js';
import type { Project, CanvasElement, TextInteraction } from './model.js';
export type MediaEndAction = { popup?: PopupOptions } & (
  | { type: 'resetPage' | 'previous' | 'next' | 'back' }
  | import('./components/data.js').DataAction
  | { type: 'sequence'; sequenceId: string }
  | { type: 'animation'; targetId: string; animationIds: string[] }
  | { type: 'show' | 'hide' | 'toggle'; targetId: string }
  | { type: 'media'; assetId: string }
  | { type: 'page' | 'pagePopup'; targetId: string }
  | { type: 'url'; url: string }
);
export type MediaEnd = {
  version: 1;
  actions: MediaEndAction[];
  rounds?: MediaEndAction[][];
  completion?: 'stop' | 'restart';
  word?: string;
  occurrence?: number;
  hotspotId?: string;
  trigger?: 'click' | 'drop' | 'ended' | 'sceneEnter' | 'sceneLeave' | 'hotspot' | 'viewComplete';
  sourceId?: string;
  condition?: import('./components/data.js').DataExpression;
};
export function validateMediaEnd(value: unknown): asserts value is MediaEnd {
  const v = value as MediaEnd;
  if (!v || v.version !== 1 || !Array.isArray(v.actions) || v.actions.length > 256)
    throw Error('媒体结束动作配置无效');
  if (v.rounds !== undefined) {
    if (!Array.isArray(v.rounds) || v.rounds.length > 32) throw Error('事件轮次数量无效');
    for (const actions of v.rounds) validateMediaEnd({ version: 1, actions });
  }
  if (v.completion !== undefined && !['stop', 'restart'].includes(v.completion))
    throw Error('事件结束策略无效');
  if (v.word !== undefined && (typeof v.word !== 'string' || !v.word || v.word.length > 200))
    throw Error('触发词语无效');
  if (
    v.trigger !== undefined &&
    !['click', 'drop', 'ended', 'sceneEnter', 'sceneLeave', 'hotspot', 'viewComplete'].includes(
      v.trigger,
    )
  )
    throw Error('事件类型无效');
  if (
    v.occurrence !== undefined &&
    (!Number.isInteger(v.occurrence) || v.occurrence < 1 || v.occurrence > 10000)
  )
    throw Error('关键词出现位置无效');
  for (const id of [v.hotspotId, v.sourceId])
    if (id !== undefined && (typeof id !== 'string' || !id || id.length > 128))
      throw Error('事件来源无效');
  for (const a of v.actions) {
    if (!a || typeof a !== 'object') throw Error('事件动作无效');
    if (
      a.type === 'updateData' &&
      (!/^(global|page)\./.test(a.variable) ||
        ![
          'set',
          'increment',
          'push',
          'pop',
          'insert',
          'remove',
          'clear',
          'setKey',
          'deleteKey',
        ].includes(a.operation))
    )
      throw Error('变量操作无效');
    if (
      a.type === 'sequence' &&
      (typeof a.sequenceId !== 'string' || !a.sequenceId || a.sequenceId.length > 128)
    )
      throw Error('子序列引用无效');
    if (a.popup) validatePopup(a.popup);
    if (
      !a ||
      ![
        'resetPage', 'previous', 'next', 'back',
        'updateData',
        'sequence',
        'animation',
        'show',
        'hide',
        'toggle',
        'media',
        'page',
        'pagePopup',
        'url',
      ].includes(a.type)
    )
      throw Error('未知媒体结束动作');
    if (
      ['animation', 'show', 'hide', 'toggle', 'page', 'pagePopup'].includes(a.type) &&
      (!('targetId' in a) || typeof a.targetId !== 'string' || a.targetId.length > 128)
    )
      throw Error('结束动作目标无效');
    if (
      a.type === 'animation' &&
      (!Array.isArray(a.animationIds) ||
        a.animationIds.length > 100 ||
        a.animationIds.some((id) => typeof id !== 'string'))
    )
      throw Error('结束动画序列无效');
    if (a.type === 'media' && (typeof a.assetId !== 'string' || a.assetId.length > 128))
      throw Error('结束媒体素材无效');
    if (a.type === 'url' && (typeof a.url !== 'string' || !/^https?:\/\//i.test(a.url)))
      throw Error('结束动作链接需完整http/https地址');
  }
}
export function dataClickActions(e: CanvasElement, p?: Project): MediaEndAction[] {
  const i = e.props.component as any;
  const definition = (p?.componentDefinitions as any)?.[i?.definitionId] as any;
  const w =
    e.props.teachingWidget ??
    i?.overrides?.widget ??
    definition?.parameters?.find((v: any) => v.type === 'teachingWidget')?.default;
  return w?.data?.events ? (Object.values(w.data.events).flat() as MediaEndAction[]) : [];
}
export function mediaEndProblems(
  p: Project,
  onIssue?: (slideId: string, objectId: string, message: string) => void,
) {
  const errors: string[] = [];
  for (const s of p.slides)
    for (const e of s.elements)
      for (const a of [...allEventActions(e), ...dataClickActions(e, p)]) {
        const start = errors.length;
        if (a.type === 'sequence') {
          if (!s.sequences?.sub.some((v) => v.id === a.sequenceId && v.entries.length))
            errors.push('子序列不存在或为空');
        } else if (a.type === 'animation') {
          const target = s.elements.find((e) => e.id === a.targetId);
          if (
            !a.animationIds.length ||
            a.animationIds.some((id) => !target?.animations?.some((n) => n.id === id && n.enabled))
          )
            errors.push('媒体结束动画目标缺失或未选择有效动画');
        } else if (
          ['show', 'hide', 'toggle'].includes(a.type) &&
          'targetId' in a &&
          !s.elements.some((e) => e.id === a.targetId)
        )
          errors.push('媒体结束显隐目标不存在');
        else if (
          (a.type === 'page' || a.type === 'pagePopup') &&
          !p.slides.some((s) => s.id === a.targetId)
        )
          errors.push('媒体结束目标页面不存在');
        else if (
          a.type === 'media' &&
          !/^data:(audio|video|image)\//.test(p.assets[a.assetId] ?? '')
        )
          errors.push('媒体结束弹窗素材不存在或类型不支持');
        for (const message of errors.slice(start)) onIssue?.(s.id, e.id, message);
      }
  return errors;
}
/** Serialized into offline HTML; all content is JSON / DOM, never user scripts. */
export function mountMediaEnd(
  scene: HTMLElement,
  resources: string[],
  hooks: {
    trigger: (id: string, restart: boolean) => boolean;
    running: (id: string) => boolean;
    navigate: (id: string) => void;
    navigateRelative?: (type:'previous'|'next'|'back') => void;
    popupPage: (id: string, host: HTMLElement) => (() => void) | undefined;
    report: (s: string) => void;
    refreshData?: () => void;
    data?: ReturnType<ReturnType<typeof import('./hostData.js').hostDataRuntime>['page']>;
  },
  popupUI: typeof configurePopup = configurePopup,
) {
  const abort = new AbortController();
  let disposed = false;
  const cleanups = new Set<() => void>();
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 16));
  function popup(a: any): Promise<void> {
    return new Promise((resolve) => {
      const modal = document.createElement('dialog');
      modal.setAttribute('aria-label', '媒体结束动作窗口');
      modal.style.cssText =
        'max-width:90vw;max-height:90vh;border:0;border-radius:12px;padding:18px;background:#152238;color:white';
      const close = document.createElement('button');
      close.textContent = '关闭';
      // Unified popup controls are installed after content.
      const host = document.createElement('div');
      modal.append(host);
      let pageDispose: (() => void) | undefined;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        pageDispose?.();
        modal.querySelectorAll('audio,video').forEach((n) => (n as HTMLMediaElement).pause());
        modal.remove();
        cleanups.delete(finish);
        resolve();
      };
      cleanups.add(finish);
      const requestClose = () => configureClose();
      let configureClose = finish;
      close.onclick = requestClose;
      modal.oncancel = (e) => {
      if (e.target !== e.currentTarget) return;
        e.preventDefault();
        requestClose();
      };
      document.body.append(modal);
      modal.showModal();
      if (a.type === 'pagePopup') {
        host.style.cssText = 'position:relative;width:80vw;height:70vh';
        pageDispose = hooks.popupPage(a.targetId, host);
      } else if (a.type === 'url') {
        const link = document.createElement('a');
        link.href = a.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = '打开外部网页';
        link.style.color = '#8dc5ff';
        host.append(link);
      } else {
        const src = resources[a.resource];
        if (!src) {
          hooks.report('结束动作媒体资源缺失');
          finish();
          return;
        }
        const tag = src.startsWith('data:image/')
          ? 'img'
          : src.startsWith('data:audio/')
            ? 'audio'
            : 'video';
        const media = document.createElement(tag);
        media.style.cssText =
          tag === 'audio' ? 'width:320px;height:54px' : 'max-width:80vw;max-height:70vh';
        media.src = src;
        host.append(media);
        if (media instanceof HTMLMediaElement) {
          media.controls = true;
          if (a.popup === undefined) media.addEventListener('ended', finish, { once: true });
          void media.play().catch(() => hooks.report('请点击弹窗播放按钮继续'));
        }
      }
      configureClose = popupUI(modal, finish, a.popup);
      if (a.popup) host.style.cssText = 'position:relative;width:100%;height:100%;overflow:auto';
    });
  }
  const jobs = Array.from(
    scene.querySelectorAll<HTMLElement>('[data-object],[data-trigger-actions]'),
  ).flatMap((node) => {
    const jobs: { node: HTMLElement; attribute: string; config: MediaEnd }[] = [];
    for (const attribute of ['mediaEnd', 'triggerActions', 'dropActions', 'eventActions'])
      if (node.dataset[attribute] && node.dataset[attribute] !== 'null')
        jobs.push({ node, attribute, config: JSON.parse(node.dataset[attribute]!) });
    for (const config of JSON.parse(node.dataset.eventBindings ?? '[]'))
      jobs.push({ node, attribute: 'eventBindings', config });
    return jobs;
  });
  jobs.forEach(({ node, attribute, config }) => {
    const drop = attribute === 'dropActions' || config.trigger === 'drop';
    const clickable = !drop && attribute !== 'mediaEnd' && config.trigger !== 'ended';
    let media: HTMLElement | null = clickable || drop ? node : node.querySelector('audio:not([data-skin-media]),video:not([data-skin-media])');
    if (config.hotspotId)
      media =
        Array.from(node.querySelectorAll<HTMLElement>('[data-hotspot]')).find(
          (n) => JSON.parse(n.dataset.hotspot!).id === config.hotspotId,
        ) ?? null;
    if (config.word) {
      let occurrence = 0,
        found = false;
      const paragraphs = Array.from(node.querySelectorAll('[data-paragraph-text]'));
      for (const root of paragraphs.length ? paragraphs : [node]) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
          texts: Text[] = [];
        let n: Node | null;
        while ((n = walker.nextNode()))
          if (!n.parentElement?.closest('.list-marker')) texts.push(n as Text);
        const text = texts.map((n) => n.data).join('');
        let from = 0,
          index: number;
        while ((index = text.indexOf(config.word, from)) !== -1) {
          from = index + config.word.length;
          if (++occurrence !== (config.occurrence ?? 1)) continue;
          const point = (offset: number): [Node, number] => {
            for (const n of texts) {
              if (offset <= n.length) return [n, offset];
              offset -= n.length;
            }
            return [root, root.childNodes.length];
          };
          const range = document.createRange();
          range.setStart(...point(index));
          range.setEnd(...point(index + config.word.length));
          const span = document.createElement('span');
          span.dataset.wordTrigger = 'true';
          span.tabIndex = 0;
          span.setAttribute('role', 'button');
          span.append(range.extractContents());
          range.insertNode(span);
          media = span;
          found = true;
          cleanups.add(() => {
            span.replaceWith(...Array.from(span.childNodes));
            node.normalize();
          });
          break;
        }
        if (found) break;
      }
      if (!found) return;
    }

    if (clickable)
      media?.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            media?.click();
          }
        },
        { signal: abort.signal },
      );
    if (!media) return;
    let running = false;

    let count = 0;
    if (drop) {
      delete node.dataset.dropCount;
      cleanups.add(() => {
        delete node.dataset.dropCount;
      });
    }
    const rounds = config.rounds?.length ? config.rounds : [config.actions];
    // Event bindings react to a successful drop; their conditions are evaluated
    // after preceding bindings (which may update variables). Legacy dropActions
    // retain their pre-drop permission/completion guard.
    if (drop && attribute !== 'eventBindings') {
      const host = node as any;
      host.openclassDropGuards ??= [];
      const guard = (targetId?: string) =>
        (config.sourceId && config.sourceId !== targetId) ||
        (!running &&
          !(config.completion === 'stop' && count >= rounds.length) &&
          (!config.condition || !!hooks.data?.evaluate(config.condition)));
      host.openclassDropGuards.push(guard);
      cleanups.add(() => {
        host.openclassDropGuards = host.openclassDropGuards.filter((g: unknown) => g !== guard);
      });
    }
    media.addEventListener(
      drop
        ? 'openclass-drop'
        : clickable
          ? config.trigger && !['click', 'drop', 'ended'].includes(config.trigger)
            ? 'openclass-panorama-event'
            : 'click'
          : 'ended',
      async (event) => {
        if (drop && config.sourceId && config.sourceId !== (event as CustomEvent).detail?.targetId)
          return;
        if (config.trigger && !['click', 'drop', 'ended'].includes(config.trigger)) {
          const detail = (event as CustomEvent).detail;
          if (
            detail?.type !== config.trigger ||
            (config.sourceId && config.sourceId !== (detail.hotspotId ?? detail.sceneId))
          )
            return;
        }
        if (clickable && event.type === 'click') {
          event.stopPropagation();
          if (config.word || config.hotspotId) event.stopImmediatePropagation();
        }
        if (
          disposed ||
          running ||
          scene.hidden ||
          (!drop && node.closest('[inert]')) ||
          (!drop && getComputedStyle(node).visibility === 'hidden')
        )
          return;
        try {
          const enabled = !config.condition || !!hooks.data?.evaluate(config.condition);
          if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic', {detail:{page:scene.dataset.slide,object:node.dataset.object,trigger:config.trigger,condition:enabled}}));
          if (!enabled) return;
        } catch (e) {
          if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic',{detail:{page:scene.dataset.slide,object:node.dataset.object,error:String(e)}}));
          hooks.report(String(e));
          return;
        }
        if (count >= rounds.length && config.completion === 'stop') return;
        const actions = rounds[count % rounds.length];
        if (actions.length === 1 && actions[0].type === 'sequence' && rounds.length === 1) {
          if (hooks.trigger('sequence:' + actions[0].sequenceId, false)) {
            count++;
            if (drop) node.dataset.dropCount = String(count);
          }
          return;
        }
        running = true;
        try {
          for (const a of actions) {
            if (disposed || scene.hidden) break;
            if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic', {detail:{page:scene.dataset.slide,object:node.dataset.object,action:a.type,target:'targetId' in a ? a.targetId : undefined}}));
            if (a.type === 'resetPage') {
              hooks.navigate(scene.dataset.slide!);
              break;
            } else if (a.type === 'previous' || a.type === 'next' || a.type === 'back') {
              hooks.navigateRelative?.(a.type);
              break;
            } else if (a.type === 'updateData') {
              if (!hooks.data) throw Error('变量系统未加载');
              const before = (window as any).__openclassDiagnostic ? structuredClone(hooks.data.evaluate({variable:a.variable})) : undefined;
              hooks.data.update(a);
              if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic', {detail:{page:scene.dataset.slide,object:node.dataset.object,variable:a.variable,before,after:hooks.data.evaluate({variable:a.variable})}}));
              hooks.refreshData?.();
            } else if (a.type === 'sequence') {
              const id = 'sequence:' + a.sequenceId;
              if (!hooks.trigger(id, false)) throw Error('子序列忙碌或不可用');
              while (!disposed && hooks.running(id)) await wait();
            } else if (a.type === 'animation') {
              for (const [i, id] of a.animationIds.entries()) {
                if (disposed) break;
                if (!hooks.trigger(id, i === 0))
                  throw Error('结束动画无法启动：目标隐藏、忙碌或动画失效');
                while (!disposed && hooks.running(id)) await wait();
              }
            } else if (a.type === 'show' || a.type === 'hide' || a.type === 'toggle') {
              const target = Array.from(scene.querySelectorAll<HTMLElement>('[data-object]')).find(
                (n) => n.dataset.object === a.targetId,
              );
              if (target) {
                const hide =
                  a.type === 'hide' ||
                  (a.type === 'toggle' &&
                    getComputedStyle(target).visibility !== 'hidden' &&
                    getComputedStyle(target).display !== 'none');
                target.dataset.interactionHidden = String(hide);
                target.hidden = false;
                target.style.display = 'block';
                target.style.visibility = hide ? 'hidden' : 'visible';
                target.inert = hide;
              }
            } else if (a.type === 'page') {
              hooks.navigate(a.targetId);
              break;
            } else if (a.type === 'url') {
              const opened = window.open('about:blank', '_blank');
              if (opened) {
                opened.opener = null;
                opened.location.replace(a.url);
              } else await popup(a);
            } else await popup(a);
          }
          count++;
          if (drop) node.dataset.dropCount = String(count);
        } catch (e) {
          if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic',{detail:{page:scene.dataset.slide,object:node.dataset.object,error:String(e)}}));
          hooks.report(String(e));
        } finally {
          running = false;
        }
      },
      { signal: abort.signal },
    );
  });
  return () => {
    disposed = true;
    abort.abort();
    for (const close of [...cleanups]) close();
  };
}

export function mediaEndAnimationBindings(e: CanvasElement): TextInteraction[] {
  return [...allEventActions(e), ...dataClickActions(e)].flatMap((a) =>
    a.type === 'animation' && a.animationIds.length
      ? [
          {
            version: 1,
            mode: 'animation',
            targetId: a.targetId,
            animationId: a.animationIds[0],
            animationIds: a.animationIds,
            hotspotId: '媒体播放完成',
          } as TextInteraction,
        ]
      : [],
  );
}

export function allEventActions(e: CanvasElement): MediaEndAction[] {
  return [e.mediaEnd, e.dropActions, e.eventActions, ...(e.eventBindings ?? [])].flatMap((c) =>
    c ? [...(c.actions ?? []), ...(c.rounds ?? []).flat()] : [],
  );
}

export function remapEventConfig(
  config: MediaEnd | undefined,
  ids: Map<string, string>,
  animations: Map<string, string>,
  oldPage?: string,
  newPage?: string,
): MediaEnd | undefined {
  if (!config) return config;
  const remap = (a: MediaEndAction): MediaEndAction => ({
    ...a,
    ...('targetId' in a
      ? {
          targetId: ['page', 'pagePopup'].includes(a.type)
            ? a.targetId === oldPage
              ? newPage!
              : a.targetId
            : (ids.get(a.targetId) ?? a.targetId),
        }
      : {}),
    ...(a.type === 'animation'
      ? { animationIds: a.animationIds.map((id) => animations.get(id) ?? id) }
      : {}),
  });
  return {
    ...config,
    sourceId:
      config.trigger === 'drop' && config.sourceId
        ? (ids.get(config.sourceId) ?? config.sourceId)
        : config.sourceId,
    actions: config.actions.map(remap),
    rounds: config.rounds?.map((r) => r.map(remap)),
  };
}
export function pruneEventConfig(
  config: MediaEnd | undefined,
  removed: Set<string>,
): MediaEnd | undefined {
  if (!config) return config;
  const clean = (actions: MediaEndAction[]) =>
    actions.flatMap<MediaEndAction>((a) =>
      a.type === 'animation'
        ? a.animationIds.filter((id) => !removed.has(id)).length
          ? [{ ...a, animationIds: a.animationIds.filter((id) => !removed.has(id)) }]
          : []
        : [a],
    );
  return { ...config, actions: clean(config.actions), rounds: config.rounds?.map(clean) };
}
