const {app,BrowserWindow,ipcMain,dialog,session}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
app.setName('OpenClass HTML Studio');
let window;
app.whenReady().then(()=>{
  const entry=pathToFileURL(path.join(__dirname,'../dist/index.html')).href;
  window=new BrowserWindow({width:1440,height:980,minWidth:900,minHeight:640,title:'OpenClass HTML Studio',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webviewTag:false}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',(e,url)=>{if(url!==entry)e.preventDefault();});
  session.defaultSession.setPermissionCheckHandler((wc,permission,_origin,details)=>permission==='local-fonts'&&wc===window.webContents&&details.isMainFrame===true&&details.requestingUrl===entry);
  session.defaultSession.setPermissionRequestHandler((wc,permission,callback,details)=>callback(permission==='local-fonts'&&wc===window.webContents&&details.isMainFrame===true&&details.requestingUrl===entry));
  const resources=require('./html-resource-download.cjs').createResourceDownloader({
    settingsPath:path.join(app.getPath('userData'),'html-resources.json'),
    defaultDirectory:path.join(app.getPath('downloads'),'OpenClass HTML Studio 资源'),
    pickDirectory:async(defaultPath)=>{const r=await dialog.showOpenDialog(window,{title:'选择资源下载目录',defaultPath,properties:['openDirectory','createDirectory']});return r.canceled?undefined:r.filePaths[0];}
  });
  ipcMain.handle('html-resources:operation',(event,request)=>{
    if(event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==entry)throw Error('不允许网页内容调用本地文件操作');
    if(!request||!['directory','choose','lookup','download'].includes(request.operation))throw Error('无效操作');
    if(['lookup','download'].includes(request.operation)&&(typeof request.url!=='string'||request.url.length>16384))throw Error('无效资源地址');
    return resources(request.operation,request.url);
  });
  session.defaultSession.on('will-download',(_event,item)=>item.setSaveDialogOptions({title:'保存编辑后的网页',defaultPath:path.join(app.getPath('downloads'),item.getFilename())}));
  window.loadURL(entry);
});
app.on('window-all-closed',()=>app.quit());
