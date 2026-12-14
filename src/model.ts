import type { ImageFill } from './imageFill.js';
import type { MediaEnd } from './mediaEnd.js';
import type { ComponentAppearance } from './componentAppearance.js';
import type { AnimationConfig, Transition } from './animationCore';
import type { Outline } from './outline';
import type { Shadow } from './visualEffects';
import type { Crop } from './imageCrop';
import type { Paragraph } from './paragraphs';
import type { ObjectAction } from './actions';
import type { TeachingState } from './teaching/stateModel';
import { defaultWidget, type TeachingWidget } from './teaching/widgets.js';
export type ShapeType = 'rectangle' | 'ellipse' | 'line' | 'arrow';
export type KnownElementType = 'text' | ShapeType | 'image' | 'audio' | 'video';
export type ElementType = KnownElementType | (string & {});
export const KNOWN_ELEMENT_TYPES: readonly string[] = [
  'text',
  'image',
  'audio',
  'video',
  'rectangle',
  'ellipse',
  'line',
  'arrow',
  'component',
  'teaching',
];
export interface AssetMetadata {
  path: string;
  mimeType: string;
  sha256: string;
  byteLength: number;
  [key: string]: unknown;
}
export interface TextInteraction {
  version: 1;
  targetId: string;
  mode: 'show' | 'toggle' | 'move' | 'animation';
  animationId?: string;
  alternateAnimationId?: string;
  animationIds?: string[];
  completion?: 'stop' | 'restart';
  hotspotId?: string;
  initialHidden: boolean;
  word?: string;
  occurrence?: number;
  dx?: number;
  dy?: number;
  duration?: number;
}
export interface DropRegion {
  targetId: string;
  snap: boolean;
  once: boolean;
  success?: 'stay' | 'return' | 'hide';
  action: 'none' | 'page' | 'media' | 'pagePopup';
  assetId?: string;
  pageId?: string;
  popup?: import('./popup').PopupOptions;
}
export interface CanvasElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  name?: string;
  zIndex: number;
  groupId?: string;
  action?: ObjectAction;
  mediaEnd?: MediaEnd;
  dropActions?: MediaEnd;
  eventActions?: MediaEnd;
  eventBindings?: MediaEnd[];
  groupAction?: ObjectAction;
  playbackDrag?: {
    version: 1 | 2;
    regions?: DropRegion[];
    pathId?: string;
    success?: 'stay' | 'return' | 'hide';
    successRule?: 'region' | 'endpoint';
    targetId?: string;
    snap: boolean;
    once: boolean;
    action: 'none' | 'page' | 'media' | 'pagePopup';
    assetId?: string;
    popup?: import('./popup').PopupOptions;
    pageId?: string;
  };
  teachingState?: TeachingState;
  connector?: { from: string; to: string };
  animations?: AnimationConfig[];
  textInteractions?: TextInteraction[];
  clickBehavior?: {
    version: 1;
    targetId: string;
    mode: 'show' | 'toggle';
    initialHidden: true;
    word?: string;
    occurrence?: number;
  };
  reveal?: { step: number; effect: 'appear' | 'fade'; duration: number };
  props: {
    [key: string]: unknown;
    teachingWidget?: TeachingWidget;
    imageFill?: ImageFill;
    imageEffects?: import('./imageEffects').ImageEffects;
    mediaControls?: 'hover' | 'always';
    backgroundAudio?: { version: 1; autoStart: boolean };
    componentAppearance?: ComponentAppearance;
    appearanceSkin?: import('./componentAppearance.js').PartAppearance;
    controlStyle?: {
      background?: string;
      borderColor?: string;
      borderWidth?: number;
      radius?: number;
      padding?: import('./componentAppearance.js').PartAppearance['padding'];
      borderStyle?: import('./componentAppearance.js').PartAppearance['borderStyle'];
      shadow?: import('./componentAppearance.js').PartAppearance['shadow'];
    };
    textLayout?: {
      top: number;
      right: number;
      bottom: number;
      left: number;
      vertical: 'top' | 'middle' | 'bottom';
    };
    gradient?: import('./gradient').Gradient;
    cornerRadius?: number;
    outline?: Outline;
    linePattern?: import('./linePattern.js').LinePattern;
    outlineOnly?: boolean;
    dashed?: boolean;
    shadow?: Shadow;
    fit?: 'stretch' | 'contain' | 'cover';
    crop?: Crop;
    sourceWidth?: number;
    sourceHeight?: number;
    paragraphs?: Paragraph[];
    assetId?: string;
    text?: string;
    src?: string;
    fill: string;
    variableText?: string;
    initiallyHidden?: boolean;
    mediaSegment?: import('./mediaSegment.js').MediaSegment;
    stroke: string;
    strokeWidth: number;
    color: string;
    componentTextStyles?: Record<string, import('./textRuns.js').TextStyle>;
    fontFamily: string;
    fontSize: number;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    align: 'left' | 'center' | 'right';
  };
}
export interface Slide {
  variables?: import('./components/data.js').DataVariable[];
  sequences?: import('./sequences.js').SequenceSet;
  id: string;
  name: string;
  background: string;
  hidden?: boolean;
  rulers?: boolean;
  guides?: { x: number[]; y: number[] };
  backgroundImage?: { assetId: string; fit: 'cover' | 'contain' };
  transition?: Transition;
  elements: CanvasElement[];
}
export interface Project {
  popupUI?: import('./commonUI.js').CommonUIStyle;
  variables?: import('./components/data.js').DataVariable[];
  [key: string]: unknown;
  schemaVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16;
  projectId: string;
  canvas: { width: number; height: number };
  slides: Slide[];
  assets: Record<string, string>;
  assetMetadata?: Record<string, AssetMetadata>;
  assetNames?: Record<string, string>;
  fonts?: { family: string; assetId: string; weight?: 400 | 700; style?: 'normal' | 'italic' }[];
}
export function createElement(type: ElementType, index: number): CanvasElement {
  return {
    id: crypto.randomUUID(),
    type,
    x: 120 + (index % 12) * 35,
    y: 120 + (index % 12) * 35,
    width: type === 'teaching' ? 780 : type === 'text' ? 600 : 320,
    height:
      type === 'teaching'
        ? 480
        : type === 'text'
          ? 160
          : type === 'line' || type === 'arrow'
            ? 24
            : 220,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: index,
    props: {
      ...(type === 'teaching' ? { teachingWidget: defaultWidget() } : {}),
      legacyTextLayout: type === 'text' ? false : undefined,
      text: type === 'text' ? '双击编辑文字 OpenClass' : undefined,
      fill: '#dce8ff',
      stroke: '#315fcb',
      strokeWidth: 3,
      color: '#17233d',
      fontFamily: 'Arial',
      fontSize: 48,
      bold: false,
      italic: false,
      underline: false,
      align: 'left',
    },
  };
}
export function createProject(): Project {
  return {
    schemaVersion: 3,
    appVersion: '0.4.0-dev.1',
    projectId: crypto.randomUUID(),
    canvas: { width: 1920, height: 1080 },
    slides: [{ id: crypto.randomUUID(), name: '技术验证', background: '#ffffff', elements: [] }],
    assets: {},
  };
}
