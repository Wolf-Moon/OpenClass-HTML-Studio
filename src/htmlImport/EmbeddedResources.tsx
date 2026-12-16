import {useEffect,useId,useMemo,useRef,useState} from 'react';
import JSZip from 'jszip';
import type {Analysis} from './source';
import {resourceSize} from './resourceOptions';
import {ResourceThumbnail} from './ResourceThumbnail';
import {bytesFor,inventory,safeBase,type Embedded} from './resourceInventory';
import {ScorePreview} from './ScorePreview';
import {renderScore} from './syntheticMusic';
import './embeddedResources.css';

const exportBytes=(row:Embedded)=>row.score?renderScore(row.score):bytesFor(row.file);

type Props={analysis:Analysis;values:Record<string,string>;assets:Record<string,string>;
  edits:unknown[];collections:Record<string,unknown>;name:string};
function download(blob:Blob,filename:string){
  const href=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=href;
  link.download=filename;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
}
function ImagePreview({item,close,save}:{item:Embedded;close:()=>void;save:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [dimensions,setDimensions]=useState('');
  const [failed,setFailed]=useState(false);
  const src=useMemo(()=>item.file.src||'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(item.file.text||''),[item]);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog ref={dialog} className="oci-image-preview" aria-label="查看大图"
    onClose={close} onKeyDown={e=>{if(e.key==='Escape')e.stopPropagation();}}
    onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
    <header>
      <strong title={item.name}>{item.name}</strong>
      <small>{dimensions} {resourceSize(item.file)}</small>
      <button type="button" onClick={save}>下载图片</button>
      <button type="button" onClick={()=>dialog.current?.close()}>关闭</button>
    </header>
    <div>{failed?<p>无法预览此图片，仍可下载原文件。</p>:
      <img alt={item.name} src={src} onError={()=>setFailed(true)}
        onLoad={e=>setDimensions(e.currentTarget.naturalWidth+' × '+e.currentTarget.naturalHeight)}/>}</div>
  </dialog>;
}
export function EmbeddedResources({analysis,values,assets,edits,collections,name}:Props){
  const items=useMemo(()=>inventory(analysis,values,assets,edits,collections),[analysis,values,assets,edits,collections]);
  const [kind,setKind]=useState('全部'),[query,setQuery]=useState('');
  const [selected,setSelected]=useState(new Set<string>());
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[page,setPage]=useState(0);
  const [preview,setPreview]=useState('');
  const [picture,setPicture]=useState<Embedded|null>(null);
  const prefix=useId();
  const kinds=['全部',...new Set(items.map(item=>item.kind))];
  const needle=query.trim().toLowerCase();
  const shown=items.filter(i=>(kind==='全部'||i.kind===kind)&&(!needle||[i.name,i.from,...i.aliases].some(v=>v.toLowerCase().includes(needle))));
  const chosen=items.filter(i=>selected.has(i.name));
  const size=50, pages=Math.ceil(shown.length/size);
  const all=shown.length>0&&shown.every(i=>selected.has(i.name));
  function select(rows:Embedded[],enabled:boolean){
    const next=new Set(selected);
    for(const i of rows)enabled?next.add(i.name):next.delete(i.name);
    setSelected(next);
  }
  async function single(item:Embedded){
    try{
      download(new Blob([await exportBytes(item)],{type:item.file.mime}),item.name);
      setMessage('已请求下载「'+item.name+'」。');
    }catch{setMessage('无法解码「'+item.name+'」，请检查原始资源。');}
  }
  async function bundle(list:Embedded[]){
    if(!list.length||busy)return;
    setBusy(true);
    let current='';
    try{
      const zip=new JSZip();
      for(const [index,row] of list.entries()){
        current=row.name;
        if(index%20===0){
          setMessage('正在整理 '+(index+1)+' / '+list.length);
          await new Promise(r=>setTimeout(r,0));
        }
        zip.file(row.name,await exportBytes(row));
      }
      current='';
      const archive=await zip.generateAsync({type:'blob',streamFiles:true,compression:'STORE'},
        info=>setMessage('正在打包 '+Math.round(info.percent)+'%'));
      download(archive,safeBase(name)+'-内嵌资源.zip');
      setMessage('已请求下载，共 '+list.length+' 项。');
    }catch{setMessage(current?'无法解码「'+current+'」，请取消勾选该项后重试。':'打包失败，请分批勾选后导出。');}
    finally{setBusy(false);}
  }
  return <section className="oci-embedded" aria-label="内嵌资源清单">
    <h2>内嵌资源 <small>共 {items.length} 项</small></h2>
    <p>列出可识别的原始素材、当前替换素材和已嵌入文件，相同数据合并显示。不会下载外链或录制实时生成的内容。脚本以 .js.txt 保存。</p>
    <div className="oci-embedded-actions">
      <select aria-label="内嵌资源类型" value={kind} onChange={e=>{setKind(e.target.value);setPage(0);}}>
        {kinds.map(k=><option key={k} value={k}>{k}（{k==='全部'?items.length:items.filter(i=>i.kind===k).length}）</option>)}
      </select>
      <input aria-label="搜索内嵌资源" type="search" placeholder="搜索名称、来源或关键词" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
      <button disabled={busy||!chosen.length} onClick={()=>void bundle(chosen)}>导出所选 ZIP（{chosen.length}）</button>
      <button className="primary" disabled={busy||!items.length} onClick={()=>void bundle(items)}>全部导出 ZIP</button>
    </div>
    <div className="oci-embedded-selection">
      <label><input type="checkbox" checked={all} disabled={!shown.length} onChange={e=>select(shown,e.target.checked)}/>全选筛选结果（{shown.length}）</label>
      <button onClick={()=>setSelected(new Set())} disabled={!selected.size}>清空选择</button>
      <span role="status">{message}</span>
      {pages>1&&<><button disabled={!page} onClick={()=>setPage(page-1)}>上一页</button>
        {page+1} / {pages}<button disabled={page+1>=pages} onClick={()=>setPage(page+1)}>下一页</button></>}
    </div>
    {!shown.length&&<p>{items.length?'没有匹配的资源，请调整筛选条件。':'该文档未识别到可导出的内嵌资源。'}</p>}
    <ul>{shown.slice(page*size,(page+1)*size).map((i,index)=><li key={i.name}>
      <input id={prefix+index} type="checkbox" aria-label={'选择 '+i.name} checked={selected.has(i.name)} onChange={e=>select([i],e.target.checked)}/>
      {i.kind==='图片'?<button type="button" className="oci-picture-button" aria-label={'查看大图 '+i.name}
        aria-haspopup="dialog" title="点击查看大图" onClick={()=>setPicture(i)}>
        <ResourceThumbnail type={i.kind} src={i.file.src} text={i.file.text}/>
      </button>:<ResourceThumbnail type={i.kind} src={i.file.src} text={i.file.text}/>}
      <label htmlFor={prefix+index}>
        <span><strong title={i.aliases.join(' · ')}>{i.name}</strong><small title={i.from}>{i.kind} · {i.score?'合成一轮 WAV':resourceSize(i.file)} · {i.from}</small></span>
      </label>
      {(i.file.src||i.score)&&['音频','视频'].includes(i.kind)&&<button onClick={()=>setPreview(preview===i.name?'':i.name)}>{preview===i.name?'收起':i.kind==='音频'?'试听':'预览'}</button>}
      <button aria-label={'下载 '+i.name} onClick={()=>single(i)}>下载</button>
      {preview===i.name&&i.score&&<div><ScorePreview score={i.score}/></div>}
      {preview===i.name&&i.file.src&&<div>{i.kind==='音频'?<audio src={i.file.src} controls/>:<video src={i.file.src} controls/>}</div>}
    </li>)}</ul>
    {picture&&<ImagePreview item={picture} close={()=>setPicture(null)} save={()=>void single(picture)}/>}
  </section>;
}
