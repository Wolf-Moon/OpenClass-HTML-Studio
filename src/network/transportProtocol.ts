export function transportCapability(operation: string): string {
  if (['collection.list','collection.export'].includes(operation)) return 'network.files.v1';
  if(['stickyWall.configure','stickyWall.list','stickyWall.submit','stickyWall.move','stickyWall.remove'].includes(operation))return 'network.stickyWall.v1';
  if (
    [
      'activity.publish',
      'activity.setView',
      'activity.resourceSet',
      'activity.resourceRead',
      'activity.studentView',
      'activity.list',
      'activity.read',
      'activity.control',
      'activity.submit',
      'activity.sharedUpdate',
      'activity.removeSubmission',
      'activity.export',
      'group.assign',
      'group.list',
      'group.rename',
      'roster.list',
      'roster.removeOffline',
    ].includes(operation)
  )
    return 'network.activities.v1';
  if (['scratch.catalog','scratch.source','scratch.fork','scratch.deleteRole','scratch.configure','scratch.configureTeams','scratch.policy','scratch.bind','scratch.open','scratch.list','scratch.submissions','scratch.submit','scratch.claim','scratch.release','scratch.heartbeat','scratch.accept','scratch.export','scratch.editor','scratch.resource','scratch.access'].includes(operation)) return 'network.scratch.v1';
  if (['screenView.list','screenView.stopAll','screenView.invite','screenView.read','screenView.invitations','screenView.respond','screenView.frame','screenView.heartbeat','screenView.stop'].includes(operation)) return 'network.screenView.v1';
  if (['liveWall.configure','liveWall.list','liveWall.begin','liveWall.stop','liveWall.heartbeat','liveWall.close'].includes(operation)) return 'network.liveWall.v1';
  if (['photoWall.configure', 'photoWall.list', 'photoWall.submit'].includes(operation))
    return 'network.files.v1';
  if (['capabilities', 'events', 'context'].includes(operation)) return 'network.files.v1';
  if (
    [
      'file.begin',
      'file.append',
      'file.finish',
      'file.list',
      'file.status',
      'file.read',
      'file.publish',
      'file.remove',
      'file.cancel',
      'file.pickAndUpload',
    ].includes(operation)
  )
    return 'network.files.v1';
  if (
    [
      'stream.begin',
      'stream.append',
      'stream.finish',
      'stream.read',
      'stream.manifest',
      'stream.cancel',
      'stream.recordStart',
      'stream.recordStop',
      'stream.play',
      'stream.stop',
    ].includes(operation)
  )
    return 'network.streams.v1';
  if (
    [
      'rtc.open',
      'rtc.accept',
      'rtc.close',
      'rtc.signal',
      'rtc.poll',
      'rtc.authorize',
      'rtc.captureStart',
      'rtc.captureStop',
      'rtc.connect',
      'rtc.acceptPeer',
      'rtc.closePeer',
    ].includes(operation)
  )
    return 'network.rtc.v1';
  throw Error('未开放的联网操作');
}

const networkBaseProtocol = `
教师本地HTML和学生组件支持OpenClass.request("capture",{command:"open",mode:"audio"|"video",audio?:true})。用户须在宿主采集窗口点击开始。status返回state/error/bytes；sample在recording返回2048点audio波形/sampleRate和视频image JPEG快照；不是连续无丢帧音频。stop结束录制，result在finished返回data录制dataURL，close释放设备及结果。最多120秒/8MiB；HTTPS或localhost；离开任务释放设备。外部网页无桥，跨设备直播使用已有其他接口。
学生组件还可request("capture",{command:"upload",name:"作品名"})上传已完成的本次录制，只传给教师，channel固定为本活动ID，返回文件元数据/id；重复上传同一录制返回同一文件。不能通过该接口上传任意路径或读其他文件；可把返回fileId写入json标注提交。教师以network.files.v1的file.list/read读取，用本组件保存声明控制是否允许下载。该upload命令仅学生界面；教师本地HTML可用既有文件接口上传result数据。
活动素材与结构化标注：activity.resourceSet {id,key,data}仅教师向活动发布一个dataURL资源（PNG/JPEG/WEBP/GIF、audio/*、video/*，每个dataURL最多1MiB，每活动200项/32MiB）。activity.resourceRead {id,key}返回{key,data}，学生自定义界面只能读取本活动，不读取其他工程素材；按需读取/缓存，勿把图片塞进shared或parameters。大媒体应使用既有文件分块协议，学生界面尚未直接开放该文件协议。activity.publish字段新增type:"json"，用于标注数组、文本数据集等，例values:{labels:[{imageId:"image-1",label:"猫"}]}；总提交最多64KiB、单字符串10000字符、深度10、每容器1000项，无任意代码。每人/组仅一份提交，allowReplace:true时提交完整清单覆盖旧版本；不是追加日志，重复请求用相同requestId。教师通过activity.list读取提交，组件应自行验证图片编号及类别合法性、处理投票平票。新任务版本需restart并同步datasetVersion防旧标签混入。教师已提供图片时学生只提交文字标签，不需要再次上传原图。
自定义学生界面（network.activities.v1）：先activity.publish，再由教师activity.setView {id,html,parameters:{}}发布最多512KiB单文件HTML及16KiB公开参数；同活动重新发布界面会更换界面版本，学生重载，所以不要在轮询中反复setView。界面参数不得含密钥。activity.read的studentView仅为{version}，activity.studentView {id}按需读取HTML及parameters。activity.read还返回startedAt（本轮服务端开赛毫秒）、serverTime、ownTime（本人提交接收毫秒）；restart更新startedAt。界面绑定到activityId，配合组件collection:{version:1,source:"activity",idParameter:"activityId",label:"学生答案"}参与教师当前页筛选；allowSaveData仍默认false，不必为读取成绩而开启下载。activity.list教师可只读取得submissions，activity.export是受保存权限控制的下载路径，排行请勿误用。
学生HTML自动获得OpenClass.request("context")，返回role:"student"、parameters、本人identity.name/groupName、空assets。只允许OpenClass.request("network",{operation:"activity.read"或"activity.submit"或"activity.resourceRead",payload:{id:绑定活动ID,...}})，不能操作其他任务、教师控制接口、任意网络或父DOM；无Bearer凭据注入。学生HTML不用fetch API。原有发布字段仍决定提交结构及验证。教师通过activity.sharedUpdate同步公开题目和模式，学生轮询activity.read获取；成绩/反馈按需写公开shared，不放隐私。iframe只有allow-scripts并限制外网、表单和子frame，支持内联JS/CSS/data媒体。SDK自动按内容高度适配（320～2400px），更长内容滚动；可以request("resize",{height})。iframe.on网络事件暂不支持，须轮询，不要声称任意双向网络接口全部开放。
教师本地HTML的context.parameters现返回宿主组件参数值，role="teacher"；不联网也可读取。可用enum参数boardSize控制算法，teacher资产可经context.assets取声明资源并用activity.setView发送原始HTML，勿发送含宿主注入桥令牌的document.outerHTML。外部URL没有此桥。
通用联网活动（network.activities.v1）：已有学生端安全表单渲染器和课堂服务状态，投票、选择、文字/数值收集可用原生声明式组件制作，不要宣称必须HTML或另外搭服务器。activity.publish:{id,title,mode:"person"|"group",allowReplace:boolean,fields:[{id,label,type:"choice"|"multiple"|"text"|"number"|"boolean"|"json",required?:boolean,options?:[{id,label}]}]}仅教师，首次发布即开放；相同id再次发布返回原活动，不覆盖或清空。不同题目用不同id。编号为1至80位ASCII字母数字下划线短横线点。选项2至30个，字段1至20个，每课堂最多50活动。
activity.read:{id}返回id/title/fields/mode/allowReplace/runId/revision/status/revealed/total/counts/shared/own；counts按字段编号、选项编号计数，学生在reveal前看不到counts。activity.list:{}列出活动，教师可见提交；activity.export:{id}仅教师返回含submissions的JSON用于存档。activity.control:{id,action:"open"|"paused"|"closed"|"reveal"|"restart"}仅教师，restart更换runId并清空本活动提交和shared；暂停或结束不接受新提交。activity.removeSubmission:{id,key}仅教师，key为参与者ID或小组编号。课堂面板有可视化管理、分组和下载结果入口。
学生activity.submit:{id,runId,requestId,values:{字段编号:答案}}以Bearer真实身份判定，不能伪造participantId或group；相同requestId重试幂等，改答案需新requestId。group.assign:{participantId,groupName:"小组中文名"}仅教师，按已有名称合组或新建；兼容group:稳定ID或null（恢复个人组）。group.rename:{groupId,name}修改全组显示名。roster.list:{}或group.list:{}教师列全班、学生仅自身，返回id/name/groupId/groupName/groupNumber/personalNumber/online。roster.removeOffline:{participantId}仅教师清除断联超过15秒学生，撤销旧凭据并停止推流。context.participants也包含这些字段；学生context.identity为自身。默认每位学生单独成组且组名为学生姓名；同名加入被拒绝，原设备凭据可重连恢复原身份。组件不得让学生自行选择或声明小组，提交身份只能来自服务端。照片/录像墙submissionMode=person/group选择按个人或教师分组收集，submit/begin不传group；服务端决定位置，教师返回记录有displayName/studentName/groupName/groupId。mode=group只接受教师已分组成员，同组共享一份答案；mode=person每人一份。allowReplace=false拒绝再次提交。activity.sharedUpdate:{id,revision,value}仅教师，以读取到的revision原子替换JSON基础值/列表/字典，冲突须重读，最大64KiB；shared公开给学生，不得存隐私资料。服务结束清空活动，翻页不会清空。
活动事件networkEvent类型activity.started/submitted/changed/ended、group.changed。仍属openclass.transport.v1，活动事件包含activityId/runId/revision，组件必须按activityId过滤再activity.read；广播事件不包含答案和个人身份。学生表单使用现有扫码入口，无需分发课件。可在事件动作链中使用{type:"hostVariableUpdate",payload:数据表达式}写已有宿主变量，payload求值为{variable:"global.名称"或"page.名称",operation:"set"或其他已有数据操作,value:{literal:值}}；也可{type:"playSequence",sequenceId:"已有子序列ID"}触发跨对象子序列，或showMedia/showPage/navigateSlide。勿将网络共享数据与组件本地变量混为一谈。
原生学生屏幕展示：org.openclass.network.screen-view@1.0.0，requiredCapabilities含network.screenView.v1和network.rtc.v1；固定部件viewer，参数viewId/title/mode(activity默认、screen系统投屏)/initialExpanded/borderless/expandedWidth/expandedHeight。教师可以邀请多名学生，学生明确接受或拒绝，教师只能观看不能控制。只为已接受的画面自动宫格排版，按画面比例完整显示。默认活动画面以约1秒间隔发送只读DOM/Canvas快照，不传音频，不保证视频帧率；Scratch及组件自带学生界面已接入快照适配，任意外部网站、受保护视频不保证捕获。screen模式调用getDisplayMedia，必须由学生操作授权及选择范围，安卓部分浏览器不支持，不得声称可以绕过系统选择器。组件隐藏不停止学生活动/提交或展示连接；收起与停止分开，停止清除临时画面。无录制或下载。
投屏传输支持可选gzip：screenView.frame可用gzip字段（base64的gzip UTF-8 HTML）代替html，解压后仍受60万字符限制；screenView.list带compressed:true时可返回gzip，未声明则回传html。相同画面只发心跳，教师按组件目标帧率获取增量，学生采集按批次让出主线程，避免长时间阻塞触摸。投屏协议：screenView.invite:{id,ownerId,studentId,title,mode,frameRate?}教师邀请，id为独立展示会话ID，ownerId为组件viewId；frameRate为1..30的目标帧率，省略时activity=1、screen=15；邀请和读取返回frameRate及教师分配的groupName。同一学生最多一个邀请/展示，同时最多64人（不是性能保证，需按设备和网络调整帧率）。screenView.list:{id:ownerId,after?:{会话id:seq}}教师读取并续约，返回views含state及有变化的frame。screenView.stopAll:{id:ownerId}教师停止本组件；screenView.read:{id,after?}读取单会话。学生通过screenView.invitations获取自己的邀请，screenView.respond:{id,invitation,accept}明确答复；screenView.frame:{id,invitation,html,width,height}仅接受后activity模式可发，单帧最多600000字符，尺寸1..4096；screenView.heartbeat:{id,invitation}续约；screenView.stop:{id,invitation}本人或教师停止。学生只使用邀请返回的invitation，不得模拟用户同意。screen模式接受后返回callId，使用既有WebRTC SDK。教师及学生超过15秒无心跳自动清除，课堂结束不保存画面。新增学生界面可复用宿主快照适配，无需学生挑选屏幕，无远程控制API。
原生实时录像墙（可直接从内置联网组件插入，也支持组件包）：requiredCapabilities含network.liveWall.v1和network.rtc.v1，固定部件title/connection/connect/gallery，重复模板photo/caption；参数wallId、title、groups(1..32)、quality(low/medium)、columns(0自动)、gap、fit(contain/cover)、showNames、showTitle。用户包示例user.network-live-wall@1.0.0，未安装不能假定存在此definitionId。可按上述协议生成原生组件，教师可编辑全部模板外观，无需HTML。学生端只能使用服务端分配的身份，可以选择前后摄像头，音频默认关闭；默认320×240/10fps或640×480/15fps的ideal约束，实际由设备决定。教师默认静音，同组已有推流时禁止另一设备抢占，可放大或停止接收。只显示实际推流组，不保存录像；离页关闭接收，学生停止摄像头。学生摄像头需要受信任HTTPS，普通局域网HTTP不能使用。服务操作liveWall.configure:{id,title,groups,quality,submissionMode?}、liveWall.list:{id}、liveWall.close:{id}仅教师；liveWall.begin:{id}仅学生，服务端按submissionMode=person/group确定身份，返回group、identity和callId；不得让学生选择小组，再用SDK startPeer(callId,localStream)发送；liveWall.heartbeat/stop:{id,group,callId}仅本人或教师；15秒无教师或学生心跳会结束会话。32路是协议上限，不保证低配设备性能，建议4至8组流畅画质。同页多墙使用不同wallId。
原生小组照片墙：优先插入org.openclass.network.photo-wall@1.0.0，参数wallId（ASCII编号）、submissionMode（person按个人/group按教师分组）、groups（旧版兼容）、columns（0自动）、gap、fit（contain/cover）、showNames、title、showTitle。network.photoWall.v1由宿主渲染，固定部件title/connection/connect/gallery，重复模板photo/caption，可在外观编辑器自由调整。学生端已提供素材上传，提交身份由服务端按submissionMode=person/group决定，学生不能自选小组；默认每组一图，multiple=true开启多图，minPhotos/maxPhotos为1至50且最少不得大于最多，整批提交校验后替换本组全部照片。点击封面悬浮放大，双箭头切组、单箭头切本组照片。network.files.v1亦支持photoWall.configure:{id,title,groups,submissionMode?,mediaMode?,multiple?,minPhotos?,maxPhotos?}（仅教师）、photoWall.list:{id}（仅教师，返回photos含group/groupId/groupName/studentName/displayName/fileId（封面）/files:[{fileId,name}]）、photoWall.submit:{id,fileId}或{id,fileIds:[...]}（学生，先上传到channel=photo-wall.ID，图片JPEG/PNG/WEBP且8MB以内；视频MP4/WebM/MOV且1024MB以内，受浏览器解码能力约束。mediaMode=photo/video/mixed，默认photo；学生文件选择和服务端均校验类型。submit可附details:[{fileId,posterId?,width?,height?}]，视频posterId为同墙、同学生上传的JPEG/PNG/WEBP封面，数量限制只计算主文件。服务端校验封面归属，替换时回收旧视频及封面；教师列表files保留mime/video/posterId/width/height。autoOrient=true按实际图片或视频比例排版，实时录像随视频resize重新布局）。课堂结束清空。
联网组件接口（transport v1，原生声明式优先）：宿主已支持文件收发、媒体分段和WebRTC信令，不得声称完全不能联网。由导出HTML的联网课堂面板配对独立课堂服务，组件不保存密钥或自行建立服务器。
声明requiredCapabilities包含network.files.v1/network.streams.v1/network.rtc.v1相应能力。原生动作{type:"networkRequest",operation:"file.list",payload:{literal:{}},resultVariable:"reply"}；payload为数据表达式，reply为已声明dictionary实例变量（需要data.v1），成功写入{ok:true,value:结果}并继续后续动作，失败写入{ok:false,error:说明}并停止动作链。二进制不能放实例变量（256KiB限制）。
原生事件source:{elementId:"稳定部件ID",event:"networkEvent",networkType:"file.completed",eventVariable:"event"}，event为dictionary实例变量。事件命名空间openclass.transport.v1，含sessionId/id/sequence/time；类型file.started/progress/completed/shared/removed、stream.started/progress/completed、rtc.offered/accepted/closed、events.reset。事件可连接现有条件、数据、动画、页面和弹窗动作。
network.files.v1操作：context返回身份和教师可见学生ID；capabilities返回限额；events:{after}返回增量事件；file.pickAndUpload:{accept,channel,recipients:[学生ID或"*"]}由教师点击打开文件选择器；file.begin:{requestId,name,mime,size,channel,recipients}；file.append:{id,offset,base64}；file.status:{id}；file.finish:{id,sha256?}；file.list:{channel?}；file.read:{id,offset,length}；file.cancel/remove:{id}；file.publish:{id,recipients}。只用文件ID，不接受磁盘路径。学生默认只提交教师，教师可分发给指定学生或全体。支持断点续传、幂等重传、校验摘要；文件不自动写入工程或执行。
network.streams.v1：stream.begin:{requestId,name,mime,channel,recipients}（不填size），stream.append:{id,offset,base64}，stream.manifest:{id}返回segments，stream.read同file.read，stream.finish/cancel:{id}。finish之前可读取已到达字节。边传边播须WebM或fragmented MP4等可流播格式及受支持编码，不能保证任意普通MP4即时播放。
network.rtc.v1宿主操作：rtc.captureStart:{video:true,audio:true,kind?:"screen",targetPart?:部件ID}须用户点击与浏览器授权，返回captureId并提供停止按钮；rtc.captureStop:{captureId}。rtc.connect:{target:学生ID,kind:"video"或"audio",captureId?,targetPart?}返回callId；rtc.acceptPeer:{callId,captureId?,targetPart?}；rtc.closePeer:{callId}。targetPart为本组件原生部件，视频在该部件中显示，省略则用组件容器。network.streams.v1宿主操作：stream.recordStart:{captureId,mime,channel,recipients}返回fileId；stream.recordStop:{fileId}；stream.play:{fileId,targetPart?,muted?}返回playbackId；stream.stop:{playbackId}。离页自动释放宿主采集/连接/播放。
底层RTC：rtc.open:{target,kind}返回id；对方rtc.accept:{id}后rtc.signal:{id,type:"offer/answer/candidate",value:SDP或ICE对象}；rtc.poll:{id,after}返回对方信令；rtc.close:{id}；学生互连需教师rtc.authorize:{from,to,allow:true}。仅局域网P2P，不使用外网STUN/TURN，不是大规模SFU直播服务。
本地HTML如确有必要，返回networkCapabilities数组，通过OpenClass.request("network",{operation,payload})及OpenClass.on接收事件。仍禁止任意外网fetch/CDN；外部URL没有桥权限。上述功能可用原生动作，不应仅因上传/视频而改用HTML。
学生开发SDK：同源/transport-sdk.js导出createClassroomTransport(request)。request封装POST /api/transfer、学生自身Bearer凭证，JSON{operation,payload}。提供upload、read、download、subscribe、beginStream/appendStream/finishStream、playStream、capture、record、openPeer/acceptPeer。通用活动表单现已支持上述五种字段，自定义学生布局可用下述activity.setView发布受限本地HTML，不能直接向学生页面注入脚本。
限制必须说明：结束课堂删除临时文件，无持久作业存档；摄像头麦克风需要受信任HTTPS或localhost及授权。每文件1GiB、每块1MiB、课堂4GiB/256文件/32实时会话，以capabilities为准。传输事件不是共享数据库；不能声称组件实例变量跨设备自动共享。不得生成不存在的接口或静态占位应用。

Scratch原生联网创作：优先使用org.openclass.network.scratch@1.1.0。可复制其定义为user.*自定义外观，固定部件title/connection/connect/gallery，requiredCapabilities含network.scratch.v1、network.files.v1、network.activities.v1。参数taskId（ASCII任务编号）、title、engine=turbowarp/scratch3/scratch2/scratch2-native、mode=individual/groups/teams/class、starter（scratchProject素材参数，可留空）、card=file/scratch/thumbnail、preload布尔、autoAccept布尔。scratch2仅.sb2导入兼容，编辑及导出.sb3，不是原版Flash编辑器。新增scratch2-native为原版Scratch2，只接受SB2，mode必须individual，card使用file或scratch；支持独立编辑提交下载，暂不支持共创角色合并或跨组复制。素材MIME application/x.scratch.sb2或sb3，64MB以内，starter不是image/media，不要用视频或HTML冒充。
接口：scratch.configure {id,title,engine,mode,card,preload,autoAccept}仅教师，新任务创建，已有任务保持当前设置；scratch.bind {id,fileId}仅教师，fileId为已上传有效sb3。scratch.configureTeams {id,teams:[{id,name,groupIds:[课堂groupId]}]}仅教师，不修改课堂分组，每小组只能归属一个大组；已有成果拒绝改组，须新任务。scratch.policy {id,protected:[角色名称],assignments:{角色名称:groupId},leaders:{groupId:participantId},allowNew,autoAccept}仅教师。scratch.list 返回任务；scratch.open {id,key?}学生按服务端身份返回自己的工程fileId、workRevision、targets、locks、replicas和groupId，教师可指定key。
scratch.claim/release/heartbeat {id,target:角色名称}用于角色编辑权，30秒租约，学生不可领取受保护或他组角色；教师release须提供key。scratch.submit {id,fileId,title:作品名,revision,targets:[领取的角色名称]}学生提交，原生宿主负责合并；版本过期409，禁止客户端用同名角色覆盖他组。scratch.fork {id,target}创建本人角色副本；scratch.deleteRole {id,target:角色名称,revision}删除本人角色；仅当policy.leaderDelete=true时组长可删除本组其他角色，默认关闭。舞台与受保护角色不可删除。教师提供key。复制代码和造型不要求组长身份；source的kind=costume只允许本组，kind=script允许跨组只读复制。scratch.catalog {id}和scratch.source {id,key,target}允许跨组只读浏览/复制代码，不能修改来源工程。scratch.submissions {id}仅教师返回works及pending；scratch.accept {id,submissionId}审核；scratch.export {id}仅教师返回ZIP的fileId/name，再使用宿主下载。事件scratch.submitted包含taskId/team/revision/studentName，可接现有变量或动画。
scratch.access {id} 返回当前身份可领取的copyable、可独占编辑的originalEditable、实际可编辑editable及锁。scratch.fork {id,target,revision?} 为本人创建个人副本并返回spriteFileId/revision，不取得原角色编辑权。scratch.claim只申请原角色独占编辑权；指定组长后仅组长可申请。scratch.permissions事件与group.changed事件通知刷新权限，教师改权即时撤销无效锁。个人独立作品模式individual（按学生身份隔离工程，不受课堂分组影响，不提供角色分配/领取/组长；也兼容groups且本组只有一名学生）返回independent=true及template角色/预置积木ID表，直接授予editable，无需领取或分配；教师模板角色和积木不得删除，学生新增积木可编辑/删除。多人共享模式仍使用角色独占规则。deleteRole返回revision后在当前编辑器局部删除，不得重载丢弃未提交内容。教师权限面板每次打开须从scratch.list读取最新配置。本机编辑器运行资源由宿主提供scratch.editor {engine}；内置资源库通过scratch.resource {url}读取已收录的Scratch素材和TurboWarp官方扩展；不会代理任意网址。不要在组件包中嵌入外网编辑器或下载执行未收录扩展。TurboWarp第三方扩展不兼容Scratch3/2，联网或硬件扩展仍受宿主沙盒和设备能力限制。个人、小组、大组调试由宿主隔离，默认个人；允许学生创建共享变量、列表、广播，同名广播合并引用，共享数据冲突拒绝静默覆盖。不是逐积木实时同步，以角色副本与提交版本合并实现协作。
`;

// Scratch学生编辑器仅加载教师绑定工程、本组提交或本机草稿；不提供外部工程打开入口。

export const stickyWallProtocol = `绘画便签墙：优先插入org.openclass.network.sticky-wall@1.0.0，原生声明式组件，requiredCapabilities=['network.stickyWall.v1']，部件title/connection/connect/gallery可在外观编辑器调整。wallId为共享编号，mode=free学生移动自己的便签/teacher教师部署。shape=rectangle/rounded/circle/heart，width/height为60至500（墙宽1000单位），background为#RRGGBB，pattern=plain/lines/grid/dots，backgroundImage是可选工程图片素材ID。rotation=free/none/random；随机范围angleMin至angleMax（-180至180），随机一次后固定。
接口：stickyWall.configure {id,title,mode,shape,width,height,background,pattern,backgroundImage?,rotation,angleMin,angleMax}仅教师；此接口backgroundImage使用内嵌PNG/JPEG/WebP data URL且小于约500KB，组件参数使用素材ID，两者勿混淆。stickyWall.list {id,revision?}返回config字段、revision、actor、notes；修订号相同返回unchanged。stickyWall.submit {id,noteId?,revision?,objects}仅学生，每人最多10张，每墙1000张。新便签进入待部署区。objects最多600，坐标800×600，kind=pen/eraser/text/rectangle/ellipse/line，points=[[x,y],...]，color=#RRGGBB，width=1..80，texture=solid/dotted/dash；text另需text和fontSize=12..120。编辑已有便签须提供当前revision，学生只能编辑本人。stickyWall.move {id,noteId,revision,x,y,angle,deployed}中x/y为0..1，angle为-180..180；服务端验证部署身份并强制旋转规则。stickyWall.remove {id,noteId,revision}同部署权限。课堂结束清空便签，不能宣称永久保存。`;
const collectionProtocol = `网页投射：内置org.openclass.network.html-projection@1.0.0，可复制为user.*组件包，能力声明teaching.v1、network.htmlProjection.v1、network.activities.v1、network.files.v1。稳定部件title/connection/connect/messages/projectionStart/projectionStop；messages为网页区域，projectionStart和projectionStop为独立投射按钮，统一使用组件外观编辑器。参数activityId、title、widget（teachingWidget，kind:web，assetId引用工程内text/html）。widget.popup可使用标准PopupOptions并设置borderless:true隐藏学生弹窗标题栏（保留背景，点击外部关闭）；长网页支持触摸滚动。学生可点击重新连接投射重新加载当前活动，无需教师重发，内部未保存操作会重置。教师组件内显示独立可操作网页，编辑预览不抢占拖动，翻页销毁；教师手动开始/结束，通过课堂服务发送单文件网页，学生各自操作弹窗；教师翻页会结束并销毁网页，返回该页不自动开始。默认不收集、不保存学生网页状态。请提供本地自包含HTML或网页ZIP，不发明外部网站代理；投射单文件上限1024MiB，远程网络/父页面/教师控制权不开放。
跨页共享：活动名称仅用于显示，不是数据标识。组件应将活动编号暴露为shortText参数（activityId/wallId/taskId，或collection.idParameter），所有请求从该参数读取编号，不要硬编码实例ID；相同定义和版本可由宿主“使用已有活动”显式绑定。活动题目和提交配置共享，外观及allowSaveData独立；重新发布须幂等，不得在挂载/翻页时restart或清空数据。清空和重开会影响所有引用，应明确提示。仅共享本次课堂，结束课堂仍清空；不同类型不能仅凭同名合并。
保存由每个组件独立声明和设置：definition.collection为false时不保存；可为{version:1,source:"activity",idParameter:"activityId",label:"学生答案",fields:["answer"]}。source允许chat/photoWall/stickyWall/scratch/activity/files。idParameter引用编号文字参数，chat不需要；files的idParameter引用上传channel参数，同组件只收集该channel的文件；fields仅筛选活动答案字段，省略为全部。宿主自动提供默认关闭的allowSaveData及本组件单项/批量保存界面，不设置统一下载中心。组件定义中的allowSaveData默认必须false，教师在组件属性中开启，导出后生效；各实例独立。collection.bind由宿主按该声明同步实例配置，学生不可调用，不要在模型生成交互中手动授权。collection.list返回key/title/allowSaveData/entries；collection.export {key,entryKeys?,single?}返回临时fileId/name，下载完成清理；组件key为component:实例ID，其他实例不能借用其保存设置。不会自动持久化或录制直播。`;
export const networkComponentProtocol=networkBaseProtocol+'\n'+stickyWallProtocol.replace('angleMin,angleMax}仅教师','angleMin,angleMax,maxNotes?}仅教师').replace('每人最多10张','maxNotes为每人现有便签总数上限，整数1至50，默认10，待部署与已部署合计；编辑或移动不增加计数，删除释放名额')+'\n'+collectionProtocol+'\nclassroom-flow分支初版：可插入org.openclass.network.flow@1.0.0，设置flowId、title、pages:[{slideId,title}]。列表首项是学生初始页，各分支应设置为隐藏幻灯片；教师点击统一开始后学生独立选择，教师切换正常页或结束活动将撤回。仅列入pages的页面被授权。阅读页支持静态文字/图形/图片及手动播放音视频，支持对象单击updateData、条件判断、多次点击轮次和variableText绑定显示。global变量在同一学生同一活动的分支页间共享，page变量按页隔离，切页返回保留，刷新清空；不修改教师或其他学生变量。尚不执行页面对象动画、链接及其他动作。统一启动已适配内置单题/多题投票、作品墙、便签墙、Scratch、录像墙；任务编号必须互不重复，Scratch须绑定starter。不可假定任意外部组件、数独等已接入此生命周期，不得虚构flowLifecycle字段。原有组件仍可单独使用。';

export const classroomAIProtocol = `课堂大模型助手：org.openclass.network.ai-chat@1.0.0，network.aiChat.v1。可直接插入或复制为user.*调整外观，固定部件title/connection/connect/messages/input/send。instruction是教师可编辑的自定义提示词（最多8000字），与宿主默认系统提示词共同生效。conversation为空时独立，相同名称在同一工程跨页共享临时聊天记录；共享记忆不自动扩大本次读取范围。scope=current默认当页；selected配pages:[{slideId:"真实页面ID"}]；all为全部页面。readUploads/readVariables/readObjects分别控制提交信息、变量、页面内容。API Key仅在独立课堂服务配置，不得写入工程/参数/HTML，不开放给学生。不支持自动执行模型动作。本次支持文字答案、便签文字/笔迹、运行变量及对象状态，媒体和Scratch仅提交元数据，不能声称已识别视频、音频或Scratch代码。模型服务可远程或本机OpenAI兼容接口；离线HTML须配对本机课堂服务。聊天不持久保存，结束课堂清空。不向networkRequest暴露ai.*；只有宿主管理的教师助手运行器调用，外部HTML不得调用。`;

// Built-in screen settings are also included through definition.ai in generated prompts.
