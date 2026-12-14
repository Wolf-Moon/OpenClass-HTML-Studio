export type PopupEffect = 'none' | 'fade' | 'zoom' | 'slide';
export type PopupOptions = {
  version: 1;
  x: number;
  y: number;
  width: number;
  height: number;
  enter: PopupEffect;
  exit: PopupEffect;
  resize: PopupEffect;
  duration: number;
  fitContent?: boolean;
  borderless?: boolean;
  closeOutside?: boolean;
  closeAfterMediaMs?: number;
  closeAfterMs?: number;
};
export const defaultPopup: PopupOptions = {
  version: 1,
  x: 10,
  y: 10,
  width: 80,
  height: 80,
  enter: 'fade',
  exit: 'fade',
  resize: 'zoom',
  duration: 250,
  fitContent: true,
};
export function validatePopup(p: PopupOptions) {
  if (!p || p.version !== 1) throw Error('弹窗版本无效');
  for (const key of ['fitContent', 'borderless', 'closeOutside'] as const)
    if (p[key] !== undefined && typeof p[key] !== 'boolean') throw Error('弹窗开关无效');
  if (
    p.closeAfterMediaMs !== undefined &&
    (!Number.isFinite(p.closeAfterMediaMs) ||
      p.closeAfterMediaMs < 0 ||
      p.closeAfterMediaMs > 600000)
  )
    throw Error('播放后关闭延时须为0～600000ms');
  if (
    p.closeAfterMs !== undefined &&
    (!Number.isFinite(p.closeAfterMs) || p.closeAfterMs < 0 || p.closeAfterMs > 600000)
  )
    throw Error('弹出后关闭延时须为0～600000ms');
  for (const k of ['x', 'y', 'width', 'height'] as const)
    if (!Number.isFinite(p[k]) || p[k] < 0 || p[k] > 100) throw Error('弹窗位置尺寸须为0～100%');
  if (p.width < 10 || p.height < 10 || p.x + p.width > 100 || p.y + p.height > 100)
    throw Error('弹窗须在可视范围内且尺寸至少10%');
  if (
    !Number.isFinite(p.duration) ||
    p.duration < 0 ||
    p.duration > 5000 ||
    [p.enter, p.exit, p.resize].some((v) => !['none', 'fade', 'zoom', 'slide'].includes(v))
  )
    throw Error('弹窗动画无效');
}
/** Serialized with player; no external closures. */
export function configurePopup(node: HTMLElement, close: () => void, options?: PopupOptions) {
  const config = options?.borderless ? { ...options, closeOutside: true } : options;
  const decorated = node as HTMLElement & {
    popupDecoration?: { border: string; background: string; boxShadow: string; padding: string };
  };
  decorated.popupDecoration ??= {
    border: node.style.border,
    background: node.style.background,
    boxShadow: node.style.boxShadow,
    padding: node.style.padding,
  };
  Object.assign(node.style, decorated.popupDecoration);
  node.style.boxSizing = 'border-box';
  node.style.paddingTop = 'calc(var(--oc-popup-size,44px) + 12px)';
  node.style.overflow='hidden';
  node.style.maxWidth = '100%';
  node.style.maxHeight = '100%';
  if (config) {
    node.style.inset = 'auto';
    node.style.left = config.x + '%';
    node.style.top = config.y + '%';
    node.style.width = config.width + '%';
    node.style.height = config.height + '%';
    node.style.margin = '0';
    node.style.transform = 'none';
  }
  if (config?.borderless) {
    // The legacy name means chrome-free, not transparent. Keep the popup surface.
    node.style.padding = decorated.popupDecoration.padding;
  }
  const doc = document as Document & { openClassPopupStack?: { node: HTMLElement }[] };
  const stack = doc.openClassPopupStack ?? (doc.openClassPopupStack = []);
  const entry = { node };
  stack.push(entry);
  let closing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lifetimeTimer: ReturnType<typeof setTimeout> | undefined;
  let observer: MutationObserver | undefined;
  let content: HTMLElement | undefined;
  const cleanup = () => {
    const index = stack.indexOf(entry);
    if (index >= 0) stack.splice(index, 1);
    clearTimeout(timer);
    clearTimeout(lifetimeTimer);
    document.removeEventListener('pointerdown', outside, true);
    node.removeEventListener('ended', ended, true);
    node.removeEventListener('play', playing, true);
    observer?.disconnect();
  };
  const playing = () => clearTimeout(timer);
  const ended = (event: Event) => {
    if (config?.closeAfterMediaMs === undefined || !(event.target instanceof HTMLMediaElement))
      return;
    clearTimeout(timer);
    timer = setTimeout(requestClose, config.closeAfterMediaMs);
  };
  const outside = (event: PointerEvent) => {
    if (
      !config?.closeOutside ||
      !node.isConnected ||
      node.hidden ||
      stack.filter((e) => e.node.isConnected && !e.node.closest('[hidden]')).at(-1) !== entry
    )
      return;
    const windowBox = node.getBoundingClientRect();
    if (
      !node.contains(event.target as Node) ||
      event.clientX < windowBox.left ||
      event.clientX > windowBox.right ||
      event.clientY < windowBox.top ||
      event.clientY > windowBox.bottom
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      // Consume the click generated after this pointerdown, so closing cannot activate the slide behind it.
      const releaseClick = () => {
        document.removeEventListener('click', consume, true);
        document.removeEventListener('pointerdown', releaseClick, true);
        clearTimeout(release);
      };
      const consume = (click: MouseEvent) => {
        if (
          Math.abs(click.clientX - event.clientX) < 4 &&
          Math.abs(click.clientY - event.clientY) < 4
        ) {
          click.preventDefault();
          click.stopImmediatePropagation();
        }
        releaseClick();
      };
      const release = setTimeout(releaseClick, 700);
      document.addEventListener('click', consume, true);
      document.addEventListener('pointerdown', releaseClick, { capture: true, once: true });
      requestClose();
    }
  };
  const play = (kind: string, reverse = false) => {
    if (
      kind === 'none' ||
      (document.getElementById('disable-motion') as HTMLInputElement | null)?.checked ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return Promise.resolve();
    const end = { opacity: 1, scale: '1', translate: '0 0' },
      start = {
        opacity: kind === 'fade' ? 0 : 1,
        scale: kind === 'zoom' ? '.75' : '1',
        translate: kind === 'slide' ? '0 40px' : '0 0',
      };
    const animation = node.animate(reverse ? [end, start] : [start, end], {
      duration: config?.duration ?? 200,
      easing: 'ease-out',
    });
    return animation.finished.catch(() => {});
  };
  const bar = document.createElement('div');
  bar.dataset.popupControls = 'true';
  const ui=getComputedStyle(document.documentElement),left=ui.getPropertyValue('--oc-popup-side').trim()==='left';
  bar.style.cssText = 'position:absolute;left:6px;right:6px;top:6px;z-index:2147483647;display:flex;gap:4px;justify-content:var(--oc-popup-align,flex-end)';
  bar.style.height='var(--oc-popup-size,44px)';
  bar.style[left?'paddingLeft':'paddingRight']='calc(var(--oc-popup-width,44px) + 6px)';
  if (config?.borderless) bar.style.display = 'none';
  const button = (label: string, text: string, fn: () => void) => {
    if (config?.borderless) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.title = label;
    b.style.cssText =
      'width:var(--oc-popup-width,44px);height:var(--oc-popup-size,44px);min-width:var(--oc-popup-width,44px);min-height:var(--oc-popup-size,44px);box-sizing:border-box;padding:0;font:22px/1 Arial;display:grid;place-items:center;border-radius:var(--oc-popup-radius,6px);background:var(--oc-popup-background,#fff);color:var(--oc-popup-color,#17233d);border:var(--oc-popup-border,1px solid #64748b);box-shadow:var(--oc-popup-shadow,none);cursor:pointer';
    b.onclick = (e) => {
      e.stopPropagation();
      fn();
    };
    if(label==='放大或还原弹窗')b.textContent=ui.getPropertyValue('--oc-popup-maximize').trim()||'□';
    if(label==='缩小弹窗')b.textContent=ui.getPropertyValue('--oc-popup-minimize').trim()||'−';
    if(label==='关闭弹窗'){b.textContent=ui.getPropertyValue('--oc-popup-symbol').trim()||'×';b.style.position='absolute';b.style.top='0';b.style[left?'left':'right']='0';const image=ui.getPropertyValue('--oc-popup-close-image').trim();if(image&&image!=='none'){b.textContent='';b.style.backgroundImage=image;b.style.backgroundSize='contain';b.style.backgroundPosition='center';b.style.backgroundRepeat='no-repeat';}}
    const imageKey=label==='放大或还原弹窗'?'maximize':label==='缩小弹窗'?'minimize':'';if(imageKey){const image=ui.getPropertyValue('--oc-popup-'+imageKey+'-image').trim();if(image&&image!=='none'){b.textContent='';b.style.backgroundImage=image;b.style.backgroundSize='contain';b.style.backgroundPosition='center';b.style.backgroundRepeat='no-repeat';}}
    bar.append(b);
  };
  let enlarged = false;
  const original = {
    width: node.style.width,
    height: node.style.height,
    left: node.style.left,
    top: node.style.top,
    transform: node.style.transform,
    inset: node.style.inset,
  };
  button('放大或还原弹窗', '□', () => {
    enlarged = !enlarged;
    Object.assign(
      node.style,
      enlarged
        ? { inset: '2%', width: '96%', height: '96%', left: '2%', top: '2%', transform: 'none' }
        : original,
    );
    void play(config?.resize ?? 'none');
  });
  button('缩小弹窗', '−', () => {
    enlarged = false;
    Object.assign(node.style, {
      inset: 'auto',
      width: '40%',
      height: '30%',
      left: '30%',
      top: '35%',
      transform: 'none',
    });
    void play(config?.resize ?? 'none');
  });
  const requestClose = () => {
    if (closing) return;
    closing = true;
    cleanup();
    void play(config?.exit ?? 'none', true).then(() => {
      if (node.contains(bar)) close();
    });
  };
  button('关闭弹窗', '×', requestClose);
  node.append(bar);
  const fit = () => {
    if (!node.isConnected || node.hidden || !node.contains(bar)) {
      cleanup();
      return;
    }
    if (!content) {
      content = document.createElement('div');
      content.dataset.popupContent = 'true';
      content.style.cssText =
        'width:100%;height:'+ (config?'100%':'auto') +';max-height:calc(90vh - var(--oc-popup-size,44px) - 40px);min-height:0;min-width:0;overflow:auto;position:relative;box-sizing:border-box';
      node.insertBefore(content, bar);
    }
    for (const child of Array.from(node.childNodes))
      if (child !== bar && child !== content) content.append(child);
    if (!config?.fitContent) return;
    for (const media of content.querySelectorAll<HTMLElement>('img,video,audio')) {
      const slide = media.closest('[data-slide]');
      if (slide && content.contains(slide)) continue;
      media.style.maxWidth = '100%';
      media.style.maxHeight = '100%';
      media.style.width = '100%';
      media.style.height = media.tagName === 'AUDIO' ? '54px' : '100%';
      media.style.objectFit = 'contain';
    }
    for (const child of Array.from(content.children))
      if (
        child instanceof HTMLElement &&
        !['IMG', 'VIDEO', 'AUDIO', 'P', 'H3'].includes(child.tagName)
      ) {
        child.style.width = '100%';
        child.style.height = '100%';
      }
  };
  fit();
  observer = new MutationObserver(() => {
    if (!node.isConnected || node.hidden || !node.contains(bar)) cleanup();
    else if (
      config?.fitContent &&
      Array.from(node.childNodes).some((n) => n !== bar && n !== content)
    )
      fit();
  });
  observer.observe(node, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  if (node.parentElement) observer.observe(node.parentElement, { childList: true });
  if (config?.closeOutside) document.addEventListener('pointerdown', outside, true);
  node.addEventListener('ended', ended, true);
  node.addEventListener('play', playing, true);
  if (config?.closeAfterMs !== undefined)
    lifetimeTimer = setTimeout(requestClose, config.closeAfterMs);
  void play(config?.enter ?? 'none');
  return requestClose;
}
