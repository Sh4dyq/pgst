/* Presentation only: existing read-only event adapter and existing renderer.
   The same scene remains alive when a snapshot rerenders the page or the user expands it. */
(() => {
  if(new URLSearchParams(location.search).get('view')==='overlay')return;
  const adapter=window.PandemoniumRoulette;
  const dialog=document.createElement('dialog'), root=document.createElement('div');
  const exit=document.createElement('button');
  exit.type='button';exit.className='pg-live-exit';exit.textContent='Вернуться к бару';
  dialog.className='roulette-live';dialog.setAttribute('aria-label','Ход и результат розыгрыша');dialog.append(exit,root);
  document.body.append(dialog);
  const viewerStrength=n=>strengthLabelFor(n,false), hostStrength=n=>strengthLabelFor(n,true);
  const scene=new PandemoniumRouletteScene(root,{hand:false,strengthDisplay:viewerStrength});
  document.removeEventListener('keydown',scene.onKey);
  const sfx=new PandemoniumRouletteSfx();
  const sound=document.createElement('button');sound.type='button';sound.className='mode pg-roulette-sound';
  let audible=false;
  function soundLabel(){sound.textContent='Звук рулетки: '+(audible?'вкл.':'выкл.');sound.setAttribute('aria-pressed',String(audible));}
  soundLabel();
  sound.addEventListener('click',()=>{
    audible=!audible;soundLabel();
    if(audible)void sfx.unlock();else sfx.follow(null,[],0);
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sfx.stop();});
  let events=[],phaseId='',expanded=false,archive=null,focusOrigin=null,lastActive='',tastedUntil=0;
  adapter.subscribe(next=>{events=next.map(PandemoniumSceneMath.presentationEvent);});
  function close(){
    expanded=false;archive=null;
    if(dialog.open)dialog.close();
    (focusOrigin?.isConnected?focusOrigin:document.querySelector('[data-live-open]:not([hidden])'))?.focus({preventScroll:true});
    focusOrigin=null;
  }
  exit.addEventListener('click',close);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  function open(e){
    const btn=e.target.closest('[data-live-open]');if(!btn)return;
    const now=adapter.getServerTime(), active=events.find(x=>now>=x.startAt&&now<x.endAt);
    const past=events.filter(x=>now>=x.endAt).sort((a,b)=>b.endAt-a.endAt)[0];
    if(!active&&!past)return;
    scene.setEvent(active||past);scene.replay();
    focusOrigin=btn;expanded=true;archive=active?null:past;
    if(root.parentNode!==dialog)dialog.append(root);
    root.classList.remove('pg-live-inline');
    if(!dialog.open)dialog.showModal();
    exit.focus();
    scene.resize();
  }
  document.addEventListener('click',open);
  const place=(slot,on)=>{
    const stage=slot?.closest('.pgst-stage');
    if(slot)slot.hidden=!on;
    const current=stage?.querySelector('.pgst-current');
    if(current){
      const phase=scene.phase?.phase;
      const showingDrink=on&&current.dataset.drinkReady==='1'&&['revealing','holding'].includes(phase);
      current.hidden=on&&!showingDrink;
      const q=on&&phase==='revealing'&&!scene.media?.matches?scene.phase.progress:1;
      const opacity=showingDrink&&q<1?String(PandemoniumSceneMath.ease((q-.10)/.60)):'';
      if(current.style.opacity!==opacity)current.style.opacity=opacity;
    }
    if(stage){
      const phase=on?(scene.phase?.phase||'opening'):'';
      stage.classList.toggle('pg-drawing',on);stage.dataset.roulettePhase=phase;
      const header=slot.querySelector('.pg-live-stage-label'), label=on&&!['revealing','holding'].includes(phase)?'Розыгрыш':'';
      if(header.textContent!==label)header.textContent=label;
    }
  };
  function frame(){
    const now=adapter.getServerTime(), event=events.find(e=>now>=e.startAt&&now<e.endAt);
    const past=events.reduce((a,e)=>e.endAt<=now&&(!a||e.endAt>a.endAt)?e:a,null);
    const slot=document.getElementById('pgst-live-slot');
    const dismissed=event&&scene.dismissed.has(event.id);
    if(event&&expanded&&archive){archive=null;scene.replay();}
    const showInline=Boolean(slot&&event&&!expanded&&!dismissed);
    const activeView=expanded?event||archive||past:showInline?event:null;
    if(activeView){
      const labelStrength=host&&s?.admin?hostStrength:viewerStrength;
      if(scene.options.strengthDisplay!==labelStrength)scene.setOptions({strengthDisplay:labelStrength});
      const target=expanded?dialog:slot;
      if(root.parentNode!==target){target.append(root);scene.resize();}
      root.classList.toggle('pg-live-inline',!expanded);
      scene.setEvent(activeView);
      scene.render(event?now:Math.max(activeView.startAt,activeView.endAt-1));
      if(expanded&&root.dataset.dismissed==='true')close();
    }
    place(slot,showInline);
    const b=document.querySelector('[data-live-open]');
    if(b){
      if(sfx.Audio&&sound.previousElementSibling!==b)b.after(sound);
      const waiting=!event&&events.some(e=>e.startAt>now);
      const label=waiting?'Рулетка готовится':event?(showInline?'Розыгрыш крупнее':'Смотреть розыгрыш'):past?'Последний результат':'';
      b.disabled=waiting;b.hidden=!label;if(b.textContent!==label)b.textContent=label;
    }
    const soundEvent=audible&&event&&!scene.dismissed.has(event.id)?event:null;
    sfx.follow(soundEvent,null,now);
    const a=typeof s!=='undefined'&&s?.active;
    const aKey=a?a.id+':'+a.turnsDone:'';
    if(a&&lastActive&&aKey!==lastActive&&Number(a.turnsDone)>0)tastedUntil=now+3200;
    lastActive=aKey;
    const phase=event?adapter.getPhase(event,now).phase:'';
    const pose=event?['revealing','holding'].includes(phase)?'result':'draw':(typeof s!=='undefined'&&s?.paused)?'pause':now<tastedUntil?'taste':(typeof s!=='undefined'&&s?.voting)?'vote':'ready';
    if(pose!==phaseId){phaseId=pose;window.dispatchEvent(new CustomEvent('pgst:reaction',{detail:{state:pose}}));}
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
