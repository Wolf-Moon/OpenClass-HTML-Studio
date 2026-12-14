import {StageControls} from './stageOptions';
import {useMemo,useRef,useState} from 'react';
import {embeddedPages,pageTitle,saveCoursePackage,type CoursePackage} from './openClassPackage';
import {PackagePageEditor,type PageBuffer} from './PackagePageEditor';
import {createPreviewClassroom} from './offlineClassroom';
import './packageEditor.css';

export function PackageEditor({pkg,onClose,download}:{pkg:CoursePackage;onClose:()=>void;download:(bytes:Uint8Array,name:string,mime:string)=>void}){
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const [root,setRoot]=useState(0),[child,setChild]=useState(-1);
  const buffer=useRef<PageBuffer>(null);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const [align,setAlign]=useState(false);
  const part=pkg.parts[root],source=drafts[part.id]??part.html;
  const children=useMemo(()=>embeddedPages(source),[source]);
  const childLabels=useMemo(()=>children.map(c=>pageTitle(c.html)),[children]);
  const original=child<0?source:children[child].html;
  const [samples,setSamples]=useState(true);
  const classroom=useMemo(()=>createPreviewClassroom(),[pkg]);
  const stages=useMemo(()=>pkg.previewContext(part),[pkg,part]);
  const [stageIndex,setStageIndex]=useState(0),[local,setLocal]=useState(true);
  const stage=stages[stageIndex],rule=stages.length>1?stage.rule:undefined;
  const assets=useMemo(() => pkg.previewAssets(stage.parameters),[pkg,stage]);
  const student=(child>=0&&/activity\.setView/.test(source))||part.keys?.at(-1)==='studentHtml';
  const request=useMemo(()=>classroom(stage.parameters,assets,student,samples,stage,original,source),[classroom,stage,assets,student,samples,original,source]);
  function snapshot(){
    const page=buffer.current?.getHTML()??original;
    if(page===original)return drafts;
    return {...drafts,[part.id]:child<0?page:children[child].replace(page)};
  }
  function select(next:number,sub:number,index=next===root?stageIndex:0,scope=next===root?local:true){
    try{
    const nextDrafts=snapshot(),p=pkg.parts[next],raw=nextDrafts[p.id]??p.html;
    const nested=sub>=0?embeddedPages(raw)[sub]:null;
    setStageIndex(index);setLocal(scope);
    setDrafts(nextDrafts);setRoot(next);setChild(nested?sub:-1);setRevision(n=>n+1);setNotice('');
    }catch(e){setNotice(String(e));}
  }
  async function save(){
    setBusy(true);setNotice('');
    try{
      const bytes=await saveCoursePackage(pkg,snapshot(),align);
      download(bytes,pkg.file.name.replace(/(\.[^.]+)$/,'-修改后$1'),'application/octet-stream');
      setNotice('已生成文件，请在另存窗口选择保存位置。');
    }catch(e){setNotice('导出失败：'+String(e));}finally{setBusy(false);}
  }
  const teacher=/activity\.setView/.test(source);
  return <main className="ocpkg"><header><h1>OpenClass HTML Studio</h1><span>{pkg.file.name}</span></header>
    <aside><h2>组件网页</h2><select aria-label="选择组件网页" value={root} onChange={e=>select(+e.target.value,-1)}>{pkg.parts.map((p,i)=><option key={p.id} value={i}>{p.label}</option>)}</select>
    <StageControls stages={stages} index={stageIndex} local={local} change={(i,scope)=>select(root,child,i,scope)}/>
    <button aria-pressed={child<0} onClick={()=>select(root,-1)}>{teacher?'教师端':'主页面'}</button>
    {children.map((c,i)=><button key={i} aria-pressed={child===i} onClick={()=>select(root,i)}>{teacher&&children.length===1?'学生端':('内嵌页面 '+(i+1))}{childLabels[i]?' · '+childLabels[i]:''}</button>)}
    {pkg.declarationMismatch&&<div className="ocpkg-warning"><strong>原组件的能力声明不一致</strong><p>OpenClass 会拒绝导入。组件定义列出的能力为 {(pkg.files['definition.json'].requiredCapabilities??[]).join('、')||'无'}。</p>
      <label><input type="checkbox" checked={align} onChange={e=>setAlign(e.target.checked)}/>另存时按组件定义修正清单</label></div>}
    <label><input type="checkbox" checked={samples} onChange={e=>setSamples(e.target.checked)}/>预览示例学生作品</label><small>仅在本机预演。可在学生端试填提交，再切回教师端读取。关闭示例只显示本次试填的数据。</small>
    <small>切换阶段保留草稿。源码、题库和素材替换属于共用内容。课堂发布和提交请在 OpenClass 中验证。</small></aside>
    <PackagePageEditor key={revision} initial={original} rule={local?rule:undefined} staged={!!rule} buffer={buffer} classroom={request}/>
    <footer><span role="status">{notice}</span><button onClick={()=>{
      if(((buffer.current?.getHTML()??original)===original&&!pkg.parts.some(p=>Object.hasOwn(drafts,p.id)&&drafts[p.id]!==p.html))||confirm('关闭组件编辑？请确认需要的修改已另存。'))onClose();
    }}>返回打开课件</button><button className="primary" disabled={busy} onClick={save}>{busy?'正在生成…':'另存为'+(pkg.component?'组件包':'课件')}</button></footer>
  </main>;
}
