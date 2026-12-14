import {cp,mkdir,writeFile,readFile,readdir,rename} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import JSZip from 'jszip';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const electron=path.join(path.dirname(require.resolve('electron/package.json')),'dist');
const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const name=`OpenClass-HTML-Studio-${version}-win-x64`;
const target=path.join(root,'outputs',`${name}-${Date.now()}`);
await mkdir(target,{recursive:true});
await cp(electron,target,{recursive:true,filter:p=>!p.endsWith('default_app.asar')});
await rename(path.join(target,'electron.exe'),path.join(target,'OpenClass HTML Studio.exe'));
const app=path.join(target,'resources/app');await mkdir(app,{recursive:true});
for(const folder of ['electron','dist'])await cp(path.join(root,folder),path.join(app,folder),{recursive:true});
await writeFile(path.join(app,'package.json'),JSON.stringify({name:'openclass-html-studio',version,main:'electron/main.cjs'}));
await cp(path.join(root,'LICENSE.md'),path.join(target,'OpenClass-LICENSE.md'));
await cp(path.join(root,'GUIDE.md'),path.join(target,'使用说明.md'));
let notices='Bundled JavaScript dependency licenses\n';
for(const name of ['react','react-dom','scheduler','jszip','pako','lie','immediate','setimmediate','readable-stream','core-util-is','inherits','isarray','process-nextick-args','safe-buffer','string_decoder','util-deprecate']){
  const dir=path.dirname(require.resolve(name+'/package.json'));
  const license=(await readdir(dir)).find(n=>/^licen[cs]e(?:\.|$)/i.test(n));
  if(license)notices+='\n\n=== '+name+' ===\n'+await readFile(path.join(dir,license),'utf8');
}
await writeFile(path.join(target,'THIRD-PARTY-NOTICES.txt'),notices);
const zip=new JSZip();
async function add(dir,relative=''){for(const e of await readdir(dir,{withFileTypes:true})){const rel=path.join(relative,e.name);if(e.isDirectory())await add(path.join(dir,e.name),rel);else zip.file(name+'/'+rel.replaceAll('\\','/'),await readFile(path.join(dir,e.name)));}}
await add(target);
const destination=path.join(root,'outputs',name+'.zip');
await writeFile(destination,await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6}}));
await writeFile(path.join(root,'outputs/latest.json'),JSON.stringify({directory:target,zip:destination},null,2));
console.log(destination);
