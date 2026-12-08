/* Broadcast companion: read public results only, never chooses or changes them. */
(()=>{
 const params=new URLSearchParams(location.search), preview=params.get('preview')==='1';
 const card=document.getElementById('pg-obs-card'),slot=document.getElementById('pg-obs-scene'),title=document.getElementById('pg-obs-phase');
 const strength=n=>({light:'Лёгкий',medium:'Средний',strong:'Крепкий',unknown:'Крепкость не указана'})[window.BarDomain.strengthGroup(Number.isFinite(n)?n:null)];
 const scene=new PandemoniumRouletteScene(slot,{obs:true,hand:false,strengthDisplay:strength});
 const client=preview?null:new PandemoniumSupabase(window.PANDEMONIUM_CONFIG,{storage:{getItem:()=>null}});
 let events=[],version=-1,offset=0,displayed='',shown=false;
 const update=async()=>{
  try{
   if(!client.configured)return;
   const data=await client.snapshot(version);
   if(Number.isFinite(data.version)){
    version=data.version;
    if(!data.unchanged)events=Array.isArray(data.rouletteEvents)?data.rouletteEvents.filter(e=>e.mode==='vote').map(PandemoniumSceneMath.presentationEvent):[];
   }
   if(Number.isFinite(data.serverNow))offset=data.serverNow-Date.now();
  }catch{ /* The current published event may finish; never manufacture one. */ }
  finally{if(client.configured)setTimeout(update,client.pollMs);}
 };
 if(preview){
  const fixture=PANDEMONIUM_DEMO_DATA;
  const event=PandemoniumSceneMath.demoEvent(fixture.events[0],Date.now()+650);
  event.displaySlots=PandemoniumSceneMath.demoSlots(event,fixture.menu);
  events=[event];
 }else void update();
 const frame=()=>{
  const now=Date.now()+offset,event=events.find(e=>e.startAt<=now&&now<e.endAt);
  if(event){
   if(!shown){shown=true;card.hidden=false;scene.resize();}
   if(displayed!==event.id){displayed=event.id;scene.setEvent(event);}
   const {phase}=scene.render(now);
   const name=['revealing','holding'].includes(phase)?'Напиток выбран':'Розыгрыш начался';
   if(title.textContent!==name)title.textContent=name;
  }else if(shown){shown=false;displayed='';card.hidden=true;scene.setEvent(null);}
  requestAnimationFrame(frame);
 };
 requestAnimationFrame(frame);
})();
