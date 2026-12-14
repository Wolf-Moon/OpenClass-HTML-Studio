import type { Project } from './model';
export type FileResult<T> =
  ({ status: 'ok' } & T) | { status: 'cancel' } | { status: 'error'; message: string };
export interface DesktopAPI {
  clipboard?:(request:{operation:'read'|'mark';text?:string})=>Promise<{text:string;files:{name:string;type:string;bytes:Uint8Array}[]}>;
  subsetFont?:(request:{src:string;text:string})=>Promise<string>;
  htmlPreview?:(request:{html:string;width:number;height:number})=>Promise<string>;
  htmlResources?: (operation:'directory'|'choose'|'download'|'lookup',url?:string)=>Promise<{directory:string;path?:string;name?:string;bytes?:Uint8Array;url?:string;cached?:boolean}>;
  nativeMedia?: (operation:'capabilities'|'probe'|'compress'|'cancel',request?:{id?:string;src?:string;level?:'light'|'balanced'|'small';hardware?:'auto'|'off'})=>Promise<any>;
  onMediaProgress?: (callback:(value:{id:string;progress:number})=>void)=>()=>void;
  autosave?: (operation: 'checkpoint' | 'configure' | 'list' | 'read' | 'flush', value?: any) => Promise<any>;
  onFileCommand?: (callback: (command: string) => void) => () => void;
  onAutosaveStatus?: (callback: (value: { ok: boolean; time?: string; message?: string }) => void) => () => void;
  agentControl?: (operation: 'enable' | 'disable') => Promise<any>;
  onAgentRequest?: (
    callback: (request: { id: string; name: string; args: any }) => void,
  ) => () => void;
  agentReply?: (id: string, result: unknown) => void;
  ai?: (
    operation: 'config' | 'configure' | 'models' | 'probe' | 'plan' | 'image' | 'component' | 'library' | 'html-conversion',
    request?: unknown,
  ) => Promise<{ ok: true; data: any } | { ok: false; error: { code: string; message: string } }>;
  exportComponent?: (
    entry: import('./components/model').ComponentEntry,
  ) => Promise<FileResult<{ path: string }>>;
  exportHTML?: (project: Project) => Promise<FileResult<{ path: string }>>;
  cancelExport?: () => void;
  showExportFolder?: () => Promise<void>;
  onExportProgress?: (
    callback: (value: { stage: string; cancellable: boolean }) => void,
  ) => () => void;
  openURL?: (url: string) => Promise<void>;
  templates?: (
    operation: 'list' | 'read' | 'save' | 'remove',
    request?: unknown,
  ) => Promise<
    FileResult<{
      templates?: { id: string; name: string; width: number; height?: number }[];
      warnings?: string[];
      project?: Project;
      id?: string;
    }>
  >;
  openProject: () => Promise<
    FileResult<{
      project: Project;
      warnings: string[];
      migratedFrom?: number;
      documentId: string;
      name: string;
    }>
  >;
  saveProject: (request: {
    project: Project;
    documentId?: string;
    saveAs: boolean;
  }) => Promise<FileResult<{ documentId: string; name: string }>>;
  confirmChanges: () => Promise<'save' | 'discard' | 'cancel'>;
  setDocumentState: (state: { dirty: boolean; name: string }) => void;
  onCloseRequested: (callback: (token: string) => void) => () => void;
  replyClose: (token: string, allow: boolean) => void;
}
declare global {
  interface Window {
    openclass?: DesktopAPI;
  }
}
export async function verifyImageResources(project: Project) {
  for (const font of project.fonts ?? []) {
    try {
      await new FontFace(font.family, `url(${project.assets[font.assetId]})`).load();
    } catch {
      throw Error('工程嵌入字体无法解码，当前工程保持不变');
    }
  }
  const urls = new Set(
    project.slides.flatMap((slide) =>
      slide.elements.filter((e) => e.type === 'image').map((e) => e.props.src!),
    ),
  );
  for (const slide of project.slides)
    if (slide.backgroundImage) urls.add(project.assets[slide.backgroundImage.assetId]);
  for (const src of urls) {
    const image = new Image();
    image.src = src;
    try {
      await image.decode();
    } catch {
      throw Error('工程图片无法解码，当前工程保持不变');
    }
  }
}
