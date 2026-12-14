/** In-memory classroom for package editing. This module never reaches a saved page. */
export type PreviewRequest = (type:string, payload:any)=>Promise<any>;
type Field={id:string;label:string;type:string;options?:{id:string;label:string}[]};
const members=[1,2].map(n=>({id:'preview-student-'+n,name:'示例学生 '+n,group:'preview-group-'+n,
  groupId:'preview-group-'+n,groupName:'示例小组 '+n,groupNumber:n,personalNumber:n,online:true}));
// Use only literal media dictionaries referenced by resourceSet. Never run the
// teacher's scripts or expose the rest of the course assets to a student page.
function publishedMedia(source:string){
  const media=new Map<string,string>();
  const names=new Set(Array.from(source.matchAll(/activity\.resourceSet['"]\s*,\s*\{[^{}]{0,256}?\bdata\s*:\s*([\w$]+)\s*\[/g),m=>m[1]));
  if(!names.size)return media;
  for(const m of source.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*\{([^{}]*)\}/g)){
    if(!names.has(m[1]))continue;
    try{
      for(const [key,v] of Object.entries(JSON.parse('{'+m[2]+'}'))){
        if(typeof v==='string'&&/^data:(image\/(?:png|jpeg|webp|gif)|audio\/(?:mpeg|wav|ogg)|video\/(?:webm|mp4));base64,[A-Za-z0-9+/]+=*$/i.test(v))media.set(key,v);
      }
    }catch{/* Expressions and non-JSON dictionaries still need teacher publication. */}
  }
  return media;
}
function exampleValue(field:Field,i:number){
  const option=field.options?.[i%(field.options.length||1)]?.id;
  switch(field.type){
    case 'number':return i+1;
    case 'boolean':return i===0;
    case 'choice':return option;
    case 'multiple':return option?[option]:[];
    case 'json':return {};
    default:return '示例回答 '+(i+1);
  }
}
function sampleImage(){
  const canvas=document.createElement('canvas');canvas.width=480;canvas.height=300;
  const c=canvas.getContext('2d')!;c.fillStyle='#d9edff';c.fillRect(0,0,480,300);
  c.fillStyle='#f5bc52';c.beginPath();c.arc(365,74,33,0,Math.PI*2);c.fill();
  c.fillStyle='#568678';c.beginPath();c.moveTo(0,268);c.lineTo(135,106);c.lineTo(260,250);c.lineTo(343,147);c.lineTo(480,275);c.lineTo(480,300);c.lineTo(0,300);c.fill();
  return canvas.toDataURL('image/png');
}
function activity(id:string,title:string){
  return {id,title,runId:crypto.randomUUID(),status:'open',revision:1,startedAt:Date.now(),mode:'group',revealed:false,allowReplace:true,
    fields:[{id:'answer',label:'回答',type:'text'}] as Field[],shared:{} as any,view:null as any,
    resources:new Map<string,string>(),answers:new Map<string,Record<string,unknown>>()};
}
export function createPreviewClassroom(){
  const activities=new Map<string,ReturnType<typeof activity>>();
  const examples=new Map<string,ReturnType<typeof activity>>();
  const walls=new Map<string,any>();
  let image='';
  const getImage=()=>(image ||= sampleImage());
  return function bind(parameters:Record<string,any>,assets:()=>Promise<Record<string,string>>,student:boolean,samples:boolean,stage?:import('./stageOptions').PreviewStage,html='',teacherHTML=''):PreviewRequest{
    const defaultId=String(parameters.activityId||'preview-activity');
    const rule=stage?.rule;
    let media:Map<string,string>|undefined;
    // Only supply an explicit discriminator used by the student document itself.
    const kind=student&&rule?html.match(/\.shared\??\.kind\s*={2,3}\s*['"]([\w.-]{1,96})['"]/)?.[1]:undefined;
    const simulated=student&&rule?{
      ...(kind?{kind}:{}),ready:true,phase:rule.value,stage:rule.value,maxPhase:stage.index,
      [rule.key]:parameters[rule.key]
    }:undefined;
    const get=(id=defaultId)=>{
      if(!activities.has(id))activities.set(id,activity(id,String(parameters.title||'示例活动')));
      return activities.get(id)!;
    };
    const example=(id=defaultId)=>{
      if(!examples.has(id))examples.set(id,activity(id,String(parameters.title||'示例活动')));
      return activities.get(id)??examples.get(id)!;
    };
    const who=members[0];
    function snapshot(a:ReturnType<typeof activity>,withRows=false){
      const submissions=members.filter(m=>samples||a.answers.has(m.id)).map((m,i)=>({participantId:m.id,key:a.mode==='group'?m.groupId:m.id,time:a.startedAt,
        values:a.answers.get(m.id)??Object.fromEntries(a.fields.map(f=>[f.id,exampleValue(f,i)]))}));
      const counts:Record<string,any>=Object.create(null);
      for(const f of a.fields.filter(f=>f.options)) counts[f.id]=Object.fromEntries(f.options!.map(o=>[o.id,submissions.filter(s=>[s.values[f.id]].flat().includes(o.id)).length]));
      return {id:a.id,title:a.title,mode:a.mode,fields:a.fields,allowReplace:a.allowReplace,runId:a.runId,status:a.status,revision:a.revision,
        startedAt:a.startedAt,serverTime:Date.now(),revealed:a.revealed,aiAllowed:[],shared:simulated?{...a.shared,...simulated}:a.shared,studentView:a.view?{version:a.view.version}:null,
        group:student?who.groupId:undefined,groupName:student?who.groupName:undefined,counts:student&&!a.revealed?{}:counts,total:submissions.length,
        own:student?submissions[0]?.values??null:null,ownTime:student&&submissions.length?a.startedAt:null,...(withRows&&!student?{submissions}:{})};
    }
    const photos=()=>members.map((m,i)=>({group:i+1,groupId:m.groupId,groupName:m.groupName,displayName:m.groupName,studentName:m.name,
      fileId:'preview-photo-'+(i+1),name:'示例作品 '+(i+1)+'.png',files:[{fileId:'preview-photo-'+(i+1),name:'示例作品 '+(i+1)+'.png',mime:'image/png',video:false,width:480,height:300}]}));
    return async(type,p={})=>{
      if(type==='context'){
        const view=activities.get(defaultId)?.view;
        return {role:student?'student':'teacher',instanceId:stage?.id??'preview-instance',identity:student?who:{id:'teacher',name:'示例教师'},
          parameters:student?{...(view?.parameters??{activityId:defaultId,title:parameters.title}),...(rule?{[rule.key]:parameters[rule.key]}:{})}:{activityId:defaultId,...parameters},assets:student?{}:await assets(),objects:[]};
      }
      if(type!=='network')throw Error('离线编辑预览未执行此操作：'+type);
      const op=p.operation,v=p.payload??{};
      if(op==='context')return {sessionId:'preview-session',role:student?'student':'teacher',participantId:student?who.id:'teacher',identity:student?who:undefined,participants:student?[who]:members};
      if(op==='roster.list'||op==='group.list')return student?[who]:members;
      if(op==='activity.list'){if(student)throw Error('仅教师可查看各组提交');const list=[...activities.values()];if(samples&&!activities.has(defaultId))list.push(example());return list.map(a=>snapshot(a,true));}
      if(op==='activity.read'){if(!samples&&!simulated&&!activities.has(v.id??defaultId))throw Error('预演课堂尚未发布此活动');return snapshot(example(v.id));}
      if(op==='activity.submit'&&student){const a=get(v.id);a.answers.set(who.id,v.values);a.revision++;return snapshot(a);}
      if(op==='activity.resourceRead'){
        const data=get(v.id).resources.get(v.key)??(student&&rule&&(media??=publishedMedia(teacherHTML)).get(v.key));
        if(data)return {key:v.key,data};
        throw Error('请先在教师端预演发布活动素材');
      }
      if(op==='activity.studentView')return get(v.id).view;
      if(!student){
        if(op==='activity.publish'){const a=get(v.id);a.title=v.title??a.title;a.mode=v.mode??'person';a.fields=v.fields??a.fields;a.allowReplace=v.allowReplace!==false;return snapshot(a);}
        if(op==='activity.setView'){const a=get(v.id);a.view={version:crypto.randomUUID(),html:v.html,parameters:v.parameters??{}};return snapshot(a);}
        if(op==='activity.sharedUpdate'){const a=get(v.id);a.shared=v.value;a.revision++;return snapshot(a);}
        if(op==='activity.resourceSet'){get(v.id).resources.set(v.key,v.data);return {key:v.key};}
        if(op==='photoWall.configure'||op==='stickyWall.configure'){walls.set(op.split('.')[0]+':'+v.id,{...v});return {...v};}
        if(op==='photoWall.list')return {groups:2,...walls.get('photoWall:'+v.id),id:v.id,photos:samples?photos():[]};
        if(op==='stickyWall.list')return {width:180,height:160,background:'#fff4ad',pattern:'plain',...walls.get('stickyWall:'+v.id),id:v.id,revision:1,actor:'teacher',
          notes:samples?members.map((m,i)=>({id:'preview-note-'+i,owner:m.id,name:m.name,deployed:true,shape:'rounded',angle:0,x:.3+i*.4,y:.5,revision:1,
            objects:[{kind:'text',color:'#172f51',width:2,texture:'solid',points:[[12,24]],text:'示例便签 '+(i+1),fontSize:24}]})):[]};
        if(op==='file.list'||op==='file.status'||op==='file.read'){
          const raw=atob(getImage().split(',')[1]);
          const files=samples?photos().map((f,i)=>({id:f.fileId,kind:'file',name:f.name,mime:'image/png',size:raw.length,received:raw.length,complete:true,owner:members[i].id,channel:v.channel??'preview'})):[];
          if(op==='file.list')return {files};
          const file=files.find(f=>f.id===v.id);if(!file)throw Error('找不到此示例文件');
          if(op==='file.status')return file;
          const offset=v.offset??0;return {id:v.id,offset,available:raw.length,complete:true,mime:file.mime,base64:btoa(raw.slice(offset,offset+(v.length??raw.length)))};
        }
      }
      throw Error('离线编辑预览未执行课堂操作：'+op);
    };
  };
}

/** Runs in the imported opaque frame. Its only endpoint is the editor's local preview. */
export function installPreviewSDK(token:string){
  let sequence=0;
  const pending=new Map<number,{resolve:(v:any)=>void;reject:(reason:Error)=>void}>();
  addEventListener('message',e=>{
    if(e.source!==parent||e.data?.token!==token||e.data.kind!=='oci-classroom-result')return;
    const task=pending.get(e.data.id);if(!task)return;
    pending.delete(e.data.id);
    if(e.data.error)task.reject(Error(e.data.error));else task.resolve(e.data.result);
  });
  const listeners=new Set<(event:any)=>void>();
  (window as any).OpenClass={on:(listener:(event:any)=>void)=>{listeners.add(listener);return ()=>listeners.delete(listener);},request:(type:string,payload={})=>new Promise((resolve,reject)=>{
    const id=++sequence;pending.set(id,{resolve,reject});
    parent.postMessage({kind:'oci-classroom-request',token,id,type,payload},'*');
  }).then((result:any)=>{
    const {operation,payload:args}=payload as any;
    if(type==='network'&&['activity.publish','activity.setView','activity.submit','activity.sharedUpdate'].includes(operation)){
      const event={type:operation==='activity.submit'?'activity.submitted':operation==='activity.publish'?'activity.started':'activity.changed',activityId:args?.id,runId:result?.runId,revision:result?.revision};
      for(const listener of listeners)queueMicrotask(()=>listener(event));
    }
    return result;
  })};
}
