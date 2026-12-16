// Only parse a bounded, literal Web Audio score. Never evaluate page code in
// the editor, and never treat an arbitrary oscillator (e.g. a beep) as music.
export type Score={
  notes:number[];durations:number[];wave:OscillatorType;cutoff:number;
  attack:number;peak:number;tail:number;seconds:number;pauseAt:number;
};
export function readScore(script:string){
  const header=/\bplayMelody\s*\(\s*\)\s*\{\s*if\s*\(\s*!this\.audioContext\s*\|\|\s*!this\.isMusicPlaying\s*\)\s*return\s*;/g;
  const start=header.exec(script);
  if(!start||header.test(script))return;
  const at=start.index+start[0].length;
  const body=script.slice(at,at+6000);
  const literals=/^\s*(?:const|let|var)\s+notes\s*=\s*\[([\d.,\s]{1,1800})\]\s*;\s*(?:const|let|var)\s+durations\s*=\s*\[([\d.,\s]{1,1800})\]\s*;/.exec(body);
  if(!literals)return;
  const list=(s:string)=>s.trim().replace(/,$/,'').split(',').map(Number);
  const notes=list(literals[1]),durations=list(literals[2]);
  const seconds=durations.reduce((n,d)=>n+d,0);
  if(!notes.length||notes.length>128||notes.length!==durations.length||seconds>90||
    notes.some(n=>!(n>0&&n<20000))||durations.some(n=>!(n>0)))return;
  // Match the supported graph and its on/off switch together. Require both
  // sites so a replacement cannot continue playing after the switch is off.
  const toggle=/\btoggleMusic\s*\(\s*\)\s*\{[^{}]{0,500}if\s*\(\s*this\.isMusicPlaying\s*\)\s*\{\s*this\.isMusicPlaying\s*=\s*false\s*;/.exec(body);
  if(!toggle)return;
  const graph=body.slice(literals[0].length,toggle.index).replace(/\s/g,'');
  if(!graph.includes('startTime=this.audioContext.currentTime;notes.forEach((freq,i)=>{')||
    !graph.includes('osc=this.audioContext.createOscillator()')||
    !graph.includes('osc.frequency.value=freq;')||!graph.includes('filter=this.audioContext.createBiquadFilter()')||
    !graph.includes('osc.connect(filter);filter.connect(gain);gain.connect(this.audioContext.destination);')||
    !graph.includes('osc.start(startTime);osc.stop(startTime+durations[i]);startTime+=durations[i]')||
    !graph.includes('if(this.isMusicPlaying)this.playMelody()'))return;
  const wave=/osc\.type=['"](sine|square|triangle|sawtooth)['"]/.exec(graph)?.[1] as OscillatorType;
  const cutoff=Number(/filter\.type=['"]lowpass['"];filter\.frequency\.value=([\d.]+);/.exec(graph)?.[1]);
  const envelope=/gain\.gain\.setValueAtTime\(0,startTime\);gain\.gain\.linearRampToValueAtTime\(([\d.]+),startTime\+([\d.]+)\);gain\.gain\.exponentialRampToValueAtTime\(([\d.]+),startTime\+durations\[i\]\)/.exec(graph);
  if(!wave||!envelope||!(cutoff>0&&cutoff<22050))return;
  const [peak,attack,tail]=envelope.slice(1).map(Number);
  if(!(peak>0&&peak<=1&&tail>0&&tail<=1&&attack>0&&attack<=Math.min(...durations)))return;
  const pauseAt=at+toggle.index+toggle[0].length;
  return {at,score:{notes,durations,wave,cutoff,peak,attack,tail,seconds,pauseAt}};
}

export async function renderScore(score:Score){
  const rate=44100;
  const ctx=new OfflineAudioContext(1,Math.round(score.seconds*rate),rate);
  let t=0;
  score.notes.forEach((freq,i)=>{
    const oscillator=ctx.createOscillator(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    oscillator.type=score.wave;oscillator.frequency.value=freq;
    filter.type='lowpass';filter.frequency.value=score.cutoff;
    oscillator.connect(filter).connect(gain).connect(ctx.destination);
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(score.peak,t+score.attack);
    gain.gain.exponentialRampToValueAtTime(score.tail,t+score.durations[i]);
    oscillator.start(t);
    t+=score.durations[i];
    oscillator.stop(t);
  });
  const samples=(await ctx.startRendering()).getChannelData(0);
  const wav=new Uint8Array(44+samples.length*2);
  const view=new DataView(wav.buffer);
  wav.set(new TextEncoder().encode('RIFF    WAVEfmt '));
  wav.set(new TextEncoder().encode('data'),36);
  view.setUint32(4,wav.length-8,true);
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);
  view.setUint32(40,wav.length-44,true);
  samples.forEach((s,i)=>view.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,s))*32767),true));
  return wav;
}
