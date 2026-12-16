import type {StageRule} from './stageOptions';
import {directTextEdits,editStyles} from './runtime';

export type StageLayer=StageRule & {edits:any[]};
const matches=(a:StageRule,b:StageRule)=>a.key===b.key&&a.value===b.value;

// Also runs inside saved component HTML. A stage only overrides changed attributes.
export function combineEdits(common:any[],specific:any[]){
  const result=new Map(common.map(e=>[e.selector,e]));
  for(const patch of specific){
    const base=result.get(patch.selector);
    if(patch.hidden){result.set(patch.selector,patch);continue;}
    const merged={x:0,y:0,...base,...patch};
    if(!base){result.set(patch.selector,merged);continue;}
    if(patch.textStyle)merged.textStyle={...base.textStyle,...patch.textStyle};
    if(patch.textEdits)merged.textEdits=[...patch.textEdits,...(base.textEdits??[]).filter((t:any)=>!patch.textEdits.some((p:any)=>p.before===t.before))];
    result.set(patch.selector,merged);
  }
  return [...result.values()];
}
export function replaceLayer(layers:StageLayer[],rule:StageRule,common:any[],elements:any[]){
  const edits:any[]=[];
  for(const e of elements){
    const base=common.find(b=>b.selector===e.selector);
    const patch:any={page:e.page,selector:e.selector,label:e.selector};
    if(!Number.isFinite(e.x)||!Number.isFinite(e.y)){
      if(!base||Number.isFinite(base.x))edits.push({...patch,hidden:true});
      continue;
    }
    for(const k of ['x','y','fontSize','width','height','layoutPeers','layer','lift','pose']){
      if(e[k]!==undefined&&JSON.stringify(e[k])!==JSON.stringify(base?.[k]??(['x','y'].includes(k)?0:undefined)))patch[k]=e[k];
    }
    const style=Object.fromEntries(Object.entries(e.textStyle??{}).filter(([k,v])=>v!==undefined&&v!==base?.textStyle?.[k]));
    if(Object.keys(style).length)patch.textStyle=style;
    const text=e.textEdits?.filter((t:any)=>{
      const previous=base?.textEdits?.find((b:any)=>b.before===t.before);
      return t.after!==(previous?.after??t.before)||JSON.stringify(t.lines)!==JSON.stringify(previous?.lines);
    });
    if(text?.length)patch.textEdits=text;
    if(Object.keys(patch).length>3)edits.push({...patch,baseTranslate:e.baseTranslate,inline:e.inline});
  }
  const rest=layers.filter(l=>!matches(l,rule));
  if(edits.length)rest.push({...rule,edits});
  return rest;
}
export function readLayers(doc:Document):StageLayer[]{
  const data=doc.querySelector('script[data-openclass-stages]');
  if(!data)return [];
  const layers=JSON.parse(data.textContent||'[]');
  if(!Array.isArray(layers)||layers.some(l=>typeof l?.key!=='string'||typeof l.value!=='string'||!Array.isArray(l.edits)))throw Error('阶段修改记录无法读取。');
  data.remove();
  doc.querySelectorAll('script[data-openclass-stage-player]').forEach(s=>s.remove());
  doc.querySelector('script[data-openclass-visual-text]')?.removeAttribute('type');
  return layers;
}
export function stageEdits(layers:StageLayer[],rule:StageRule,common:any[]){
  return combineEdits(common,layers.find(l=>matches(l,rule))?.edits??[]);
}

// Self-contained for both older hosts and exported HTML. Does not change activity state.
function playStages(combine:typeof combineEdits,css:typeof editStyles,text:typeof directTextEdits){
  const layers:StageLayer[]=JSON.parse(document.querySelector('script[data-openclass-stages]')!.textContent!);
  const common=JSON.parse(document.querySelector('style[data-openclass-visual-edits]')?.getAttribute('data-openclass-visual-edits')||'[]');
  const style=document.createElement('style');
  document.head.append(style);
  const state={deletedElements:common,parts:JSON.parse(document.querySelector('style[data-openclass-visual-edits]')?.getAttribute('data-openclass-image-sources')||'[]')};
  const {applyDirectText}=text(state);
  let current:StageLayer|undefined,params:any={},shared:any={},student=false;
  function render(){
    const tab=student?document.querySelector('[data-stage].active,[data-stage][aria-selected="true"],[data-stage][aria-pressed="true"]')?.getAttribute('data-stage'):null;
    const next=layers.find(l=>{
      const value=student?(tab??shared[l.key]??shared.phase??shared.stage??params[l.key]):params[l.key];
      return value!=null&&String(value)===l.value;
    });
    if(current!==next){
      current=next;
      state.deletedElements=next?combine(common,next.edits):common;
      style.textContent=next?css(state):'';
    }
    applyDirectText();
  }
  render();
  const observer=new MutationObserver(render);
  observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['src','href','class','data-stage','aria-selected','aria-pressed']});
  const sdk=(window as any).OpenClass;
  if(!sdk?.request)return;
  sdk.request('context').then((ctx:any)=>{
    params=ctx?.parameters??{};
    student=ctx?.role==='student'||!!ctx?.identity?.groupId;
    render();
    if(!student||!params.activityId)return;
    let seq=0;
    const refresh=async()=>{
      const ticket=++seq;
      try{
        const a=await sdk.request('network',{operation:'activity.read',payload:{id:params.activityId}});
        if(ticket===seq){shared=a?.shared??{};render();}
      }catch{/* No active classroom. Keep the parameter or visible tab. */}
    };
    void refresh();
    sdk.on?.((event:any)=>{
      if(/^activity\.(changed|started|sharedUpdated)$/.test(event.type)&&(!event.activityId||event.activityId===params.activityId))void refresh();
    });
  }).catch(()=>{});
}
export function writeLayers(html:string,layers:StageLayer[]){
  if(!layers.length)return html;
  const doc=new DOMParser().parseFromString(html,'text/html');
  // One text observer owns both layers. Two writers could continually undo one another.
  doc.querySelector('script[data-openclass-visual-text]')?.setAttribute('type','application/x-openclass-inactive');
  const data=doc.createElement('script');
  data.type='application/json';
  data.setAttribute('data-openclass-stages','');
  data.textContent=JSON.stringify(layers).replace(/</g,'\\u003c');
  const script=doc.createElement('script');
  script.setAttribute('data-openclass-stage-player','');
  script.textContent='('+playStages.toString()+')('+[combineEdits,editStyles,directTextEdits].map(f=>f.toString()).join(',')+');';
  doc.body.append(data,script);
  return '<!doctype html>'+doc.documentElement.outerHTML;
}
