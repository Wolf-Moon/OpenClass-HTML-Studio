import {EmbeddedResources} from './EmbeddedResources';
import {ResourceThumbnail} from './ResourceThumbnail';
import {FileBrowse} from './FileBrowse';
import {PackageEditor} from './PackageEditor';
import {openCoursePackage,type CoursePackage} from './openClassPackage';
import {useResourceRows,resourceTypes,resourceType,externalFile,resourceSize} from './resourceOptions';
import {compressFidelityHTML} from './compressHTML';
import type {CompressionLevel} from './mediaTranscode';
import {useEditHistory} from './useEditHistory';
import type {LiteralData} from './scriptText';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Project } from '../model';
import { readSource, analyze, fileContent, type Source, type WebFile } from './source';
import { buildImportedProject, buildImportedHTML, exportModifiedFidelityHTML } from './build';


import './import.css';
import './workspace.css';

import { VisualContentEditor } from './VisualContentEditor';
export function HtmlImportDialog() {
  const [coursePackage,setCoursePackage]=useState<CoursePackage>();
  const mode = 'fidelity';
  const [workspace,setWorkspace]=useState('open');
  const [embedded,setEmbedded]=useState(false);
  const [resourceSelection,setResourceSelection]=useState('');
  const [resourceStatus,setResourceStatus]=useState('全部');
  const [deletedElements, setDeletedElements] = useState<
    {
      page: string;
      selector: string;
      label: string;
      x?: number;
      y?: number;
      left?: number;
      top?: number;
    width?: number;
    height?: number;
    fontSize?: number;
    }[]
  >([]);
  const [collectionValues,setCollectionValues]=useState<Record<string,LiteralData>>({});
  const [parameterValues, setParameterValues] = useState<Record<string, string>>({});
  const [parameterAssets, setParameterAssets] = useState<Record<string, string>>({});
  const [directory, setDirectory] = useState(''),
    [downloadNote, setDownloadNote] = useState('');
  const resourceAPI = window.openclass?.htmlResources;
  useEffect(() => {

    void resourceAPI?.('directory')
      .then((r) => setDirectory(r.directory))
      .catch((e) => setError(String(e)));
  }, []);
  const [source, setSource] = useState<Source>(),
    [entry, setEntry] = useState(''),
    [replacements, setReplacements] = useState<Record<string, WebFile>>({}),
    [enabled, setEnabled] = useState<string[]>([]),
    [name, setName] = useState('导入网页'),
    [width, setWidth] = useState(1600),
    [height, setHeight] = useState(900),
    [navigation, setNavigation] = useState(false),
    [incomplete, setIncomplete] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [preview, setPreview] = useState('');
  const editSession=useMemo(()=>({source,entry}),[source,entry]);
  const history=useEditHistory({parameterValues,parameterAssets,deletedElements,collectionValues},editSession,s=>{
    setParameterValues(s.parameterValues);setParameterAssets(s.parameterAssets);setDeletedElements(s.deletedElements);setCollectionValues(s.collectionValues);setPreview('');
  });
  const analysis = useMemo(
    () => (source && entry ? analyze(source, entry, replacements) : undefined),
    [source, entry, replacements],
  );
  const resources=useResourceRows(source,entry,replacements,analysis?.issues||[]);
  const [compressionLevel,setCompressionLevel]=useState<CompressionLevel>('balanced');
  const [compressionNote,setCompressionNote]=useState('');
  const compressionAbort=useRef<AbortController|null>(null);
  async function exportCompressed(){const controller=new AbortController();compressionAbort.current=controller;try{const html=await compressFidelityHTML(standaloneHTML(),compressionLevel,controller.signal,setCompressionNote);download(html,name.replace(/[<>:"/\\|?*]/g,'_')+'-压缩.html','text/html');}finally{compressionAbort.current=null;}}
  useEffect(() => {
    setPreview('');
  }, [source, entry, replacements, enabled, name, width, height, navigation, incomplete]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function choose(files: File[]) {
    await run(async () => {
      if(files.length===1 && !files[0].webkitRelativePath && /\.(ocproj|occomp)$/i.test(files[0].name)){
        setCoursePackage(await openCoursePackage(files[0]));
        return;
      }
      setPreview('');
      setSource(undefined);setEmbedded(false);
      setParameterValues({});
      setCollectionValues({});
      setDeletedElements([]);
      setParameterAssets({});
      const s = await readSource(files);
      const home =
        s.savedFidelity?.entry || s.pages.find((p) => p === 'index.html') ||
        (s.pages.filter((p) => /(^|\/)index\.html?$/i.test(p)).length === 1
          ? s.pages.find((p) => /(^|\/)index\.html?$/i.test(p))
          : s.pages.length === 1
            ? s.pages[0]
            : '') ||
        '';
      setEntry(home);
      setEnabled(home ? analyze(s, home).parts.map((p) => p.key) : []);
      setWorkspace('edit');
      setName(s.name.replace(/\.(zip|html?)$/i, ''));
      if(s.savedFidelity){
        const saved=s.savedFidelity, next=analyze(s,home), restored:Record<string,string>={};
        for(const p of next.parts){const old=saved.parts.find(o=>o.page===p.page&&o.kind===p.kind&&(p.script?o.script?.index===p.script.index&&o.script?.start===p.script.start:o.marker===p.marker));if(old&&Object.hasOwn(saved.values,old.key))restored[p.key]=saved.values[old.key];}
        setParameterValues(restored);setParameterAssets(saved.assets);setDeletedElements(saved.deletedElements);setCollectionValues(saved.collectionValues);
      }
      setReplacements({});
      setIncomplete(false);
      setNavigation(s.pages.length > 1);
      if (home) {
        const next = await recheck(s, home, {});
        setEnabled(analyze(s, home, next).parts.map((p) => p.key));
      }
      setSource(s);
    });
  }
  async function recheck(s = source, home = entry, initial = replacements) {
    if (!s || !home || !resourceAPI) return initial;
    const next = { ...initial },
      tried = new Set<string>();
    let count = 0;
    for (let pass = 0; pass < 20; pass++) {
      const urls = [...new Set(analyze(s, home, next).issues.map((i) => i.url))].filter(
        (u) => /^https?:\/\//i.test(u) && !tried.has(u),
      );
      if (!urls.length) break;
      for (const url of urls) {
        tried.add(url);
        const r = await resourceAPI('lookup', url);
        if (!r.bytes || !r.name) continue;
        next[url] = { ...fileContent(r.name, new Uint8Array(r.bytes)), baseUrl: r.url };
        count++;
      }
    }
    setReplacements(next);
    setDownloadNote(`目录复核完成：复用 ${count} 个本地资源，未发起下载。`);
    return next;
  }
  async function downloadAll() {
    if (!source || !entry || !resourceAPI) return;
    const next = { ...replacements },
      tried = new Set<string>();
    const failures: string[] = [];
    let completed = 0;
    // Re-analyze after each batch: downloaded CSS may introduce further dependencies.
    for (let pass = 0; pass < 20; pass++) {
      const urls = [...new Set([...analyze(source, entry, next).issues.map((i) => i.url),...Object.keys(next).filter(u=>next[u].external)])].filter(
        (url) => /^https?:\/\//i.test(url) && !tried.has(url) && (resources.filter==='全部'||resourceType(url,source,next[url])===resources.filter),
      );
      if (!urls.length) break;
      for (const url of urls) {
        tried.add(url);
        setDownloadNote(`正在下载并补齐（已完成 ${completed}，失败 ${failures.length}）：${url}`);
        try {
          const r = await resourceAPI('download', url);
          if (!r.name || !r.bytes) throw Error('服务未返回资源内容');
          next[url] = { ...fileContent(r.name, new Uint8Array(r.bytes)), baseUrl: r.url };
          completed++;
          setDirectory(r.directory);
          setReplacements({ ...next });
        } catch (e) {
          failures.push(`${url}：${String(e)}`);
        }
      }
    }
    const remaining = analyze(source, entry, next).issues.length;
    setDownloadNote(
      `批量处理完成：已补齐 ${completed} 个资源（含缓存复用），失败 ${failures.length} 个，仍有 ${remaining} 项待处理。`,
    );
    if (failures.length) setError('以下资源未下载成功，可重试或手动补齐：\n' + failures.join('\n'));
  }
  const project = () => {
    if (!analysis) throw Error('请先选择文件及入口');
    return buildImportedProject(
      analysis,
      {
        name,
        width,
        height,
        enabled,
        navigation,
        incomplete,
        deletedElements,
        collectionValues,
        parameterValues: Object.fromEntries(
          Object.entries(parameterValues).filter(([k]) => enabled.includes(k)),
        ),
        parameterAssets,
      },
      replacements,
    );
  };
  const standaloneHTML=()=>{if(!analysis)throw Error('请先选择文件及入口');return buildImportedHTML(analysis,{name,width,height,enabled,navigation,incomplete,deletedElements,collectionValues,parameterValues:Object.fromEntries(Object.entries(parameterValues).filter(([k])=>enabled.includes(k))),parameterAssets});};
  function download(bytes: Uint8Array | string, filename: string, mime: string) {
    const u = URL.createObjectURL(
      new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)], { type: mime }),
    );
    const a = document.createElement('a');
    a.href = u;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  }
  if(coursePackage)return <PackageEditor pkg={coursePackage} download={download} onClose={()=>setCoursePackage(undefined)}/>;
  return (
    <main className={mode==='fidelity'?"html-import-dialog fidelity-workspace":"html-import-dialog"}>
      <header className="html-import-head"><div><small>独立网页编辑器 · V0.5.0</small><h1>OpenClass HTML Studio</h1></div><span>{source ? name : "打开 → 预览与编辑 → 导出"}</span></header>
      {mode==='fidelity'&&<nav className="oci-nav" aria-label="工作区">{[['open','打开课件'],['edit','预览与编辑'],['resources','资源与导出']].map(([id,label],n)=><button key={id} aria-current={workspace===id?'page':undefined} onClick={()=>setWorkspace(id)}><span>0{n+1}</span>{label}</button>)}</nav>}
      <div className="html-import-body" data-embedded={workspace==='resources'&&embedded} data-workspace={mode==='fidelity'?workspace:undefined}>
        {mode==='fidelity'&&!analysis&&workspace!=='open'&&<div className="oci-empty"><h2>先打开一份课件</h2><p>支持 HTML、网页 ZIP 或网页文件夹。</p><button onClick={()=>setWorkspace('open')}>打开课件</button></div>}
        <section className="oci-open-section">
        <p>保留网页交互，修改文字、图片和视频，也可以移动、交换或删除元素。原始文件不会被覆盖。</p>
        <div className="html-import-row">
          <label>
            HTML / 网页 ZIP / OpenClass 课件或组件
            <FileBrowse
              aria-label="选择 HTML 或网页 ZIP"
              type="file"
              accept=".html,.htm,.zip,.ocproj,.occomp"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void choose([f]);
                e.target.value = '';
              }}
            />
          </label>
          <label>
            或选择网页文件夹
            <FileBrowse
              aria-label="选择网页文件夹"
              type="file"
              multiple
              {...({ webkitdirectory: '' } as any)}
              disabled={busy}
              onChange={(e) => {
                if (e.target.files?.length) void choose([...e.target.files]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        {source && (
          <>
            <label>
              网页入口
              <select
                aria-label="网页入口"
                value={entry}
                onChange={(e) => {
                  setEntry(e.target.value);
                  setParameterValues({});
      setCollectionValues({});
                  setDeletedElements([]);
                  setParameterAssets({});
                  setEnabled(
                    e.target.value
                      ? analyze(source, e.target.value, replacements).parts.map((p) => p.key)
                      : [],
                  );
                }}
              >
                <option value="">请选择入口</option>
                {source.pages.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <div className="html-import-row">
              <label>
                文件名称
                <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
              </label>
              <label>
                画布宽度
                <input
                  type="number"
                  min={320}
                  max={7680}
                  value={width}
                  onChange={(e) => setWidth(Number(e.target.value))}
                />
              </label>
              <label>
                画布高度
                <input
                  type="number"
                  min={320}
                  max={7680}
                  value={height}
                  onChange={(e) => setHeight(Number(e.target.value))}
                />
              </label>
            </div>
          </>
        )}
        </section>
        {analysis && (
          <>
            {mode==='fidelity'&&workspace==='resources'&&<>
              <div className="oci-resource-tabs" role="tablist" aria-label="资源与导出">
                <button type="button" role="tab" aria-selected={!embedded} onClick={()=>setEmbedded(false)}>资源检查与导出</button>
                <button type="button" role="tab" aria-selected={embedded} onClick={()=>setEmbedded(true)}>内嵌资源</button>
              </div>
              {embedded&&<EmbeddedResources analysis={analysis} name={name} values={parameterValues} assets={parameterAssets} edits={deletedElements} collections={collectionValues}/>}
            </>}
            <section className="oci-resources-section"><h2 className="oci-resource-title">资源整理与导出 <small>检查素材状态，选择嵌入或保留外链</small></h2>
            <div className="oci-resource-stats" role="group" aria-label="资源状态筛选">{[['已嵌入','已嵌入'],['待处理','未就绪'],['外链','保持外链']].map(([status,label])=><button type="button" key={status} aria-pressed={resourceStatus===status} onClick={()=>{setResourceStatus(resourceStatus===status?'全部':status);setResourceSelection('');}}>{label}<strong>{resources.allRows.filter(i=>status==='外链'?i.external:status==='已嵌入'?i.embedded:!i.external&&!i.embedded).length}</strong><small>{resourceStatus===status?'再次点击显示全部':'点击筛选'}</small></button>)}</div>
            <small>统计范围：已识别的外部／缺失资源及补齐记录。</small>
            <h3>资源检查 · {analysis.issues.length} 项待处理</h3>
            <p>
              静态检查不会联网。点击下载时才访问对应
              URL；下载后自动补齐该项，脚本中的动态地址可能仍不可用。
            </p>
            <div className="html-import-row">
              <label>
                资源下载目录
                <input
                  aria-label="资源下载目录"
                  readOnly
                  value={directory}
                  placeholder="请在 Electron 中选择下载文件夹"
                />
              </label>
              <button
                disabled={busy || !resourceAPI}
                onClick={() =>
                  void run(async () => {
                    const r = await resourceAPI!('choose');
                    setDirectory(r.directory);
                    await recheck();
                  })
                }
              >
                选择下载文件夹
              </button>
              <button
                disabled={busy || !resourceAPI}
                onClick={() =>
                  void run(async () => {
                    await recheck();
                  })
                }
              >
                重新检查下载目录
              </button>
              <button
                disabled={
                  busy || !resourceAPI || !resources.rows.some((i) => /^https?:\/\//i.test(i.url))
                }
                onClick={() => void run(downloadAll)}
              >
                下载嵌入筛选结果
              </button>
            </div>
            {!resourceAPI && <small>指定目录下载需使用 Electron；此处仍可手动补齐本地文件。</small>}
            {downloadNote && <p role="status">{downloadNote}</p>}
            <div className="html-import-actions"><label>素材类型 <select aria-label="素材类型" value={resources.filter} onChange={e=>resources.setFilter(e.target.value)}>{resourceTypes.map(t=><option key={t}>{t}</option>)}</select></label>
              <button disabled={busy||!resources.rows.some(i=>/^https?:\/\//i.test(i.url))} onClick={()=>setReplacements(r=>({...r,...Object.fromEntries(resources.rows.filter(i=>/^https?:\/\//i.test(i.url)).map(i=>[i.url,externalFile(i.url)]))}))}>{resources.filter==='全部'?'全部保持外链':'筛选结果全部保持外链'}</button>
            </div><p>外链资源需要联网，不下载、不嵌入。外部样式或脚本可能还依赖其他地址，预览时请确认显示效果。</p>

            <small>状态筛选只影响列表；批量操作按上方素材类型执行。</small>
            {resources.rows.length === 0 ? (
              <p>当前素材类型没有资源记录；静态检查不代表全部动态资源已验证。</p>
            ) : (
              <><div className="oci-resource-columns"><span>资源名称</span><span>状态</span><span>类型</span><span>资源详情</span></div><ul className="html-import-issues oci-resource-list">
                {!resources.rows.some(i=>resourceStatus==='全部'||(resourceStatus==='外链'?i.external:resourceStatus==='已嵌入'?i.embedded:!i.external&&!i.embedded))&&<li className="oci-resource-empty">没有符合当前类型和状态的素材。再次点击选中的汇总卡片可取消状态筛选。</li>}
                {resources.rows.filter(i=>resourceStatus==='全部'||(resourceStatus==='外链'?i.external:resourceStatus==='已嵌入'?i.embedded:!i.external&&!i.embedded)).map((i, index) => (
                  <li key={i.from + i.url} className={resourceSelection===i.url?'selected':''}>
                    <button className="oci-resource-name" aria-expanded={resourceSelection===i.url} title={i.url} onClick={()=>setResourceSelection(resourceSelection===i.url?'':i.url)}><ResourceThumbnail type={i.type} src={replacements[i.url]?.src||source?.files[i.url]?.src} text={(replacements[i.url]||source?.files[i.url])?.mime==='image/svg+xml'?(replacements[i.url]||source?.files[i.url])?.text:undefined}/><span className="oci-resource-filename">{i.url.split('/').pop()?.split('?')[0]||i.url}</span></button>
                    <strong className={'oci-status-badge '+(i.external?'external':i.embedded?'ready':'pending')}>{i.external?'保持外链':i.embedded?'已嵌入':'待处理'}</strong><span className="oci-resource-kind">{i.type}</span>
                    <div className="oci-resource-detail" hidden={resourceSelection!==i.url}>
                    <h3>资源详情</h3><h4>{i.url.split('/').pop()?.split('?')[0]||i.url}</h4>
                    <dl><dt>类型</dt><dd>{i.type}{replacements[i.url]?.mime&&!replacements[i.url]?.external?' · '+replacements[i.url].mime:''}</dd><dt>状态</dt><dd>{i.external?'保持外链 · 需联网':i.embedded?'已嵌入 · 可离线使用':i.message}</dd><dt>大小</dt><dd>{resourceSize(replacements[i.url])}</dd></dl>
                    {resourceSelection===i.url&&i.type==='图片'&&replacements[i.url]?.src?.startsWith('data:image/')&&<img alt="资源缩略图" src={replacements[i.url].src}/>}
                    {/^https?:\/\//i.test(i.url)&&<button disabled={busy||i.external} onClick={()=>setReplacements(r=>({...r,[i.url]:externalFile(i.url)}))}>保持外链</button>}
                    <code>{i.url}</code>
                    <small>引用页面：{i.from}</small>
                    {/^https?:\/\//i.test(i.url) && (
                      <button
                        disabled={busy || !resourceAPI}
                        onClick={() =>
                          void run(async () => {
                            setDownloadNote('正在下载：' + i.url);
                            try {
                              const r = await resourceAPI!('download', i.url);
                              const content = fileContent(r.name!, new Uint8Array(r.bytes!));
                              content.baseUrl = r.url;
                              setReplacements((previous) => ({ ...previous, [i.url]: content }));
                              setDirectory(r.directory);
                              setDownloadNote('已下载并补齐：' + r.path);
                            } catch (e) {
                              setDownloadNote('下载未完成，可重试或手动补齐');
                              throw e;
                            }
                          })
                        }
                      >
                        下载并补齐
                      </button>
                    )}
                    <input
                      aria-label={'补齐资源 ' + index}
                      type="file"
                      disabled={busy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f)
                          void run(async () => {
                            if (f.size > 128 * 1024 * 1024)
                              throw Error('单次补齐文件请小于128MB；更大文件请放入网页ZIP');
                            const content = fileContent(
                              f.name,
                              new Uint8Array(await f.arrayBuffer()),
                            );
                            setReplacements((r) => ({ ...r, [i.url]: content }));
                          });
                        e.target.value = '';
                      }}
                    />
                    </div>
                  </li>
                ))}
              </ul></>
            )}
            {Object.keys(replacements).length > 0 && (
              <button disabled={busy} onClick={() => setReplacements({})}>
                清除补齐文件
              </button>
            )}
            <ul>
              {analysis.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            <label className="html-import-check">
              <input
                type="checkbox"
                checked={incomplete}
                onChange={(e) => setIncomplete(e.target.checked)}
              />
              允许缺少资源时继续（缺失内容可能空白或失效）
            </label>
            </section>
            {mode === 'fidelity' && (
              <>
                <section className="oci-edit-section"><VisualContentEditor
                  history={history}
                  collectionValues={collectionValues}
                  onCollectionsChange={v=>{setCollectionValues(v);setPreview('');}}
                  onExport={() => void run(async () => download(standaloneHTML(), name.replace(/[<>:"/\\|?*]/g,'_')+'-修改后.html','text/html'))}
                  deletedElements={deletedElements}
                  onDeletedChange={(items) => {
                    setDeletedElements(items);
                    setPreview('');
                  }}
                  analysis={analysis}
                  width={width}
                  height={height}
                  values={parameterValues}
                  assets={parameterAssets}
                  onChange={(values, assets, key) => {
                    setParameterValues(values);
                    setParameterAssets(assets);
                    setPreview('');
                    setEnabled((a) => (a.includes(key) ? a : [...a, key]));
                  }}
                /></section>
                <details className="oci-extra-section"><summary>课件选项与兼容性说明</summary>
                <label className="html-import-check">
                  <input
                    type="checkbox"
                    checked={navigation}
                    onChange={(e) => setNavigation(e.target.checked)}
                  />
                  显示包内返回／首页栏
                </label>
                <p>
                  预览会运行源网页脚本，请使用可信文件。导入内容在独立沙箱中运行，不能访问宿主对象、变量或
                  API Key。未选择外链的网络资源与请求被 CSP
                  阻止；不支持服务器、任意模块依赖或浏览器存储等能力，不等于完整网页兼容环境。
                </p>

                </details>
              </>
            )}
          </>
        )}
        {analysis&&mode==='fidelity'&&<section className="html-import-summary oci-export-compact"><h3>导出设置</h3><p>原样导出保留当前素材；压缩导出处理已嵌入的图片、音频和视频，外链资源保持原样。</p><div className="oci-compression-row"><label>压缩等级 <select aria-label="导出压缩等级" value={compressionLevel} onChange={e=>setCompressionLevel(e.target.value as CompressionLevel)}><option value="light">轻度（较清晰）</option><option value="balanced">均衡</option><option value="small">较小体积</option></select></label> <button disabled={busy} onClick={()=>void run(exportCompressed)}>压缩并导出 HTML</button> {busy&&compressionAbort.current&&<button onClick={()=>compressionAbort.current?.abort()}>取消压缩</button>}</div><p>仅压缩导出副本中的图片、音频和视频；外链、动态图像、矢量图保留原样。压缩失败或体积增大时保留原素材。音视频可能需要较长时间。</p><pre role="status" style={{whiteSpace:'pre-wrap'}}>{compressionNote}</pre></section>}
        {error && <p role="alert">{error}</p>}
        {preview && <div className="oci-final-preview" role="dialog" aria-label="最终网页预览"><header><strong>最终网页预览</strong><button onClick={()=>setPreview('')}>关闭预览</button></header><iframe title="HTML 转换预览" sandbox="allow-scripts" srcDoc={preview}/></div>}
      </div>
      <footer className="html-import-footer">
        <span role="status">{busy ? '正在处理…' : analysis ? `已识别 ${analysis.parts.length} 项可编辑内容` : '请选择 HTML、ZIP 或网页文件夹'}</span>
        <button disabled={busy || !analysis} onClick={() => void run(async () => setPreview(standaloneHTML()))}>预览最终网页</button>
        <button className="primary" disabled={busy || !analysis} onClick={() => void run(async () => download(standaloneHTML(),name.replace(/[<>:"/\\|?*]/g,'_')+'-修改后.html','text/html'))}>导出编辑后的 HTML</button>
      </footer>
    </main>
  );
}
