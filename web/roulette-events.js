// Read-only contract for the separate visual scene. No draw or payment happens here.
(()=>{
 const listeners=new Set();let stamp='';
 const events=()=>JSON.parse(JSON.stringify(typeof s!=='undefined'&&s?.rouletteEvents?.filter(e=>e.mode==='vote')||[]));
 function serverTime(){return typeof s!=='undefined'&&Number.isFinite(s?.serverNow)&&Number.isFinite(s?.receivedAt)?s.serverNow+Date.now()-s.receivedAt:Date.now();}
 function phase(event,time=serverTime()){
  const t=event.timings,elapsed=time-event.startAt;
  if(elapsed<0)return {phase:'scheduled',progress:0,loaded:0};
  const phases=[['opening',t.openMs],['loading',t.loadEachMs*6],['closing',t.closeMs],['spinning',t.spinMs],['firing',t.shotMs],['revealing',t.revealMs],['holding',t.holdMs]];
  let offset=0;for(const [name,duration] of phases){if(elapsed<offset+duration)return {phase:name,progress:Math.max(0,Math.min(1,(elapsed-offset)/duration)),loaded:name==='opening'?0:name==='loading'?Math.min(6,Math.floor((elapsed-offset)/t.loadEachMs)+1):6};offset+=duration;}
  return {phase:'finished',progress:1,loaded:6};
 }
 function publish(){const list=typeof s!=='undefined'&&s?.rouletteEvents?.filter(e=>e.mode==='vote')||[],next=list.map(e=>e.id+':'+e.startAt).join('|');if(next===stamp)return;stamp=next;for(const fn of listeners){try{fn(events());}catch{}}}
 window.PandemoniumRoulette={version:1,getEvents:events,getServerTime:serverTime,getPhase:phase,subscribe(fn){listeners.add(fn);fn(events());return ()=>listeners.delete(fn);}};
 setInterval(publish,250);publish();
})();
