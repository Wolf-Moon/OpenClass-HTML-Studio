import {CanvasTextTools} from './CanvasTextTools';
import {layerCommands,moveLayers,readPeers,type LayerCommand,type LayerDestination,type LayerLift,type LayerEdit,type LayerPeer} from './layerOrder';
import type {CanvasRule} from './canvasText';
import {QuickTextEditor,type TextEdit} from './QuickTextEditor';
import {collectionInitial} from './collectionValues';
import {CollectionEditor} from './CollectionEditor';
import type {LiteralData} from './scriptText';
import {rawAudioMime} from './scriptText';
import {ScorePreview} from './ScorePreview';
import {FontFamilySelect} from '../LocalFonts';
import type { TextStyle, TextAppearance } from './textAppearance';
import { useEffect, useRef, useState } from 'react';
import {installPreviewSDK,type PreviewRequest} from './offlineClassroom';
import {installPreviewData} from './previewData';
import { buildImportedPreview } from './build';
import { dataURL } from '../projectValidation';
import { fileContent, type Analysis } from './source';

const imageFormats='image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg';
async function replacementFile(file:File,kind:string){
  const f = fileContent(file.name, new Uint8Array(await file.arrayBuffer()));
  if(kind==='image'&&f.mime==='image/svg+xml'){
    const svg=new DOMParser().parseFromString(f.text||'','image/svg+xml');
    if(svg.querySelector('parsererror')||svg.documentElement.localName!=='svg'||svg.documentElement.namespaceURI!=='http://www.w3.org/2000/svg')
      throw Error('无法读取 SVG，请检查文件格式。原图已保留。');
    // Use an image URL only. Never insert the uploaded markup into the page.
    f.src=dataURL(new TextEncoder().encode(f.text!),f.mime);
  }
  if (!(kind === 'audio' ? /^data:audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|aac|flac);/i : kind === 'video' ? /^data:video\/(mp4|webm);/i : /^data:image\/(png|jpeg|webp|gif|svg\+xml);/i).test(f.src || ''))
    throw Error(kind === 'audio' ? '请选择MP3/WAV/OGG/M4A/AAC/FLAC音频' : kind === 'video' ? '请选择MP4或WebM视频' : '请选择 PNG、JPEG、WebP、GIF 或 SVG 图片');
  return f;
}

/** Only accepts a known parameter key from our own preview frame; no arbitrary commands. */
export function VisualContentEditor({
  analysis,classroom,stageOnly=false,staged=false,
  deletedElements = [],
  onDeletedChange,
  values,
  assets,
  onChange,
  width,
  height,
  onExport,
  collectionValues = {}, onCollectionsChange, history,
}: {
  collectionValues?: Record<string,LiteralData>;
  onCollectionsChange?: (v:Record<string,LiteralData>)=>void;
  history?: {undo:()=>void;redo:()=>void;undoCount:number;redoCount:number;revision:number;setGroup:(id:string)=>void};
  analysis: Analysis;
  classroom?:PreviewRequest;
  stageOnly?:boolean;
  staged?:boolean;
  deletedElements?: {
    layer?:LayerEdit; lift?:LayerLift; pose?:number[];
    page: string;
    selector: string;
    label: string;
    x?: number;
    y?: number;
    left?: number;
    top?: number;
    boxWidth?:number; boxHeight?:number;
    width?: number;
    height?: number;
    layoutPeers?: {selector:string;width:number;height:number}[];
    fontSize?: number;
    textStyle?: TextStyle;
    textAppearance?: TextAppearance;
    isText?: boolean;
    plainText?: string;
    originalText?: string;
    textEdits?: TextEdit[];
    canvasText?:CanvasRule;
  }[];
  onDeletedChange?: (
    items: {
      layer?:LayerEdit; lift?:LayerLift; pose?:number[];
      page: string;
      selector: string;
      label: string;
      x?: number;
      y?: number;
      left?: number;
      top?: number;
    boxWidth?:number; boxHeight?:number;
    width?: number;
    height?: number;
    layoutPeers?: {selector:string;width:number;height:number}[];
    fontSize?: number;
    textStyle?: TextStyle;
    textAppearance?: TextAppearance;
    isText?: boolean;
    plainText?: string;
    originalText?: string;
    textEdits?: TextEdit[];
    canvasText?:CanvasRule;
    }[],
  ) => void;
  values: Record<string, string>;
  assets: Record<string, string>;
  onChange: (values: Record<string, string>, assets: Record<string, string>, key: string) => void;
  width: number;
  height: number;
  onExport?: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const nonce = useRef('');
  const [routes,setRoutes]=useState<string[]>([]),[route,setRoute]=useState('');
  const [fixtures,setFixtures]=useState<Record<string,string>>({});
  const [fixtureError,setFixtureError]=useState('');
  useEffect(()=>{setRoutes([]);setRoute('');setFixtures(old=>Object.keys(old).length?{}:old);setFixtureError('');},[analysis]);
  useEffect(()=>{
    const receive=async(e:MessageEvent)=>{
      const m=e.data,win=frame.current?.contentWindow;
      if(!win||e.source!==win||!nonce.current||m?.token!==nonce.current)return;
      if(m.kind==='oci-data-route' && typeof m.route==='string' && m.route.length<=2048){
        setRoutes(old=>old.includes(m.route)||old.length>=100?old:[...old,m.route]);return;
      }
      if(m.kind!=='oci-classroom-request'||!classroom)return;
      const response={kind:'oci-classroom-result',id:m.id,token:m.token,frameToken:m.frameToken};
      try{const result=await classroom(m.type,m.payload);win.postMessage({...response,result},'*');}
      catch(e){win.postMessage({...response,error:String(e)},'*');}
    };
    window.addEventListener('message',receive);return ()=>window.removeEventListener('message',receive);
  },[classroom]);
  const requestedPick=useRef(true),requestedBox=useRef(false);
  const editor=useRef<HTMLElement>(null);
  const [marquee,setMarquee]=useState(false);
  function selectMode(enabled:boolean,box=false){
    if(requestedBox.current&&!box&&enabled&&document.activeElement?.closest('.oci-mode'))
      editor.current?.querySelector<HTMLButtonElement>('[data-oci-pick-button]')?.focus({preventScroll:true});
    requestedPick.current=enabled;requestedBox.current=box;
    setPicking(enabled);setMarquee(box);
    frame.current?.contentWindow?.postMessage({kind:'oci-pick-mode',token:nonce.current,enabled,marquee:box},'*');
    if(box)setSwapTarget(null);
  }
  const previewResources=useRef(new Map<string,Blob>());
  useEffect(()=>{const receive=(e:MessageEvent)=>{if(e.source===frame.current?.contentWindow&&e.data?.kind==='oci-preview-ready'&&e.data.token===nonce.current){e.source?.postMessage({kind:'oci-pick-mode',token:nonce.current,enabled:requestedPick.current,marquee:requestedBox.current},'*');e.source?.postMessage({kind:'oci-preview-assets',token:nonce.current,entries:[...previewResources.current]},'*');}};window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);},[]);
  const [html, setHTML] = useState(''),
    [keys, setKeys] = useState<string[]>([]),
    [selected, setSelected] = useState('');
  const [picking, setPicking] = useState(true),
    [message, setMessage] = useState('');
  const [target, setTarget] = useState<{
    layer?:LayerEdit; lift?:LayerLift; pose?:number[];
    page: string;
    selector: string;
    label: string;
    x?: number;
    y?: number;
    left?: number;
    top?: number;
    boxWidth?:number; boxHeight?:number;
    width?: number;
    height?: number;
    layoutPeers?: {selector:string;width:number;height:number}[];
    fontSize?: number;
    textStyle?: TextStyle;
    textAppearance?: TextAppearance;
    isText?: boolean;
    plainText?: string;
    originalText?: string;
    textEdits?: TextEdit[];
    canvasText?:CanvasRule;
  } | null>(null);
  const [quick,setQuick]=useState<TextEdit|null>(null);
  const iconInput=useRef<HTMLInputElement>(null);
  const mediaInput=useRef<HTMLInputElement>(null);
  const [replaceShared,setReplaceShared]=useState(false);
  const [browse,setBrowse]=useState<{key?:string;icon?:boolean}|null>(null);
  const batch=useRef<NonNullable<typeof target>[]>([]);
  const [selectionCount,setSelectionCount]=useState(0);
  const [swapTarget, setSwapTarget] = useState<typeof target>(null);
  const [search,setSearch] = useState('');
  const [live,setLive] = useState(true);
  const lastLive = useRef<Record<string,string>>({});
  const lastAssets=useRef<Record<string,string>>({});
  const previewCollections=useRef(collectionValues);
  useEffect(()=>{
    if(!live || !html)return;
    const timer=setTimeout(()=>{
      const changed=analysis.parts.filter(p=>(values[p.key]??p.value)!==(lastLive.current[p.key]??p.value));
      const patch=Object.fromEntries(changed.map(p=>[p.key,values[p.key]??p.value]));
      if(changed.length){
        frame.current?.contentWindow?.postMessage({kind:'oci-live-values',token:nonce.current,values:patch,images:Object.fromEntries(changed.filter(p=>p.kind!=='text').map(p=>[patch[p.key],assets[patch[p.key]]]).filter(([,src])=>!!src))},'*');
        setMessage(changed.some(p=>p.script)?'已即时更新可定位的画面文字；脚本判断、答案和计算结果须点击更新编辑预览后核验。':'已即时更新相关内容，未重载网页。');
      }
      lastLive.current={...values};lastAssets.current=assets;
    },250);
    return ()=>clearTimeout(timer);
  },[live,html,values,assets,analysis]);
  const changeDeleted = (items: typeof deletedElements) => {
    onDeletedChange?.(items);
    frame.current?.contentWindow?.postMessage(
      { kind: 'oci-delete', token: nonce.current, items },
      '*',
    );
  };
  const covered=(p:Analysis['parts'][number])=>(analysis.collections||[]).some(c=>Object.hasOwn(collectionValues,c.id)&&p.page===c.page&&p.script?.index===c.index&&p.script.start>=c.start&&p.script.end<=c.end);
  const activeEdit=target?.textEdits?.find(t=>t.before===target.originalText);
  const part = (activeEdit&&keys.includes(selected)&&analysis.parts.some(p=>p.key===selected&&p.kind==='text'))||stageOnly|| (staged && typeof target?.plainText==='string')
    ? undefined : analysis.parts.find((p) => p.key === selected && !covered(p));
  useEffect(()=>{
    if(!browse)return;
    setBrowse(null);
    if(browse.icon&&iconInput.current)iconInput.current.click();
    else if(part?.key===browse.key&&mediaInput.current)mediaInput.current.click();
    else setMessage('未定位到可替换的素材，请在素材列表中选择。');
  },[browse,part]);
  const localSite=!!(target?.textAppearance?.imageSite && part?.kind==='image' && part.resource && keys.includes(part.key) && onDeletedChange);
  const savedSite=localSite&&target?deletedElements.find(p=>p.page===target.page&&p.selector===target.selector):undefined;
  const siteImage=part?savedSite?.textStyle?.localImages?.[part.key]:undefined;
  const setSiteImage=(src?:string)=>{
    if(!target||!part)return;
    const item={...target,...savedSite};
    const localImages={...item.textStyle?.localImages};
    if(src)localImages[part.key]=src;else delete localImages[part.key];
    const next={...item,textStyle:{...item.textStyle,localImages:Object.keys(localImages).length?localImages:undefined}};
    setTarget(next);batch.current=[next];
    changeDeleted([...deletedElements.filter(p=>p.page!==target.page||p.selector!==target.selector),next]);
    setMessage(src?'已替换此处图片，其他位置保持不变。':'此处已恢复使用共用图片。');
  };
  const mediaPreview=part && part.kind!=='text'
    ? siteImage || assets[values[part.key]] || (part.resource ? analysis.source.files[part.resource]?.src : undefined)
    : undefined;
  const appearance = {...target?.textAppearance, ...target?.textStyle};
  const [peers,setPeers]=useState<LayerPeer[]>([]);
  const [destinations,setDestinations]=useState<LayerDestination[]>([]);
  const [commonLevels,setCommonLevels]=useState<number[]>([]);
  const layerRequest=useRef(0);
  useEffect(()=>{setPeers([]);setDestinations([]);setCommonLevels([]);},[target?.page,target?.selector,picking,selectionCount]);
  useEffect(()=>{
    if(!target||!picking||!onDeletedChange||target.selector==='body')return;
    const id=++layerRequest.current;
    const receive=(e:MessageEvent)=>{
      if(e.source!==frame.current?.contentWindow||e.data?.kind!=='oci-layer-list'||
        e.data.token!==nonce.current||e.data.id!==id)return;
      setPeers(readPeers(e.data.peers));
      const levels=e.data.commonLevels;
      setCommonLevels(Array.isArray(levels)&&levels.length===selectionCount&&
        levels.every(n=>Number.isInteger(n)&&n>=0&&n<=128)?levels:[]);
      const options=Array.isArray(e.data.destinations)?e.data.destinations:[];
      setDestinations(options.filter((d:any)=>Number.isInteger(d?.levels)&&d.levels>0&&d.levels<=128&&
        typeof d.label==='string'&&d.label.length<=100));
    };
    window.addEventListener('message',receive);
    frame.current?.contentWindow?.postMessage({kind:'oci-layers',id,token:nonce.current,
      selectors:batch.current.filter(p=>p.page===target.page).map(p=>p.selector),
      page:target.page,selector:target.selector},'*');
    return ()=>window.removeEventListener('message',receive);
  },[target?.page,target?.selector,picking,deletedElements,selectionCount]);
  const chosenLayers=new Set(batch.current.filter(p=>p.page===target?.page).map(p=>p.selector));
  const peerKeys=new Set(peers.map(p=>p.selector));
  const sameGroup=chosenLayers.size===selectionCount && [...chosenLayers].every(k=>peerKeys.has(k));
  const canRaise=peers.some((p,i)=>chosenLayers.has(p.selector)&&i+1<peers.length&&!chosenLayers.has(peers[i+1].selector));
  const canLower=peers.some((p,i)=>chosenLayers.has(p.selector)&&i>0&&!chosenLayers.has(peers[i-1].selector));
  const changeContainer=(destination?:LayerDestination)=>{
    if(!target||selectionCount!==1||stageOnly)return;
    const prior=target.lift?target.lift.prior:target.layer;
    const next={...target};
    if(destination){
      next.lift={levels:destination.levels,prior};
      delete next.layer;
    }else{
      delete next.lift;
      if(prior)next.layer=prior;else delete next.layer;
    }
    setTarget(next);batch.current=[next];
    changeDeleted([...deletedElements.filter(p=>p.page!==target.page||p.selector!==target.selector),next]);
    setMessage(destination?'已移到“'+destination.label+'”的最前方。请在页面操作模式下检查原有交互。':'已放回原容器，保留单独调整的位置和样式。');
  };
  function liftSelection(restore:boolean){
    if(!target||stageOnly||(!restore&&commonLevels.length!==selectionCount))return;
    const next=batch.current.map((item,i)=>{
      const n={...item,...deletedElements.find(p=>p.page===item.page&&p.selector===item.selector)};
      if(restore&&n.lift){
        n.layer=n.lift.prior;delete n.lift;
      }else if(!restore&&commonLevels[i]){
        n.lift={levels:commonLevels[i],prior:n.lift?n.lift.prior:n.layer};delete n.layer;
      }
      return n;
    });
    batch.current=next;setTarget(next.at(-1)!);setCommonLevels([]);
    changeDeleted([...deletedElements.filter(p=>p.page!==target.page||!chosenLayers.has(p.selector)),...next]);
    setMessage(restore?'已将所选元素放回原容器。':'已移到共同容器，可以整组调层。请检查页面交互。');
  }
  const reorder=(command:LayerCommand|'reset')=>{
    if(!target||!sameGroup)return;
    const edits=new Map(deletedElements.filter(e=>e.page===target.page).map(e=>[e.selector,e]));
    const changes=command==='reset'?null:moveLayers(peers,chosenLayers,command);
    const updated=new Map<string,LayerEdit|undefined>();
    for(const peer of peers){
      const layer=changes?.get(peer.selector);
      if(changes&&!layer)continue;
      const saved=edits.get(peer.selector);
      if(!layer&&!saved?.layer)continue;
      const edit=saved?{...saved}:{page:target.page,selector:peer.selector,label:peer.label,x:0,y:0};
      if(layer){
        edit.layer={...layer,relative:saved?.layer?.relative||layer.relative};
      }else delete edit.layer;
      updated.set(peer.selector,edit.layer);
      if(!layer&&Object.keys(edit).every(k=>['page','selector','label','x','y'].includes(k))&&!edit.x&&!edit.y)edits.delete(peer.selector);
      else edits.set(peer.selector,edit);
    }
    if(!updated.size)return;
    const sync=<T extends {selector:string;layer?:LayerEdit}>(p:T)=>updated.has(p.selector)?{...p,layer:updated.get(p.selector)}:p;
    batch.current=batch.current.map(sync);
    setTarget(sync(target));
    changeDeleted([...deletedElements.filter(e=>e.page!==target.page),...edits.values()]);
    setMessage(command==='reset'?'已恢复本组的原始图层顺序。':'已调整同级元素的遮挡顺序，保存和导出时保留。');
  };
  const changeTextStyle = (style:TextStyle, fontSize?:number) => {
    if(!target)return;
    const chosen=batch.current.length?batch.current:[target];
    const next=chosen.map(item=>{const saved=deletedElements.find(p=>p.page===item.page&&p.selector===item.selector);return {...item,...saved,textStyle:{...item.textStyle,...saved?.textStyle,...style},...(fontSize!==undefined?{fontSize}:{})};});
    batch.current=next;setTarget(next.find(p=>p.page===target.page&&p.selector===target.selector)||next[0]);
    changeDeleted([...deletedElements.filter(p=>!next.some(n=>n.page===p.page&&n.selector===p.selector)),...next]);
    setMessage(next.length>1?`已统一修改 ${next.length} 个元素的样式，导出时保留。`:'元素外观已更新，导出时保留。');
  };
  const colorHex = (color:string) => {
    if(/^#[0-9a-f]{6}$/i.test(color))return color;
    const rgb=color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    return rgb?'#'+rgb.slice(1,4).map(v=>Math.min(255,Number(v)).toString(16).padStart(2,'0')).join(''):'#000000';
  };
  useEffect(() => {
    setQuick(null);setBrowse(null);
    setHTML('');
    setKeys([]);
    setSelected('');
    setTarget(null);batch.current=[];setSelectionCount(0);
    nonce.current = '';
  }, [analysis, width, height]);
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (
        e.source !== frame.current?.contentWindow ||
        !nonce.current ||
        e.data?.token !== nonce.current ||
        !['oci-pick', 'oci-move', 'oci-resize', 'oci-history', 'oci-box', 'oci-transform'].includes(e.data.kind)
      )
        return;
      if(e.data.kind==='oci-history'){e.data.redo?history?.redo():history?.undo();return;}
      // preventDefault on the preview's pointerdown can leave the last text
      // field focused, directing the next undo into an unrelated input.
      const focused=document.activeElement;
      if(focused instanceof HTMLElement&&editor.current?.contains(focused)&&focused.matches('input,textarea'))focused.blur();
      if(e.data.kind==='oci-box'){
        if(!requestedBox.current)return;
        selectMode(true);
        if(e.data.cancelled)return;
        const picked=Array.isArray(e.data.targets)?e.data.targets:[];
        batch.current=picked;setSelectionCount(picked.length);setTarget(picked.at(-1)??null);
        frame.current?.contentWindow?.postMessage({kind:'oci-clear-selection',token:nonce.current,exceptPage:picked[0]?.page},'*');
        setKeys([]);setSelected('');setReplaceShared(false);
        setMessage(picked.length?'已框选 '+picked.length+' 个元素。拖动其中一个可一起移动。':'没有完整框住可选元素，已返回选取元素模式。');
        return;
      }
      if(e.data.gesture)history?.setGroup('gesture-'+e.data.gesture);
      if(e.data.kind==='oci-transform'){
        const next:typeof batch.current=e.data.targets;
        if(!next?.length)return;
        const selectors=new Set(next.map(t=>t.selector));
        changeDeleted([...deletedElements.filter(p=>p.page!==next[0].page||!selectors.has(p.selector)),...next]);
        batch.current=next;setTarget(next.at(-1)!);setSelectionCount(next.length);
        setMessage('已变换 '+next.length+' 个元素，可一次撤销。');return;
      }
      const found = Array.isArray(e.data.keys)
        ? e.data.keys.filter(
            (k: unknown) => typeof k === 'string' && analysis.parts.some((p) => p.key === k),
          )
        : [];
      const incoming = e.data.target;
      if (['oci-move', 'oci-resize'].includes(e.data.kind) && incoming) {
        const members=batch.current;
        const source=members.find(p=>p.page===incoming.page && p.selector===incoming.selector);
        if(e.data.kind==='oci-move' && members.length>1 && source){
          const previous=deletedElements.find(p=>p.page===source.page&&p.selector===source.selector)??source;
          const dx=incoming.x-(previous.x??0),dy=incoming.y-(previous.y??0);
          const next=members.map(p=>{
            const saved={...p,...deletedElements.find(v=>v.page===p.page&&v.selector===p.selector)};
            // A selected ancestor already carries its selected descendants.
            if(p.page===incoming.page && e.data.carried?.includes(p.selector))return saved;
            return {...saved,x:(saved.x??0)+dx,y:(saved.y??0)+dy};
          });
          changeDeleted([...deletedElements.filter(v=>!next.some(p=>p.page===v.page&&p.selector===v.selector)),...next]);
          batch.current=next;setTarget(next.at(-1)!);setMessage(`已移动 ${next.length} 个元素。`);return;
        }
        changeDeleted([
          ...deletedElements.filter(
            (x) => x.page !== incoming.page || x.selector !== incoming.selector,
          ),
          incoming,
        ]);
        setTarget(incoming);
        setMessage(e.data.kind === 'oci-resize' ? '大小已调整，保存和导出时保留。' : '位置已移动，保存和导出时保留。');
        return;
      }
      if (swapTarget && incoming) {
        if (swapTarget.page !== incoming.page) {
          setMessage('只能交换同一内嵌页面内的元素。');
          return;
        }
        const first = {
          ...swapTarget,
          x: (swapTarget.x || 0) + (incoming.left || 0) - (swapTarget.left || 0),
          y: (swapTarget.y || 0) + (incoming.top || 0) - (swapTarget.top || 0),
        };
        const second = {
          ...incoming,
          x: (incoming.x || 0) + (swapTarget.left || 0) - (incoming.left || 0),
          y: (incoming.y || 0) + (swapTarget.top || 0) - (incoming.top || 0),
        };
        changeDeleted([
          ...deletedElements.filter(
            (x) =>
              !(
                x.page === incoming.page &&
                [incoming.selector, swapTarget.selector].includes(x.selector)
              ),
          ),
          first,
          second,
        ]);
        setSwapTarget(null);
        setTarget(null);
        setMessage('两个元素的位置已交换。');
        return;
      }
      if(e.data.additive&&incoming){const exists=batch.current.some(p=>p.page===incoming.page&&p.selector===incoming.selector);batch.current=exists?batch.current.filter(p=>p.page!==incoming.page||p.selector!==incoming.selector):[...batch.current,incoming];}
      else batch.current=incoming?[incoming]:[];
      setSelectionCount(batch.current.length);
      setTarget(batch.current.at(-1)||null);
      setKeys(found);setReplaceShared(false);
      setSelected(found[0] || '');
      if(e.data.edit&&incoming&&requestedPick.current){
        if(e.data.edit==='text'){
          if(typeof incoming.plainText!=='string'){
            setMessage('请双击具体的文字。含多个子元素的容器和画布内部不能整块编辑。');
          }else{
            const before=incoming.originalText??incoming.plainText;
            setQuick(incoming.textEdits?.find((t:TextEdit)=>t.before===before)??{before,after:incoming.plainText});
          }
        }else if(incoming.textAppearance?.svgIcon){
          setBrowse({icon:true});
          setMessage('选择一张图片替换图标，原按钮的操作会保留。');
        }else if(stageOnly){
          setMessage('图片和视频属于共用素材，请切换到“所有阶段”后双击替换。');
        }else{
          const media=analysis.parts.find(p=>found.includes(p.key)&&p.kind===e.data.edit&&!covered(p));
          if(media){setSelected(media.key);setBrowse({key:media.key});setMessage('请选择替换文件，取消将保留原素材。');}
          else setMessage('未找到对应素材，请检查素材列表或动态数据。');
        }
        return;
      }
      setMessage(
        found.length
          ? '已定位内容参数；修改后点击更新预览。'
          : typeof incoming?.plainText==='string' ? '可直接修改所选元素的显示文字。' : '此位置尚无文字参数。含多个子元素的模块请选中内部文字；画布文字可双击或从画布文字列表中选取。',
      );
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [analysis, deletedElements, swapTarget, history, stageOnly, collectionValues]);
  const refresh = () => {
    try {
      batch.current=[];setSelectionCount(0);setTarget(null);
      nonce.current = crypto.randomUUID();
      previewResources.current.clear();const mediaKeys=new Map<string,string>();
      const p = buildImportedPreview(analysis, {
        name: '可视化编辑预览',
        width,
        height,
        enabled: analysis.parts.map((p) => p.key),
        navigation: true,
        incomplete: true,
        parameterValues: values,
        parameterAssets: assets,
        previewToken: nonce.current,
        previewScripts:'function(token){('+installPreviewData.toString()+')(token,'+JSON.stringify(fixtures).replace(/</g,'\\u003c')+');'+(classroom?'('+installPreviewSDK.toString()+')(token);':'')+'}',
        prepareMedia:src=>{
          if(!/^data:[^;,]+;base64,/i.test(src))return src;
          const known=mediaKeys.get(src);if(known)return known;
          const comma=src.indexOf(','),chunks:Uint8Array[]=[];
          for(let i=comma+1;i<src.length;i+=65536){const raw=atob(src.slice(i,i+65536));chunks.push(Uint8Array.from(raw,c=>c.charCodeAt(0)));}
          const key='oci-host:'+mediaKeys.size;mediaKeys.set(src,key);previewResources.current.set(key,new Blob(chunks as BlobPart[],{type:src.slice(5,src.indexOf(';'))}));return key;
        },
        deletedElements,
        collectionValues,
      });
      previewCollections.current=collectionValues;
      setHTML(p);
      requestedPick.current=true;requestedBox.current=false;setMarquee(false);setPicking(true);
      lastLive.current={...values};lastAssets.current=assets;
      setMessage(
        '选取模式下点击只定位参数；切换到操作模式可以翻页、打开线索或弹窗，再返回选取模式。',
      );
    } catch (e) {
      setMessage(String(e));
    }
  };
  useEffect(()=>{
    if(!history?.revision||!html)return;
    // Restore persisted edits in the existing document; never restart the lesson
    // just to undo a style, resize, move, deletion or visible text change.
    const changed=analysis.parts.filter(p=>{
      const next=values[p.key]??p.value,previous=lastLive.current[p.key]??p.value;
      return next!==previous||(p.kind!=='text'&&assets[next]!==lastAssets.current[previous]);
    });
    const patch=Object.fromEntries(changed.map(p=>[p.key,values[p.key]??p.value]));
    frame.current?.contentWindow?.postMessage({kind:'oci-delete',token:nonce.current,items:deletedElements},'*');
    if(changed.length)frame.current?.contentWindow?.postMessage({kind:'oci-live-values',token:nonce.current,values:patch,images:Object.fromEntries(changed.filter(p=>p.kind!=='text').map(p=>[patch[p.key],assets[patch[p.key]]]).filter(([,src])=>!!src))},'*');
    lastLive.current={...values};lastAssets.current=assets;
    setTarget(null);setSwapTarget(null);batch.current=[];setSelectionCount(0);
    selectMode(requestedPick.current);
    frame.current?.contentWindow?.postMessage({kind:'oci-clear-selection',token:nonce.current},'*');
    const scripted=changed.some(p=>p.script);
    setMessage(JSON.stringify(collectionValues)!==JSON.stringify(previewCollections.current)||scripted?'已撤销或重做，当前画面保持不变。题库或脚本逻辑已恢复；需要重新运行逻辑时，请点击“更新编辑预览”。':'已撤销或重做，仅更新修改过的元素，保留当前页面与交互状态。');
  },[history?.revision]);
  useEffect(()=>{refresh();},[analysis,width,height,classroom,fixtures]);
  // Mouse selection in an iframe prevents native focus changes. In particular,
  // focus can stay on <body> or a disabled toolbar button after a drag.
  useEffect(()=>{
    if(!history||!html)return;
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.isComposing||e.altKey||!editor.current?.getClientRects().length||
        document.querySelector('.oci-final-preview')||quick)return;
      if(e.key==='Escape'&&requestedBox.current){
        e.preventDefault();e.stopImmediatePropagation();selectMode(true);return;
      }
      const k=e.key.toLowerCase();
      if(!(e.ctrlKey||e.metaKey)||(k!=='z'&&k!=='y'))return;
      const n=e.target;
      if(n instanceof HTMLElement&&(n.isContentEditable||n.matches('textarea,input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=button],[type=file])')))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.shiftKey||k==='y')history.redo();else history.undo();
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  },[history,html,quick]);
  return (
    <section ref={editor} className="html-visual-editor" aria-label="预览选取编辑">
      {quick&&target&&<QuickTextEditor value={quick} appearance={appearance}
        onCancel={()=>setQuick(null)}
        onApply={edit=>{
          const edits=(target.textEdits||[]).filter(t=>t.before!==edit.before);
          if(edit.before!==edit.after||edit.lines)edits.push(edit);
          const next={...target,plainText:edit.after,originalText:edit.before,textEdits:edits};
          setTarget(next);batch.current=[next];setQuick(null);
          changeDeleted([...deletedElements.filter(t=>t.page!==next.page||t.selector!==next.selector),next]);
          setMessage('已更新这处文字和段落，原来的按钮和交互保留。');
        }}/>}
      <div className="oci-toolbar"><div className="oci-mode" role="group" aria-label="预览操作模式">
        {[false,true].map(next=><button key={String(next)} data-oci-pick-button={next?true:undefined} aria-pressed={!marquee&&picking===next} disabled={!html} onClick={()=>selectMode(next)}>{next?'选取元素':'页面操作'}</button>)}
        <button type="button" aria-pressed={marquee} disabled={!html} onClick={()=>selectMode(true,!marquee)}>框选模式</button>
      </div><small>{marquee?'拖动完整框住多个元素，松开后返回选取元素。按 Esc 取消。':'双击文字编辑，双击图片或视频替换。按 Shift 点选可增减选择。'}</small></div>
      <div className="oci-stage">
      {html ? <iframe key={nonce.current} ref={frame} title="内容选取预览" sandbox="allow-scripts" srcDoc={html} /> : <div className="oci-empty"><h3>课件预览</h3><p>打开预览后，可以操作原网页或选取元素。</p><button onClick={refresh}>打开编辑预览</button></div>}
      </div>
      <aside className="oci-inspector" aria-label="元素属性">
      <h3>{marquee?'框选模式':!picking?'页面操作模式':selectionCount>1?'已选择 '+selectionCount+' 个元素':target?'已选中：'+target.label:'选取元素'}</h3>
      {!target && <p>{marquee?'在同一个网页内拖出选框。完整框住的元素会被选中，部分框住的元素保持原样。':'像正常上课一样点击、翻页或打开弹窗，再切换到“选取元素”微调内容。'}</p>}
      {history&&<div className="oci-history">
        <button type="button" disabled={!history.undoCount} onClick={history.undo}>撤销（{history.undoCount}/100）</button>
        <button type="button" disabled={!history.redoCount} onClick={history.redo}>重做（{history.redoCount}）</button>
        <small>保留最近 100 步。Ctrl+Z 撤销，Ctrl+Y 或 Ctrl+Shift+Z 重做。文字输入框使用系统撤销。</small>
      </div>}

      {onDeletedChange&&<CanvasTextTools frame={frame} nonce={nonce} html={html} stageOnly={stageOnly}
        picking={picking} items={deletedElements} notice={setMessage} save={(row,change)=>{
          const rest=deletedElements.filter(t=>t.page!==row.page||t.selector!==row.selector);
          history?.setGroup('canvas-'+crypto.randomUUID());
          changeDeleted(change?[...rest,change]:rest);
        }}/>}
      <details><summary>动态页面示例数据</summary>
        <p>选择网页读取的数据接口，为它提供一份本地 JSON。预览会重新打开，导出时仍使用原接口。</p>
        {routes.length?<><label>数据接口<select aria-label="数据接口" value={route||routes[0]} onChange={e=>setRoute(e.target.value)}>{routes.map(r=><option key={r} value={r}>{r}{fixtures[r]?'（已有示例）':''}</option>)}</select></label>
          <label>选择示例数据文件<input type="file" accept=".json,application/json" onChange={async e=>{
            const file=e.target.files?.[0],key=route||routes[0];e.target.value='';if(!file)return;
            try{if(file.size>2*1024*1024)throw Error('请选择 2 MB 以内的示例 JSON。');const data=await file.text();JSON.parse(data);setFixtures(old=>({...old,[key]:data}));setFixtureError('');}
            catch(err){setFixtureError('读取示例失败：'+String(err));}
          }}/></label>{fixtures[route||routes[0]]&&<button onClick={()=>setFixtures(old=>{const next={...old};delete next[route||routes[0]];return next;})}>移除此示例</button>}</>:<small>还没有检测到读取请求。可以切换到“页面操作”，打开需要数据的画面。</small>}
        {fixtureError&&<p role="alert">{fixtureError}</p>}
      </details>
      {swapTarget && <button onClick={()=>setSwapTarget(null)}>取消交换</button>}
      <p role="status">{message}</p>
      {onDeletedChange && target && (
        <div>
          <p>所选元素：{target.label}</p>
          {picking && target.selector!=='body' && <section className="oci-layers" aria-label="图层顺序">
            <strong>图层顺序</strong>
            {peerKeys.has(target.selector)&&peers.length>1 ? <>
              <select aria-label="同级元素（从上到下）" value={target.selector}
                onChange={e=>frame.current?.contentWindow?.postMessage({kind:'oci-layers',token:nonce.current,
                  page:target.page,selector:target.selector,pick:e.target.value},'*')}>
                {peers.slice().reverse().map((p,i)=><option key={p.selector} value={p.selector}>{peers.length-i} · {p.label}</option>)}
              </select>
              <div>{(Object.keys(layerCommands) as LayerCommand[]).map(c=>
                <button type="button" key={c} disabled={!sameGroup||((c==='front'||c==='up')?!canRaise:!canLower)}
                  onClick={()=>reorder(c)}>{layerCommands[c]}</button>)}</div>
              <small>{sameGroup?selectionCount>1?'上移、下移、置顶和置底将对整组生效。':'列表从上到下排列，可选中被遮挡的元素。':'多选调整图层时，请选择同一模块下的元素。'}</small>
              {!stageOnly&&deletedElements.some(e=>e.page===target.page&&peerKeys.has(e.selector)&&e.layer)&&
                <button type="button" disabled={!sameGroup} onClick={()=>reorder('reset')}>恢复本组图层顺序</button>}
            </>:<small>当前没有可调序的同级元素。</small>}
            {selectionCount>1&&!stageOnly&&<>
              {!sameGroup&&commonLevels.some(Boolean)&&<>
                <button type="button" disabled={batch.current.some(p=>!!p.layoutPeers)} onClick={()=>liftSelection(false)}>移到共同容器并统一调层</button>
                <small>此操作会改变页面结构，可能影响布局和交互。请先关闭独立调整大小。</small>
              </>}
              {batch.current.some(p=>p.lift)&&<button type="button" onClick={()=>liftSelection(true)}>将所选元素放回原容器</button>}
            </>}
            {selectionCount===1&&(target.lift||destinations.length>0)&&<>
              <label className="oci-lift"><input type="checkbox" aria-label="跨容器调层" checked={!!target.lift}
                disabled={stageOnly||!!target.layoutPeers}
                onChange={e=>changeContainer(e.target.checked?destinations[0]:undefined)}/>跨容器调层（改变页面结构）</label>
              {target.lift&&<label>移到
                <select aria-label="目标容器" disabled={stageOnly} value={target.lift.levels}
                  onChange={e=>changeContainer(destinations.find(d=>d.levels===Number(e.target.value)))}>
                  {destinations.map(d=><option key={d.levels} value={d.levels}>{d.label}</option>)}
                </select>
              </label>}
              <small>{stageOnly?'请切到“所有阶段”后更改容器。':target.layoutPeers?'请先关闭“独立调整大小”。':
                '只移出所选元素，可能影响布局、翻页显隐和按钮联动。取消勾选可放回原容器。'}</small>
            </>}
          </section>}
          {localSite && <>
            {siteImage?<button onClick={()=>setSiteImage()}>恢复此处共用图片</button>:
              <label><input type="checkbox" checked={replaceShared} onChange={e=>setReplaceShared(e.target.checked)}/>同时替换共用原图的其他位置（已单独换图的除外）</label>}
            <button onClick={()=>mediaInput.current?.click()}>{replaceShared?'替换共用原图':'仅替换此处图片'}</button>
          </>}
          {appearance.svgIcon&&<div className="oci-appearance-fields">
            <button type="button" onClick={()=>iconInput.current?.click()}>替换图标</button>
            <input ref={iconInput} hidden type="file" aria-label="替换 SVG 图标" accept={imageFormats} onChange={async e=>{
              const file=e.currentTarget.files?.[0];e.currentTarget.value='';
              if(!file)return;
              try{
                const f=await replacementFile(file,'image');
                changeTextStyle({iconImage:f.src});
                setMessage('图标已替换，原按钮的操作已保留。');
              }catch(error){setMessage(String(error));}
            }}/>
            {appearance.iconImage&&<button type="button" onClick={()=>changeTextStyle({iconImage:''})}>恢复原图标</button>}
          </div>}
          {!appearance.svg && !appearance.panorama && !target.lift && <><label><input type="checkbox" aria-label="独立调整大小" checked={!!target.layoutPeers} onChange={e=>frame.current?.contentWindow?.postMessage({kind:'oci-layout',token:nonce.current,page:target.page,selector:target.selector,enabled:e.target.checked},'*')}/>独立调整大小（改变原布局）</label>
          <small>默认关闭。开启会固定当前布局区域及同层元素的位置和尺寸，破坏原有自动布局和响应式适配，可能出现挤压或重叠；保留按钮原有点击功能。同一区域全部关闭后恢复自动布局规则，已调整的尺寸仍保留。区域内所有元素仍可单独调整。</small></>}
          <button onClick={()=>frame.current?.contentWindow?.postMessage({kind:'oci-select-parent',token:nonce.current,page:target.page,selector:target.selector},'*')}>选取上层模块</button><small>Shift 点选可多选。拖方柄拉伸，拖圆柄旋转，按住 Shift 保持比例或按 15° 旋转。多选时手柄作用于整组。{selectionCount>1?`已选择 ${selectionCount} 个元素，样式控件显示最后选中元素的值。`:""}</small>
          <details className="oci-appearance"><summary>位置与大小</summary><div className="oci-appearance-fields">
            {([['x','水平偏移'],['y','垂直偏移'],['width','宽度'],['height','高度']] as const).map(([key,label])=>{
              const size=key==='width'||key==='height';
              if(size&&appearance.svgText)return null;
              const value=target[key]??(key==='width'?target.boxWidth:key==='height'?target.boxHeight:0);
              const shown=Number.isFinite(value)?String(Math.round(value!*100)/100):'';
              return <label key={key}>{label}<input type="number" step="any" min={size?1:undefined} aria-label={label} key={target.selector+shown} defaultValue={shown}
                onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={e=>{
                  const n=e.currentTarget.valueAsNumber;if(!Number.isFinite(n)||!e.currentTarget.validity.valid||e.currentTarget.value===shown)return;
                  const chosen=batch.current.length?batch.current:[target];
                  const next=chosen.map(t=>({...t,...deletedElements.find(p=>p.page===t.page&&p.selector===t.selector),[key]:n}));
                  batch.current=next;setTarget(next.at(-1)!);
                  changeDeleted([...deletedElements.filter(p=>!next.some(t=>p.page===t.page&&p.selector===t.selector)),...next]);
                }}/></label>;
            })}
          </div></details>
          <div className="oci-appearance-panels">
          <details className="oci-appearance"><summary>模块外观{selectionCount>1?` · 批量 ${selectionCount} 项`:""}</summary><div className="oci-appearance-fields">
            <small>可导入图片作为模块背景；图片居中铺满，修改背景色可切回纯色。</small>
            <label className="oci-background-file">背景图片<input type="file" accept="image/*" aria-label="导入模块背景图片" onChange={async e=>{
              const input=e.currentTarget,file=input.files?.[0];if(!file)return;
              try{const awaitBytes=new Uint8Array(await file.arrayBuffer());const content=fileContent(file.name,awaitBytes);if(!content.mime.startsWith('image/'))throw Error('请选择图片文件。');
                const src=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('图片读取失败'));reader.readAsDataURL(new Blob([new Uint8Array(content.text?new TextEncoder().encode(content.text):awaitBytes)],{type:content.mime}));});
                changeTextStyle({backgroundImage:src});setMessage('背景图片已更新，导出时会嵌入课件。');
              }catch(error){setMessage(String(error));}finally{input.value='';}
            }}/></label>
            {([['backgroundColor','背景颜色'],['borderColor','边框颜色']] as const).map(([key,label])=><label key={key}>{label}
              <input type="color" aria-label={label+'取色'} value={colorHex(appearance[key]||'')} onChange={e=>changeTextStyle({[key]:e.target.value,...(key==='backgroundColor'?{backgroundImage:undefined}:{})})}/>
              <input aria-label={label+'值'} key={target.selector+(appearance[key]||'')} defaultValue={appearance[key]||''} onBlur={e=>{const v=e.target.value.trim();if(CSS.supports('color',v)&&!/[;{}<>]/.test(v))changeTextStyle({[key]:v,...(key==='backgroundColor'?{backgroundImage:undefined}:{})});else setMessage('请输入有效颜色。');}}/>
              <button onClick={()=>changeTextStyle({[key]:'transparent',...(key==='backgroundColor'?{backgroundImage:undefined}:{})})}>{label}透明</button>
            </label>)}
            {([['borderWidth','边框粗细'],['borderRadius','圆角']] as const).map(([key,label])=><label key={key}>{label}<input aria-label={label} type="number" value={appearance[key]??0} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v)&&v>=0)changeTextStyle({[key]:v});}}/></label>)}
            <button onClick={()=>{const next={...target,textStyle:{...target.textStyle}};delete next.textStyle.backgroundColor;delete next.textStyle.backgroundImage;delete next.textStyle.borderColor;delete next.textStyle.borderWidth;delete next.textStyle.borderRadius;setTarget(next);changeDeleted([...deletedElements.filter(p=>p.page!==target.page||p.selector!==target.selector),next]);}}>恢复原模块外观</button>
          </div></details>
          {(target.isText || batch.current.some(p=>p.isText)) && <details className="oci-appearance"><summary>文字外观{selectionCount>1?` · 批量 ${selectionCount} 项`:""}</summary><div className="oci-appearance-fields">
            <label>字体<FontFamilySelect value={appearance.fontFamily||'sans-serif'} onChange={v=>changeTextStyle({fontFamily:v})}/></label>
            <small>可输入本机已安装的字体名称；导出后目标设备需具备相应字体。</small>
            <label>字号<input aria-label="文字字号" type="number" step="1" value={target.fontSize??appearance.fontSize??16} onChange={e=>{const size=Number(e.target.value);if(Number.isFinite(size)&&size>0)changeTextStyle({},size);}}/></label>
            <label>文字颜色<input aria-label="文字取色" type="color" value={colorHex(appearance.color||'')} onChange={e=>changeTextStyle({color:e.target.value})}/>
              <input aria-label="文字颜色值" key={target.selector+(appearance.color||'')} defaultValue={appearance.color||''} onBlur={e=>{const v=e.target.value.trim();if(CSS.supports('color',v)&&!/[;{}<>]/.test(v))changeTextStyle({color:v});else setMessage('请输入有效颜色，如 #336699 或 transparent。');}}/>
              <button onClick={()=>changeTextStyle({color:'transparent'})}>透明文字</button>
            </label>
            <label><input type="checkbox" checked={!!appearance.bold} onChange={e=>changeTextStyle({bold:e.target.checked})}/>加粗</label>
            <label><input type="checkbox" checked={!!appearance.italic} onChange={e=>changeTextStyle({italic:e.target.checked})}/>斜体</label>
            <label><input type="checkbox" checked={!!appearance.underline} onChange={e=>changeTextStyle({underline:e.target.checked})}/>下划线</label>
            <button onClick={()=>{const next={...target,textStyle:{...target.textStyle}};delete next.fontSize;delete next.textStyle.fontFamily;delete next.textStyle.color;delete next.textStyle.bold;delete next.textStyle.italic;delete next.textStyle.underline;setTarget(next);changeDeleted([...deletedElements.filter(p=>p.page!==target.page||p.selector!==target.selector),next]);}}>恢复原文字样式</button>
          </div></details>}
          </div>
          <button
            onClick={() => {
              const chosen=batch.current.length>1?batch.current:[target];
              changeDeleted([
                ...deletedElements.filter(x=>!chosen.some(t=>x.page===t.page&&x.selector===t.selector)),
                ...chosen.map(({page,selector,label})=>({page,selector,label})),
              ]);
              frame.current?.contentWindow?.postMessage({kind:'oci-clear-selection',token:nonce.current},'*');
              batch.current=[];setSelectionCount(0);setTarget(null);
              setKeys([]);
              setSelected('');
              setMessage('元素已删除，可在已删除元素列表中恢复。删除导航按钮可能影响原网页操作。');
            }}
          >
            {selectionCount>1?'删除所选 '+selectionCount+' 个元素':'删除所选元素'}
          </button>
          <button
            onClick={() => {
              setSwapTarget(target);
              setMessage('请选择同一页面内要交换位置的另一个元素。');
            }}
          >
            与另一元素交换位置
          </button>
          <button
            onClick={() => {
              const chosen=selectionCount>1?batch.current:[target];
              const next=chosen.map(item=>{
                const p={...item,...deletedElements.find(v=>v.page===item.page&&v.selector===item.selector),x:0,y:0};
                delete p.width;delete p.height;delete p.layoutPeers;delete p.fontSize;delete p.pose;
                return p;
              });
              setTarget(next.at(-1)!);batch.current=next;
              changeDeleted([...deletedElements.filter(v=>!next.some(p=>v.page===p.page&&v.selector===p.selector)),
                ...next.filter(p=>p.lift||p.layer||p.textStyle||p.textEdits?.length)]);
            }}
          >
            恢复原位置与大小
          </button>
        </div>
      )}
      {onDeletedChange && deletedElements.length > 0 && (
        <details open>
          <summary>已修改元素（{deletedElements.length}）</summary>
          {deletedElements.map((item, i) => (
            <div key={item.page + item.selector}>
              <span>
                {item.canvasText&&!item.label.startsWith('画布文字')?'画布文字':item.label} · {item.page}
              </span>
              <button
                disabled={stageOnly&&!!item.canvasText} onClick={() => changeDeleted(deletedElements.filter((_, index) => index !== i))}
              >
                恢复元素
              </button>
            </div>
          ))}
        </details>
      )}
      {!stageOnly && !!keys.length && !(staged && typeof target?.plainText==='string') && (
        <label className="oci-selected-content">
          选中的内容{' '}
          <select
            aria-label="选中的内容参数"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            {keys.map((k) => (
              <option key={k} value={k}>
                {analysis.parts.find((p) => p.key === k)?.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!part && target && typeof target.plainText==='string' && onDeletedChange && <div>
        {activeEdit?.lines?<button type="button" onClick={()=>setQuick(activeEdit)}>编辑文字与段落</button>:<label>{appearance.placeholder?'修改输入框提示文字':'修改所选元素文字'}<textarea aria-label="所选元素文字" value={target.plainText} onChange={e=>{
          const before=target.originalText??target.plainText!;
          const next={...target,plainText:e.target.value,originalText:before,textEdits:[...(target.textEdits||[]).filter(p=>p.before!==before),{before,after:e.target.value}]};
          setTarget(next);changeDeleted([...deletedElements.filter(p=>p.page!==target.page||p.selector!==target.selector),next]);
        }}/></label>}
        <small>仅修改这一处的显示文字。题目答案与判分规则仍在“题库与数据表”中修改。</small>
        <button type="button" onClick={()=>{
          const before=target.originalText??target.plainText!;
          const next={...target,plainText:before,textEdits:(target.textEdits||[]).filter(p=>p.before!==before)};
          setTarget(next);changeDeleted([...deletedElements.filter(p=>p.page!==target.page||p.selector!==target.selector),next]);
        }}>恢复这处原文字</button>
      </div>}
      {part && (
        <div>
          <p>
            {part.label} · {part.page}
          </p>
          {part.kind === 'image' && mediaPreview?.startsWith('data:image/') && <img alt="选中图片预览" src={mediaPreview} style={{maxWidth:'100%',maxHeight:120,display:'block'}}/>}
          {part.kind === 'video' && <video controls preload="metadata" src={mediaPreview} style={{width:240,maxHeight:150}} />}
          {part.kind === 'audio' && (part.script?.score&&!mediaPreview?<ScorePreview score={part.script.score}/>:<audio controls preload="metadata" src={mediaPreview} />)}
          {part.script?.score&&<p>原旋律由网页实时合成。试听和下载只包含一轮旋律。换入的音频会循环播放，沿用原背景音开关。替换或恢复后，请点“预览设置 → 更新编辑预览”。</p>}
          {part.kind === 'text' ? (
            <label>
              {part.script?.valueType === 'number' ? '修改数值（答案索引从0开始）' : '修改文字'}
              {part.script?.valueType === 'number' ? <input type="number" aria-label="动态数值" value={values[part.key] ?? part.value} onChange={e=>onChange({...values,[part.key]:e.target.value},assets,part.key)}/> :
              <textarea
                aria-label="选中文字内容"
                value={values[part.key] ?? part.value}
                onChange={(e) =>
                  onChange({ ...values, [part.key]: e.target.value }, assets, part.key)
                }
              />}
            </label>
          ) : (
            <label>
              {part.kind === 'audio' ? '替换选中音频' : part.kind === 'video' ? '替换选中视频' : '替换选中图片'}
              {part.script?.rawMime&&<small>请用相同格式的录音。替换后点“预览设置 → 更新编辑预览”。原网页的口型时间不会自动重算。</small>}
              <input
                ref={mediaInput}
                aria-label={part.kind === 'audio' ? '替换选中音频' : part.kind === 'video' ? '替换选中视频' : '替换选中图片'}
                type="file"
                accept={part.script?.rawMime|| (part.kind === 'audio' ? '.mp3,.wav,.ogg,.m4a,.aac,.flac' : part.kind === 'video' ? 'video/mp4,video/webm' : imageFormats)}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const f = await replacementFile(file,part.kind);
                    if(part.script?.rawMime && (f.mime!==part.script.rawMime||rawAudioMime(f.src!.split(',')[1])!==f.mime))
                      throw Error('这段录音由原网页自行解码，请选择相同格式的音频（'+part.script.rawMime+'）。');
                    if(localSite&&!replaceShared){setSiteImage(f.src);return;}
                    const id = 'html-edit-' + crypto.randomUUID();
                    const related=analysis.parts.filter(p=>p.key===part.key||(part.resource&&p.kind===part.kind&&p.resource===part.resource));
                    onChange({ ...values, ...Object.fromEntries(related.map(p=>[p.key,id])) }, { ...assets, [id]: f.src! }, part.key);
                    setMessage(part.script?.score?'已替换背景旋律。请更新编辑预览后重新开始播放。':'素材已替换；即时预览开启时仅更新对应控件，否则点击更新编辑预览。');
                  } catch (error) {
                    setMessage(String(error));
                  }
                }}
              />
            </label>
          )}
          <button disabled={localSite&&!replaceShared&&!siteImage}
            onClick={() => {
              if(localSite&&!replaceShared){setSiteImage();return;}
              const next = { ...values };
              for(const p of analysis.parts)if(p.key===part.key||(part.kind!=='text'&&part.resource&&p.kind===part.kind&&p.resource===part.resource))delete next[p.key];
              onChange(next, assets, part.key);
            }}
          >
            恢复此项原内容
          </button>
        </div>
      )}
      <details className="oci-preview-tools"><summary>预览设置</summary>      <button onClick={refresh}>{html ? '更新编辑预览' : '打开编辑预览'}</button>
      {onExport && <button onClick={onExport}>导出修改后的网页</button>}
      <label><input type="checkbox" checked={live} onChange={e=>setLive(e.target.checked)}/>即时预览文字和多媒体（不重启网页）</label>
      <p>即时预览仅更新可定位的显示内容；题库答案、数量等计算规则修改后，请更新编辑预览。导出总是采用全部已保存的修改。</p>
</details>
      {stageOnly?<p>如需替换素材、编辑题库或修改源码，请将修改范围切换为“所有阶段”。</p>:<details className="oci-more"><summary>题库、音频与动态内容</summary>      {onCollectionsChange&&<CollectionEditor collections={analysis.collections||[]} values={collectionValues} initial={c=>collectionInitial(analysis,c,values,assets)} onChange={onCollectionsChange}/>}

      <details>
        <summary>查找动态内容与其他参数（{analysis.parts.filter(p=>p.script).length} 项脚本数据）</summary>
        <label>搜索内容、数据路径或页面<input aria-label="查找动态内容" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <select aria-label="动态内容与其他参数" size={8} value={selected} onChange={e=>{setSelected(e.target.value);setKeys([e.target.value]);setTarget(null);}}>
          <option value="">请选择需要修改的内容</option>
          {analysis.parts.filter(p=>!covered(p)).filter(p=>(p.label+' '+p.page+' '+p.value).toLowerCase().includes(search.toLowerCase())).map(p=><option key={p.key} value={p.key}>{p.script?'动态 · ':''}{p.page} · {p.label}</option>)}
        </select>
        <p>题库请优先使用“题库与数据表”表单。已整表修改的内容不再在此重复编辑；未识别为数据表的内容仍可逐项修改。</p>
      </details>
      {(['image','video'] as const).map(kind=>{
        const items=analysis.parts.filter(p=>p.kind===kind&&(kind==='video'||p.script)&&!covered(p));
        return items.length>0&&<details key={kind}>
          <summary>{kind==='video'?'视频素材':'脚本图片'}（{items.length}）</summary>
          <p>可直接选取尚未显示的素材。替换后，使用这项素材的画面都会更新。</p>
          {items.map(p=><button key={p.key} onClick={()=>{setSelected(p.key);setKeys([p.key]);setTarget(null);}}>{p.label} · {p.page}</button>)}
        </details>;
      })}
      {analysis.parts.some(p=>p.kind==='audio') && <details open>
        <summary>音频素材（含脚本与背景音）</summary>
        <p>点击下面的音频名称进行试听或替换。脚本中尚未显示的背景音也可以在这里修改。</p>
        {analysis.parts.filter(p=>p.kind==='audio').map(p=><button key={p.key} onClick={()=>{setSelected(p.key);setKeys([p.key]);setTarget(null);}}>{p.label} · {p.page}</button>)}
      </details>}
</details>}
      </aside>
    </section>
  );
}
