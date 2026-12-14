import { createElement, createProject, type CanvasElement } from '../model.js';
import type { TeachingState } from './stateModel';
export function assemblyFixture() {
  const p = createProject();
  p.schemaVersion = 12;
  const elements: CanvasElement[] = [];
  const add = (
    id: string,
    text: string,
    x: number,
    y: number,
    width: number,
    height: number,
    type = 'text',
  ) => {
    const e = createElement(type, elements.length);
    Object.assign(e, { id, name: text, x, y, width, height });
    Object.assign(e.props, {
      text,
      fontSize: 36,
      fill: '#e8f3ff',
      stroke: '#3181d0',
      strokeWidth: 3,
      color: '#174675',
      align: 'center',
    });
    elements.push(e);
    return e;
  };
  const state = (
    event: TeachingState['event'] = 'none',
    initiallyHidden = false,
  ): TeachingState => ({ version: 1, event, initiallyHidden, once: true, actions: [] });
  add('title', '从人偶到智能机器', 100, 45, 1700, 90).props.fontSize = 58;
  add(
    'help',
    '依次拖入：偃师人偶 → 齿轮 → 传感器 → CPU\n完成后点击人偶胸口；放错步骤会回原位。',
    100,
    160,
    1700,
    120,
  );
  add('stage', '舞台', 650, 320, 680, 620, 'rectangle');
  const frame = add('frame', '蓝色人形框', 830, 400, 320, 450, 'rectangle');
  frame.props.fill = '#ffffff';
  frame.teachingState = state('none', true);
  const body = add('body', '人偶身体', 860, 540, 260, 290, 'rectangle');
  body.props.fill = '#cbe3ff';
  body.teachingState = state('none', true);
  const head = add('head', '头部', 880, 350, 220, 190, 'ellipse');
  head.teachingState = state('none', true);
  const eyes = add('eyes', '●   ●', 900, 420, 180, 70);
  eyes.teachingState = state('none', true);
  const brain = add('brain', 'CPU', 920, 365, 140, 60);
  brain.teachingState = state('none', true);
  const chest = add('chest', '点击胸口', 880, 610, 220, 90);
  chest.teachingState = {
    ...state('click', true),
    condition: { variable: '步骤', operator: 'eq', value: 4 },
    actions: [
      { type: 'show', targetId: 'heart' },
      { type: 'hide', targetId: 'chest' },
    ],
  };
  const heart = add('heart', '♡', 880, 575, 220, 170);
  heart.props.fontSize = 140;
  heart.teachingState = state('none', true);
  for (const [index, [id, text, show]] of [
    ['puppet', '偃师人偶', 'frame'],
    ['gear', '齿轮', 'body'],
    ['sensor', '传感器', 'eyes'],
    ['cpu', 'CPU芯片', 'brain'],
  ].entries()) {
    const e = add(id, text, 130, 350 + index * 145, 300, 100);
    e.playbackDrag = { version: 1, targetId: 'stage', snap: true, once: true, action: 'none' };
    e.teachingState = {
      ...state('drop'),
      condition: { variable: '步骤', operator: 'eq', value: index },
      actions: [
        { type: 'show', targetId: show },
        { type: 'set', variable: '步骤', value: index + 1 },
        { type: 'hide', targetId: id },
        ...(index === 1 ? [{ type: 'show' as const, targetId: 'head' }] : []),
        ...(index === 3 ? [{ type: 'show' as const, targetId: 'chest' }] : []),
      ],
    };
  }
  const reset = add('reset', '重新拼装', 1450, 850, 320, 100);
  reset.teachingState = { ...state('click'), once: false, actions: [{ type: 'reset' }] };
  p.slides[0].name = 'M2 人偶拼装';
  p.slides[0].elements = elements;
  const end = createProject().slides[0];
  end.name = '回退验证';
  end.elements = [createElement('text', 0)];
  end.elements[0].props.text = '点击上一页，拼装应恢复初始状态。';
  p.slides.push(end);
  return p;
}
