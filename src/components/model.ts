import type { ComponentAppearance } from '../componentAppearance.js';
import type { CanvasElement } from '../model.js';
export type ParameterType =
  | 'list'
  | 'dictionary'
  | 'shortText'
  | 'longText'
  | 'number'
  | 'boolean'
  | 'color'
  | 'image'
  | 'media'
  | 'scratchProject'
  | 'enum'
  | 'slideTarget'
  | 'animationRef'
  | 'hotspotList'
  | 'panoramaTour'
  | 'teachingWidget';
export interface Hotspot {
  popup?: import('../popup').PopupOptions;
  id: string;
  x: number;
  y: number;
  label: string;
  text: string;
  action: 'show' | 'navigateSlide' | 'showMedia' | 'showPage';
  assetId?: string;
  targetSlideId?: string;
}
export interface Parameter {
  key: string;
  label: string;
  type: ParameterType;
  default: unknown;
  description?: string;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  maxLength?: number;
}
export interface Binding {
  parameter: string;
  target: { elementId: string; path: string };
}
export type ComponentTimer = {
  version: 1;
  id: string;
  durationParameter: string;
  displayElementId: string;
  inputElementId?: string;
  completionElementId?: string;
};
export type ComponentAction =
  | { type: 'hostVariableUpdate'; payload: import('./data').DataExpression }
  | { type: 'playSequence'; sequenceId: string }
  | {
      type: 'networkRequest';
      operation: string;
      payload: import('./data').DataExpression;
      resultVariable?: string;
    }
  | import('./data').DataAction
  | { type: 'showMedia'; assetId?: string; parameter?: string; popup?: import('../popup').PopupOptions }
  | { type: 'showPage'; targetSlideId?: string; parameter?: string; popup?: import('../popup').PopupOptions }
  | { type: 'playAudio'; assetId: string; volume?: number }
  | { type: 'beep'; frequency?: number; duration?: number; volume?: number }
  | { type: 'timerStart' | 'timerPause' | 'timerReset'; timerId: string }
  | { type: 'show' | 'hide' | 'toggleVisibility'; targetElementId: string }
  | { type: 'setState'; stateId: string }
  | { type: 'toggleState'; states: [string, string] }
  | { type: 'playAnimation'; animationId?: string; parameter?: string }
  | { type: 'navigateSlide'; targetSlideId?: string; parameter?: string };
export interface ComponentDefinition {
  collection?: import('./collection').CollectionSpec | false;
  editor?: import('./editorSchema').ComponentEditorSchema;
  variables?: import('./data').DataVariable[];
  dataBindings?: import('./data').DataBinding[];
  timers?: ComponentTimer[];
  ai?: import('./aiMetadata').ComponentAI;
  componentSchemaVersion: '1.0.0';
  defaultAppearance?: ComponentAppearance;
  componentId: string;
  componentVersion: string;
  componentKind: 'composite' | 'built-in-reference';
  name: string;
  description: string;
  tags: string[];
  size: { width: number; height: number };
  elements: CanvasElement[];
  parameters: Parameter[];
  bindings: Binding[];
  states: { id: string; overrides: { elementId: string; path: string; value: unknown }[] }[];
  initialState?: string;
  interactions: {
    id: string;
    source: {
      elementId: string;
      event:
        | 'click'
        | 'networkEvent'
        | 'init'
        | 'timerTick'
        | 'timerThreshold'
        | 'timerComplete'
        | 'timerStart'
        | 'timerPause'
        | 'timerReset'
        | 'pointerenter'
        | 'pointerleave'
        | 'dblclick';
      timerId?: string;
      networkType?: string;
      eventVariable?: string;
      remainingSeconds?: number;
      remainingAtMost?: number;
      remainingAtLeast?: number;
    };
    condition?: import('./data').DataExpression;
    actions: ComponentAction[];
  }[];
  requiredCapabilities?: string[];
  editorMediaTools?: { id: string; label: string; operation: 'probe' | 'compress' }[];
  hotspot?: { imageElementId: string; parameter: string };
  definitions?: Record<string, ComponentDefinition>;
  [key: string]: unknown;
}
export interface ComponentInstance {
  version: '1.0.0';
  definitionId: string;
  overrides: Record<string, unknown>;
}
export interface ComponentEntry {
  definition: ComponentDefinition;
  assets: Record<string, string>;
  source: 'built-in' | 'mine' | 'imported';
}
export const COMPONENT_LIMITS = {
  elements: 256,
  parameters: 1024,
  states: 32,
  interactions: 256,
  actions: 32,
  hotspots: 100,
  depth: 2,
};
export const bindingTypes: Record<string, ParameterType[]> = {
  'props.teachingWidget': ['teachingWidget'],
  'props.text': ['shortText', 'longText'],
  'props.fill': ['color'],
  'props.color': ['color'],
  'props.stroke': ['color'],
  'props.fontSize': ['number'],
  'props.cornerRadius': ['number'],
  'props.assetId': ['image'],
  'props.appearanceSkin.media.assetId': ['media'],
  'props.appearanceSkin.media.fit': ['enum'],
  'props.fit': ['enum'],
  x: ['number'],
  y: ['number'],
  width: ['number'],
  height: ['number'],
  rotation: ['number'],
  opacity: ['number'],
  visible: ['boolean'],
};
export const componentCapabilities = [
  'network.aiChat.v1',
  'network.liveWall.v1',
  'network.screenView.v1',
  'network.flow.v1',
  'network.scratch.v1',
  'network.activities.v1',
  'actions.hostVariableUpdate',
  'actions.playSequence',
  'network.files.v1',
  'network.streams.v1',
  'network.rtc.v1',
  'actions.networkRequest',
  'network.chat.v1',
  'network.htmlProjection.v1',
  'network.photoWall.v1',
  'network.stickyWall.v1',
  'editor.media.v1',
  'data.v1',
  'actions.updateData',
  'html.bridge.v1',
  'timer.v1',
  'timer.events.v1',
  'audio.v1',
  'actions.showMedia',
  'actions.showPage',
  'actions.playAudio',
  'actions.beep',
  'actions.timerStart',
  'actions.timerPause',
  'actions.timerReset',
  'panorama.v1',
  'panorama.guide.v1',
  'panorama.advanced.v1',
  'teaching.v1',
  'actions.show',
  'actions.hide',
  'actions.toggleVisibility',
  'actions.setState',
  'actions.toggleState',
  'actions.playAnimation',
  'actions.navigateSlide',
  'parameters.hotspotList',
  'elements.composite',
];
export const definitionKey = (d: ComponentDefinition) => d.componentId + '@' + d.componentVersion;
