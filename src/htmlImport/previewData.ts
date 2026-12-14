/** Runs only inside the visual preview. Never intercept writes or forward requests to the editor. */
export function installPreviewData(token:string,fixtures:Record<string,string>){
  const seen=new Set<string>();
  function route(method:string,input:string){
    if(method.toUpperCase()!=='GET'||/^(?:blob|data|about):/i.test(input))return;
    try{
      const base='https://openclass-preview.invalid/';
      const url=new URL(input,base);
      if(!['https:','http:'].includes(url.protocol))return;
      const key=(url.origin==='https://openclass-preview.invalid'?'':url.origin)+url.pathname+url.search;
      if(!seen.has(key)&&seen.size<100&&key.length<=2048){
        seen.add(key);parent.postMessage({kind:'oci-data-route',token,route:key},'*');
      }
      return Object.hasOwn(fixtures,key)?fixtures[key]:undefined;
    }catch{return;}
  }
  const nativeFetch=window.fetch.bind(window);
  window.fetch=(input,init)=>{
    const request=input instanceof Request?input:undefined;
    const json=route(init?.method??request?.method??'GET',request?.url??String(input));
    return json===undefined?nativeFetch(input,init):Promise.resolve(new Response(json,{headers:{'Content-Type':'application/json; charset=utf-8'}}));
  };
  const open=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(method:string,url:string|URL,...rest:any[]){
    const json=route(method,String(url));
    return Reflect.apply(open,this,[method,json===undefined?url:'data:application/json;charset=utf-8,'+encodeURIComponent(json),...rest]);
  };
}
