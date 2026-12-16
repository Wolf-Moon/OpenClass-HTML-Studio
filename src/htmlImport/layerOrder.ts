export type LayerEdit = {z:number;relative:boolean};
export type LayerLift = {levels:number;prior?:LayerEdit};
export type LayerDestination = {levels:number;label:string};
export type LayerPeer = LayerEdit & {selector:string;label:string;raised:boolean;rank:number};
export const layerCommands = {front:'置顶',up:'上移一层',down:'下移一层',back:'置底'};
export type LayerCommand = keyof typeof layerCommands;

// The preview supplies siblings in CSS order (DOM order for equal order values).
// At z=0 positioned/stacking elements paint above ordinary in-flow content.
export function readPeers(data:unknown):LayerPeer[] {
  if(!Array.isArray(data))return [];
  const peers:LayerPeer[]=[];
  const seen=new Set<string>();
  for(const p of data){
    if(typeof p?.selector!=='string'||!p.selector||p.selector.length>=4096||seen.has(p.selector)||
       !Number.isSafeInteger(p.z)||typeof p.label!=='string')return [];
    seen.add(p.selector);
    peers.push({selector:p.selector,label:p.label.slice(0,100),z:p.z,relative:p.relative===true,
      raised:p.raised===true,rank:peers.length});
  }
  return peers.sort((a,b)=>a.z-b.z||Number(a.raised)-Number(b.raised)||a.rank-b.rank);
}

export function moveLayers(peers:LayerPeer[], selected:Set<string>, command:LayerCommand){
  const chosen=(p:LayerPeer)=>selected.has(p.selector);
  const ordered=peers.slice();
  if(command==='back'||command==='front'){
    const sign=command==='front'?1:-1;
    ordered.sort((a,b)=>sign*(Number(chosen(a))-Number(chosen(b))));
  }else{
    const delta=command==='up'?1:-1;
    for(let i=delta===1?ordered.length-2:1;i>=0&&i<ordered.length;i-=delta){
      if(chosen(ordered[i])&&!chosen(ordered[i+delta]))
        [ordered[i],ordered[i+delta]]=[ordered[i+delta],ordered[i]];
    }
  }
  const changes=new Map<string,LayerEdit>();
  if(ordered.every((item,i)=>item===peers[i]))return changes;
  // Reuse the original z slots. Split ties only when the requested order would
  // otherwise be reversed. Never push a normal element behind its background.
  let last=-Infinity;
  ordered.forEach((item,i)=>{
    let z=Math.max(last,peers[i].z);
    if(i&&last===z){
      const previous=ordered[i-1];
      const tier=(p:LayerPeer)=>Number(z!==0||p.raised||p.z!==z);
      if(tier(previous)>tier(item)||(tier(previous)===tier(item)&&previous.rank>item.rank))z++;
    }
    if(z!==item.z)changes.set(item.selector,{z,relative:item.relative});
    last=z;
  });
  // Reserve the highest two CSS levels for the editor's selection handles.
  if(last>2147483645){
    ordered.forEach((p,i)=>changes.set(p.selector,{z:i+1,relative:p.relative}));
  }
  return changes;
}
