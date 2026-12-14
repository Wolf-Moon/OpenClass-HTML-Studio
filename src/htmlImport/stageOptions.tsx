export type StageSource = {
  id:string; label:string; parameters:Record<string,unknown>;
  fields:readonly {key:string;label?:string;type:string;options?:readonly string[]}[];
  rank?:number;
};
export type StageRule={key:string;value:string};
export type PreviewStage=StageSource & {rule?:StageRule;index:number};
export function stageOptions(sources:StageSource[], standalone=false):PreviewStage[]{
  const first=sources[0];
  if(!first)return [];
  const varies=(key:string)=>sources.some(s=>s.parameters[key]!==first.parameters[key]);
  const stageName=(key:string)=>/^(?:(?:current|start|initial|active|page|lesson|activity)[_-]?)?(?:stage|phase|step|scene|screen|view|round|section)(?:[_-]?(?:id|name|index|key|type|no))?$/i.test(key);
  const enumFields=first.fields.filter(f=>f.type==='enum'&&f.options?.length);
  const candidates=first.fields.filter(f=>stageName(f.key)||/环节|阶段|步骤|场景|关卡/.test(f.label||''));
  const field=candidates.find(f=>varies(f.key))??candidates.find(f=>f.options?.length)??candidates[0]??
    enumFields.find(f=>varies(f.key))??enumFields.find(f=>/^(mode|page|part|panel|screenType)$/i.test(f.key))??
    (standalone&&enumFields.length===1?enumFields[0]:undefined);
  const key=field?.key??Object.keys(first.parameters).find(stageName);
  const opts=field?.options||[];
  const list=[...sources];
  if(key)for(const value of opts){
    if(!list.some(s=>String(s.parameters[key])===value))
      list.push({...first,label:standalone?'组件预览':'其他环节',parameters:{...first.parameters,[key]:value},rank:9});
  }
  return list.map((s,i)=>{
    const value=key?s.parameters[key]:undefined;
    const rule=key&&['string','number','boolean'].includes(typeof value)?{key,value:String(value)}:undefined;
    const index=rule&&opts.includes(rule.value)?opts.indexOf(rule.value):i;
    const label=rule?(standalone?(field?.label||key)+' · '+rule.value:s.label.replace(/^(第 \d+ 页|其他环节)/,'$1 · '+rule.value)):s.label;
    return {...s,label,rule,index};
  });
}
export function StageControls({stages,index,local,change}:{
  stages:PreviewStage[];index:number;local:boolean;change:(index:number,local:boolean)=>void;
}){
  if(stages.length<2)return null;
  const rule=stages[index]?.rule;
  return <div className="ocpkg-stage-options">
    <label>预览阶段<select aria-label="预览阶段" value={index} onChange={e=>change(+e.target.value,local)}>
      {stages.map((s,i)=><option key={i} value={i}>{s.label}</option>)}
    </select></label>
    {rule?<><label>修改范围<select aria-label="修改范围" value={local?'stage':'all'} onChange={e=>change(index,e.target.value==='stage')}>
      <option value="stage">仅当前阶段</option><option value="all">所有阶段</option>
    </select></label>
    <small>{local?'修改本阶段的显示文字、样式和布局。同一阶段的各处引用同步生效。':'编辑共用内容，暂不显示各阶段的单独修改。单独设置的属性优先。'}</small></>:
    <small>按课件中的对象预览。未识别阶段参数，修改将应用到共用网页。</small>}
  </div>;
}
