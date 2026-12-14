import type { AnimationConfig, Property, Track } from './animationCore.js';
export const animationPresets = [
  ['media-play', '播放媒体', 'emphasis'],
  ['media-pause', '暂停媒体', 'emphasis'],
  ['media-stop', '停止媒体（回到开头）', 'emphasis'],
  ['appear', '出现', 'enter'],
  ['fade-in', '淡入', 'enter'],
  ['fly-in', '飞入', 'enter'],
  ['float-in', '浮入', 'enter'],
  ['wipe-in', '擦除进入', 'enter'],
  ['zoom-in', '缩放进入', 'enter'],
  ['bounce-in', '弹入', 'enter'],
  ['rotate-in', '旋转进入', 'enter'],
  ['expand', '展开', 'enter'],
  ['blur-in', '模糊渐显', 'enter'],
  ['pulse', '脉冲', 'emphasis'],
  ['grow', '放大缩小', 'emphasis'],
  ['spin', '旋转', 'emphasis'],
  ['swing', '摇摆', 'emphasis'],
  ['shake', '抖动', 'emphasis'],
  ['blink', '闪烁', 'emphasis'],
  ['opacity', '透明度变化', 'emphasis'],
  ['color', '颜色变化', 'emphasis'],
  ['glow', '发光', 'emphasis'],
  ['disappear', '消失', 'exit'],
  ['fade-out', '淡出', 'exit'],
  ['fly-out', '飞出', 'exit'],
  ['wipe-out', '擦除退出', 'exit'],
  ['shrink-out', '缩小退出', 'exit'],
  ['grow-out', '放大退出', 'exit'],
  ['rotate-out', '旋转退出', 'exit'],
  ['collapse', '收缩', 'exit'],
  ['blur-out', '模糊消失', 'exit'],
  ['line', '直线', 'path'],
  ['polyline', '折线', 'path'],
  ['arc', '弧线', 'path'],
  ['circle', '圆形轨迹', 'path'],
] as const;
export function makeAnimation(
  preset: string,
  targetId: string,
  order = 0,
  direction = 'left',
  amplitude = 400,
): AnimationConfig {
  const def = animationPresets.find((p) => p[0] === preset);
  const tracks: Track[] = [];
  const add = (property: Property, values: number[]) =>
    tracks.push({
      property,
      keys: values.map((value, i) => ({
        time: values.length === 1 ? 0 : i / (values.length - 1),
        value,
        easing: { type: 'linear' },
      })),
    });
  const vertical = ['up', 'down'].includes(direction),
    sign = ['left', 'up'].includes(direction) ? -1 : 1;
  const move = (v: number[]) =>
    add(
      vertical ? 'y' : 'x',
      v.map((x) => x * sign),
    );
  const scale = (v: number[]) => {
    add('scaleX', v);
    add('scaleY', v);
  };
  switch (preset) {
    case 'appear':
      add('opacity', [1, 1]);
      break;
    case 'fade-in':
      add('opacity', [0, 1]);
      break;
    case 'fly-in':
      move([amplitude, 0]);
      break;
    case 'float-in':
      move([amplitude / 5, 0]);
      add('opacity', [0, 1]);
      break;
    case 'wipe-in':
      add('clip', [100, 0]);
      break;
    case 'zoom-in':
      scale([0.05, 1]);
      break;
    case 'bounce-in':
      scale([0.05, 1.18, 0.9, 1.05, 1]);
      break;
    case 'rotate-in':
      add('rotation', [-180, 0]);
      add('opacity', [0, 1]);
      break;
    case 'expand':
      add(vertical ? 'scaleY' : 'scaleX', [0.01, 1]);
      break;
    case 'blur-in':
      add('blur', [20, 0]);
      add('opacity', [0, 1]);
      break;
    case 'pulse':
      scale([1, 1.15, 1]);
      break;
    case 'grow':
      scale([1, 1.5, 0.8, 1]);
      break;
    case 'spin':
      add('rotation', [0, 360]);
      break;
    case 'swing':
      add('rotation', [0, -20, 20, -10, 10, 0]);
      break;
    case 'shake':
      move([0, amplitude / 20, -amplitude / 20, amplitude / 20, -amplitude / 20, 0]);
      break;
    case 'blink':
      add('opacity', [1, 0, 1, 0, 1]);
      break;
    case 'opacity':
      add('opacity', [1, 0.2, 1]);
      break;
    case 'color':
      add('color', [0, 1, 0]);
      break;
    case 'glow':
      add('glow', [0, 20, 0]);
      break;
    case 'disappear':
      add('opacity', [0, 0]);
      break;
    case 'fade-out':
      add('opacity', [1, 0]);
      break;
    case 'fly-out':
      move([0, amplitude]);
      break;
    case 'wipe-out':
      add('clip', [0, 100]);
      break;
    case 'shrink-out':
      scale([1, 0.01]);
      break;
    case 'grow-out':
      scale([1, 3]);
      add('opacity', [1, 0]);
      break;
    case 'rotate-out':
      add('rotation', [0, 180]);
      add('opacity', [1, 0]);
      break;
    case 'collapse':
      add(vertical ? 'scaleY' : 'scaleX', [1, 0.01]);
      break;
    case 'blur-out':
      add('blur', [0, 20]);
      add('opacity', [1, 0]);
      break;
    case 'line':
      move([0, amplitude]);
      break;
    case 'polyline':
      add(vertical ? 'y' : 'x', [0, (sign * amplitude) / 2, sign * amplitude]);
      add(vertical ? 'x' : 'y', [0, -amplitude / 2, 0]);
      break;
    case 'arc':
    case 'circle': {
      const count = 65,
        x = [],
        y = [];
      for (let i = 0; i < count; i++) {
        const angle = (i / (count - 1)) * Math.PI * (preset === 'circle' ? 2 : 1);
        x.push(((sign * amplitude) / 2) * (1 - Math.cos(angle)));
        y.push((-amplitude / 2) * Math.sin(angle));
      }
      add('x', vertical ? y : x);
      add('y', vertical ? x : y);
      break;
    }
  }
  return {
    direction,
    version: 1,
    id: crypto.randomUUID(),
    name: def?.[1] ?? '自定义动画',
    category: def?.[2] ?? 'emphasis',
    presetId: def?.[0],
    targetId,
    ...(preset.startsWith('media-')
      ? { mediaAction: preset.slice(6) as 'play' | 'pause' | 'stop' }
      : {}),
    duration: preset.startsWith('media-') ? 1 : 1000,
    delay: 0,
    trigger: 'click',
    repeat: 1,
    tracks,
    enabled: true,
    order,
    mode: 'relative',
    end: def?.[2] === 'emphasis' ? 'restore' : 'hold',
    color: '#ff8800',
  };
}
