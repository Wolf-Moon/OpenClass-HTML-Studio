import {useState} from 'react';
import {dataLabel as title} from './dataLabel';
import type {Collection} from './source';
import type {LiteralData} from './scriptText';
const names:Record<string,string>={stem:'题干',question:'题目',title:'标题',text:'文字',options:'选项',choices:'选项',o:'选项',o1:'选项 A',o2:'选项 B',o3:'选项 C',o4:'选项 D',a:'正确答案',answer:'答案',correctIndex:'正确答案',e:'解析',explanation:'解析',kp:'知识点',d:'难度',id:'编号',name:'名称',label:'标签',description:'说明',score:'分值'};
const object=(v:LiteralData):v is Record<string,LiteralData>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const isQuestionBank=(c:Collection)=>Array.isArray(c.value)&&c.value.some(v=>object(v)&&('stem' in v||'question' in v||'prompt' in v));
const tableLabel=(c:Collection)=>(isQuestionBank(c)?'题库 · ':Array.isArray(c.value)?'条目列表 · ':'字段表 · ')+c.name;
function fresh(v:LiteralData):LiteralData{
 if(Array.isArray(v))return v.map(fresh);
 if(object(v))return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,fresh(x)]));
 return typeof v==='string'?'':typeof v==='number'?0:typeof v==='boolean'?false:null;
}
export function DataFields({value,onChange,label='内容'}:{value:LiteralData;onChange:(v:LiteralData)=>void;label?:string}){
 const [active,setActive]=useState(0),[search,setSearch]=useState('');
 if(Array.isArray(value)){
  const index=Math.min(active,Math.max(0,value.length-1));
  const add=(duplicate:boolean)=>{
   let item:LiteralData=value.length?(duplicate?structuredClone(value[index]):fresh(value[0])):'';
   if(object(item)&&Object.hasOwn(item,'id')){
    const ids=value.filter(object).map(v=>v.id);
    item.id=typeof item.id==='number'?Math.max(0,...ids.filter((v):v is number=>typeof v==='number'))+1:crypto.randomUUID();
   }
   onChange([...value,item]);setActive(value.length);
  };
  return <fieldset className="oci-data-fields"><legend>{label} · {value.length} 项</legend>
   <input aria-label={'搜索'+label} placeholder="搜索题目或内容" value={search} onChange={e=>setSearch(e.target.value)}/>
   <select aria-label={'选择'+label} value={index} onChange={e=>setActive(Number(e.target.value))}>
    {value.map((v,i)=>({v,i})).filter(({v,i})=>i===index||title(v,i).toLowerCase().includes(search.toLowerCase())).map(({v,i})=><option key={i} value={i}>{i+1}. {title(v,i).slice(0,90)}</option>)}
   </select>
   <div><button type="button" onClick={()=>add(false)}>新增一项</button><button type="button" disabled={!value.length} onClick={()=>add(true)}>复制当前项</button>
    <button type="button" disabled={!value.length} onClick={()=>onChange(value.filter((_,i)=>i!==index))}>删除当前项</button>
    {[-1,1].map(d=><button type="button" key={d} disabled={index+d<0||index+d>=value.length} onClick={()=>{const v=[...value];[v[index],v[index+d]]=[v[index+d],v[index]];onChange(v);setActive(index+d);}}>{d<0?'上移':'下移'}</button>)}</div>
   {value.length>0&&<DataFields key={index} label={'第 '+(index+1)+' 项'} value={value[index]} onChange={v=>onChange(value.map((x,i)=>i===index?v:x))}/>}
  </fieldset>;
 }
 if(object(value)){
  const optionKey=['options','choices','o'].find(k=>Array.isArray(value[k]));
  const options=optionKey?value[optionKey] as LiteralData[]:['o1','o2','o3','o4'].every(k=>typeof value[k]==='string')?['o1','o2','o3','o4'].map(k=>value[k]):undefined;
  const answerKey=['a','correctIndex'].find(k=>typeof value[k]==='number'&&options&&Number(value[k])>=0&&Number(value[k])<options.length);
  return <fieldset className="oci-data-fields"><legend>{label}</legend>{Object.entries(value).map(([key,v])=>{
   if(key===answerKey&&options)return <label key={key}>正确答案<select aria-label="正确答案" value={Number(v)} onChange={e=>onChange({...value,[key]:Number(e.target.value)})}>{options.map((o,i)=><option key={i} value={i}>{String.fromCharCode(65+i)}. {title(o,i)}</option>)}</select></label>;
   // Keep option positions stable: their indices may also be used by source scripts.
   if(key===optionKey&&answerKey&&Array.isArray(v))return <fieldset key={key}><legend>选项</legend>{v.map((x,i)=><DataFields key={i} label={'选项 '+String.fromCharCode(65+i)} value={x} onChange={n=>onChange({...value,[key]:v.map((o,j)=>j===i?n:o)})}/>)}<small>可修改选项内容；保留选项数量与顺序以保持答案对应。</small></fieldset>;
   return <DataFields key={key} label={Object.hasOwn(names,key)?names[key]:key} value={v} onChange={n=>onChange({...value,[key]:n})}/>;
  })}</fieldset>;
 }
 if(typeof value==='boolean')return <label><input type="checkbox" checked={value} onChange={e=>onChange(e.target.checked)}/>{label}</label>;
 if(typeof value==='number')return <label>{label}<input aria-label={label} type="number" value={value} onChange={e=>{if(e.target.value!==''&&Number.isFinite(e.target.valueAsNumber))onChange(e.target.valueAsNumber);}}/></label>;
 if(value===null)return <label>{label}<small>未设置（保留原数据类型）</small></label>;
 return <label>{label}<textarea aria-label={label} rows={value.length>100?3:1} value={value} onChange={e=>onChange(e.target.value)}/></label>;
}
export function CollectionEditor({collections,values,onChange,initial}:{collections:Collection[];values:Record<string,LiteralData>;initial?:(c:Collection)=>LiteralData;onChange:(v:Record<string,LiteralData>)=>void}){
 const [selected,setSelected]=useState('');
 const ordered=[...collections].sort((a,b)=>Number(isQuestionBank(b))-Number(isQuestionBank(a)));
 const c=ordered.find(c=>c.id===selected)||ordered[0];
 if(!c)return null;
 let data:LiteralData=values[c.id]??c.value;let error='';try{if(!Object.hasOwn(values,c.id)&&initial)data=initial(c);}catch(e){error=String(e);}
 return <details className="oci-data-editor"><summary>题库与数据表（{collections.length} 组）</summary>
  <p>按题目或字段修改，不需要编写代码。更新编辑预览后，可直接试用修改后的网页。</p>
  <label>选择数据表<select aria-label="选择数据表" value={c.id} onChange={e=>setSelected(e.target.value)}>{ordered.map(c=><option key={c.id} value={c.id}>{tableLabel(c)} · {Array.isArray(c.value)?`${c.value.length} 项`:'字段表'} · {c.page}</option>)}</select></label>
  {error?<p role="alert">{error}</p>:<DataFields key={c.id} value={data} onChange={v=>onChange({...values,[c.id]:v})} label={Array.isArray(c.value)?'题目或条目':'字段'}/>}
  <button type="button" disabled={!Object.hasOwn(values,c.id)} onClick={()=>{const v={...values};delete v[c.id];onChange(v);}}>恢复本表原始内容</button>
  <p>仅编辑已识别的静态数据；计算表达式和函数保留原样。编号和字段名沿用原结构；增删条目后请检查网页是否另有固定题数。</p>
 </details>;
}
