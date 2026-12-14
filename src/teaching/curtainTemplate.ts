import { createElement, type Slide } from '../model.js';
import { makeAnimation } from '../animationPresets.js';
/** Two clicks: close curtains and reveal era title, then reopen. Ordinary timeline supports undo. */
export function addCurtains(slide: Slide, title: string, width = 1920, height = 1080) {
  const start =
    Math.max(-1, ...slide.elements.flatMap((e) => e.animations?.map((a) => a.order) ?? [])) + 1;
  for (const [i, side] of ['left', 'right'].entries()) {
    const e = createElement('rectangle', slide.elements.length);
    e.name = side === 'left' ? '左幕布' : '右幕布';
    Object.assign(e, { x: (i * width) / 2, y: 0, width: width / 2 + 2, height });
    Object.assign(e.props, {
      fill: '#692534',
      strokeWidth: 0,
      gradient: { start: '#4d1827', end: '#963b4b', angle: 0 },
    });
    const enter = makeAnimation('fly-in', e.id, start + i, side, width / 2);
    enter.trigger = i ? 'with' : 'click';
    enter.duration = 800;
    const exit = makeAnimation('fly-out', e.id, start + 3 + i, side, width / 2);
    exit.trigger = i ? 'with' : 'click';
    exit.duration = 900;
    e.animations = [enter, exit];
    slide.elements.push(e);
  }
  const text = createElement('text', slide.elements.length);
  text.name = '时代标题';
  Object.assign(text, {
    x: width * 0.15,
    y: height * 0.38,
    width: width * 0.7,
    height: height * 0.2,
  });
  Object.assign(text.props, {
    text: title,
    fontSize: height * 0.09,
    color: '#ffe3aa',
    align: 'center',
    bold: true,
  });
  const show = makeAnimation('fade-in', text.id, start + 2);
  show.trigger = 'after';
  show.duration = 500;
  const hide = makeAnimation('fade-out', text.id, start + 5);
  hide.trigger = 'with';
  hide.duration = 250;
  text.animations = [show, hide];
  slide.elements.push(text);
}
