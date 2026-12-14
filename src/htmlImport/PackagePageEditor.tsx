import {useImperativeHandle,useMemo,useRef,useState,type Ref,type ComponentProps} from 'react';
import type {PreviewRequest} from './offlineClassroom';
import {VisualContentEditor} from './VisualContentEditor';
import {analyze} from './source';
import {buildPackagePage} from './build';
import {useEditHistory} from './useEditHistory';
import {parseHTML,serialize} from './openClassPackage';
import type {LiteralData} from './scriptText';
import type {StageRule} from './stageOptions';
import {readLayers,replaceLayer,stageEdits,writeLayers} from './stageLayers';

type ElementEdit=NonNullable<ComponentProps<typeof VisualContentEditor>['deletedElements']>[number];
type Edits={values:Record<string,string>;assets:Record<string,string>;elements:ElementEdit[];collections:Record<string,LiteralData>};
export type PageBuffer={getHTML:()=>string};
const entry='index.html';
function prepare(original:string,rule?:StageRule){
  const doc=parseHTML(original);
  const layers=readLayers(doc);
  const sharedHTML=layers.length?serialize(doc):original;
  const stored=doc.head.querySelector('style[data-openclass-visual-edits]');
  const old=doc.head.querySelector('style[data-openclass-layout-v1]');
  let elements:ElementEdit[]=[];
  if(stored)elements=JSON.parse(stored.getAttribute('data-openclass-visual-edits')!);
  else if(old)elements=JSON.parse(old.getAttribute('data-openclass-layout-v1')!).map((item:any)=>({
    page:entry,selector:item.selector,label:item.selector,x:item.x??0,y:item.y??0,width:item.width,height:item.height,fontSize:item.fontSize,
    baseTranslate:item.baseTranslate,inline:item.inline,textStyle:{fontFamily:item.family,color:item.color,backgroundColor:item.background,bold:item.bold,italic:item.italic,underline:item.underline},
  }));
  stored?.remove();old?.remove();
  doc.querySelectorAll('script[data-openclass-visual-text],script[data-openclass-canvas-text]').forEach(s=>s.remove());
  const text=stored||old?serialize(doc):sharedHTML;
  const analysis=analyze({name:entry,pages:[entry],files:{[entry]:{mime:'text/html',text}},separatePage:true},entry);
  const initial:Edits={values:{},assets:{},elements:rule?stageEdits(layers,rule,elements):elements,collections:{}};
  return {analysis,initial,layers,sharedHTML,common:elements};
}
type PageProps={buffer:Ref<PageBuffer>;classroom:PreviewRequest;rule?:StageRule;staged?:boolean};
function VisualPage({original,buffer,classroom,rule,staged}:PageProps & {original:string}){
  const {analysis,initial,layers,sharedHTML,common}=useMemo(()=>prepare(original,rule),[original,rule]);
  const [state,set]=useState(initial);
  const history=useEditHistory(state,analysis,set);
  useImperativeHandle(buffer,()=>({getHTML(){
    if(state.elements===initial.elements&&!Object.keys(state.values).length&&!Object.keys(state.assets).length&&!Object.keys(state.collections).length)return original;
    if(rule)return writeLayers(sharedHTML,replaceLayer(layers,rule,common,state.elements));
    return writeLayers(buildPackagePage(analysis,{name:entry,width:1600,height:900,navigation:false,incomplete:true,
      enabled:analysis.parts.map(p=>p.key),parameterValues:state.values,parameterAssets:state.assets,
      deletedElements:state.elements,collectionValues:state.collections}),layers);
  }}),[analysis,original,initial,state,rule,layers,common,sharedHTML]);
  return <VisualContentEditor analysis={analysis} classroom={classroom} width={1600} height={900} history={history}
    stageOnly={!!rule} staged={staged}
    values={state.values} assets={state.assets} deletedElements={state.elements} collectionValues={state.collections}
    onChange={(values,assets)=>set(s=>({...s,values,assets}))}
    onDeletedChange={elements=>set(s=>({...s,elements}))}
    onCollectionsChange={collections=>set(s=>({...s,collections}))}/>;
}
export function PackagePageEditor({initial,buffer,classroom,rule,staged}:PageProps & {initial:string}){
  const [source,setSource]=useState(initial),[raw,setRaw]=useState(false),visual=useRef<PageBuffer>(null);
  const current=()=>raw?source:visual.current?.getHTML()??source;
  useImperativeHandle(buffer,()=>({getHTML:current}));
  return <section className="ocpkg-page"><div className="ocpkg-tabs">
    <button aria-pressed={!raw} onClick={()=>setRaw(false)}>可视化编辑</button>
    <button disabled={!!rule} title={rule?'切换到“所有阶段”后可修改共用源码':undefined} aria-pressed={raw} onClick={()=>{setSource(current());setRaw(true);}}>网页源码</button>
  </div>{raw?<textarea className="ocpkg-source" aria-label="当前页面源码" value={source} onChange={e=>setSource(e.target.value)}/>:
    <VisualPage classroom={classroom} rule={rule} staged={staged} original={source} buffer={visual}/>}</section>;
}

