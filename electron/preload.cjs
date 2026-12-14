const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('openclass',Object.freeze({htmlResources:(operation,url)=>ipcRenderer.invoke('html-resources:operation',{operation,url})}));
