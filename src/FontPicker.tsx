import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './fontPicker.css';
export function splitFontFamilies(value:string){
 const result:string[]=[];let quote='',part='',escape=false;
 for(const c of value){if(escape){part+=c;escape=false;}else if(c==='\\')escape=true;else if(quote){if(c===quote)quote='';else part+=c;}else if(c==='"'||c==="'")quote=c;else if(c===','){if(part.trim())result.push(part.trim());part='';}else part+=c;}
 if(part.trim())result.push(part.trim());return [...new Set(result)];
}
export const joinFontFamilies=(values:string[])=>values.map(v=>/^(serif|sans-serif|monospace|system-ui|cursive|fantasy)$/.test(v)?v:JSON.stringify(v)).join(', ');
export function FontPicker({value,options,label,onChange,displayName,multiple=false,disabled=false}:{value:string[];options:string[];label:string;onChange:(v:string[])=>void;displayName:(v:string)=>string;multiple?:boolean;disabled?:boolean}){
 const [open,setOpen]=useState(false),[search,setSearch]=useState(''),[position,setPosition]=useState({left:0,top:0,width:320,height:420});
 const anchor=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;
  const place=()=>{const r=anchor.current?.getBoundingClientRect();if(!r)return;const width=Math.min(420,window.innerWidth-16),height=Math.min(440,window.innerHeight-32);setPosition({left:Math.max(8,Math.min(r.left,window.innerWidth-width-8)),top:Math.max(8,Math.min(r.bottom+4,window.innerHeight-height-8)),width,height});};place();
  const outside=(e:PointerEvent)=>{if(!panel.current?.contains(e.target as Node)&&!anchor.current?.contains(e.target as Node))setOpen(false);};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);anchor.current?.focus();}};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
 },[open]);
 const shown=[...new Set([...value,...options])].filter(Boolean).filter(f=>(displayName(f)+' '+f).toLowerCase().includes(search.trim().toLowerCase()));
 const popup=<div ref={panel} className="oc-font-popup" role="dialog" aria-label={label+'列表'} style={{left:position.left,top:position.top,width:position.width,maxHeight:position.height}} onPointerDown={e=>e.stopPropagation()}>
  <input autoFocus type="search" aria-label="搜索字体" placeholder="搜索字体名称…" value={search} onChange={e=>setSearch(e.target.value)}/>
  {multiple&&<div className="oc-font-order"><small>按顺序回退；先选优先使用的字体</small>{value.map((f,i)=><div key={f}><span>{i+1}. {displayName(f)}</span><button aria-label={'上移 '+displayName(f)} disabled={!i} onClick={()=>{const next=[...value];[next[i-1],next[i]]=[next[i],next[i-1]];onChange(next);}}>↑</button><button aria-label={'下移 '+displayName(f)} disabled={i===value.length-1} onClick={()=>{const next=[...value];[next[i+1],next[i]]=[next[i],next[i+1]];onChange(next);}}>↓</button><button aria-label={'移除 '+displayName(f)} disabled={value.length===1} onClick={()=>onChange(value.filter(x=>x!==f))}>×</button></div>)}</div>}
  <div className="oc-font-options" role="listbox" aria-label={label} aria-multiselectable={multiple}>{shown.map(f=><button type="button" role="option" aria-selected={value.includes(f)} key={f} title={f} onClick={()=>{if(multiple){if(!value.includes(f))onChange([...value,f]);else if(value.length>1)onChange(value.filter(x=>x!==f));}else {onChange([f]);setOpen(false);anchor.current?.focus();}}}>{multiple?(value.includes(f)?'☑ ':'☐ '):''}{displayName(f)}</button>)}{!shown.length&&<p>没有匹配的字体</p>}</div>
  <button onClick={()=>{setOpen(false);anchor.current?.focus();}}>完成</button>
 </div>;
 // Dialog descendants must remain in the top layer; ordinary popups use a portal.
 const container=anchor.current?.closest('dialog')||document.body;
 return <><button type="button" ref={anchor} className="oc-font-trigger" aria-label={label} aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={()=>{setSearch('');setOpen(!open);}}>{value.map(displayName).join(' → ')||'选择字体'} ▾</button>{open&&createPortal(popup,container)}</>;
}
