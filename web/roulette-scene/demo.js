(() => {
  const $=id=>document.getElementById(id),M=PandemoniumSceneMath,data=PANDEMONIUM_DEMO_DATA,params=new URLSearchParams(location.search),obs=params.get('obs')==='1';
  if(obs)document.documentElement.classList.add('obs');
  const titles=['Голосование · выиграл напиток','Чистый случай · весь доступный пул','Оплаченный прокрут · донатер','Один напиток · шесть повторов','Случайная ветка · голоса раздельно','Нет напитков · декоративный предпросмотр'];
  const notes=['Пять видимых напитков и один слот «Случай». Победивший по голосам напиток показан среди пяти.','Шестой слот раскрывает случайный результат из полного доступного пула.','Оплачена именно рулетка. Донатер и сумма показаны в результате.','Пять камор с доступным напитком и одна со слотом «Случай».','Голосовавшие за напиток и за случай — отдельные списки.','Только предпросмотр механики с декоративными бокалами: победителя и реального заказа нет.'];
  titles.forEach((s,i)=>{const op=document.createElement('option');op.value=i;op.textContent=s;$('fixture').append(op);});
  const scene=new PandemoniumRouletteScene($('stage'),{obs});
  const playedCues=new Set();
  const sfx=new PandemoniumRouletteSfx({onCue:clip=>{playedCues.add(clip);$("stage").dataset.soundCues=[...playedCues].join(",");}}), sound=$('sfx');
  if(!sfx?.Audio){sound.checked=false;sound.disabled=true;}
  let event,slots,index=0,position=0,playing=false,anchor=Date.now(),anchorPosition=0,speed=1,raf=0;
  const labels={opening:'Открытие',loading:'Загрузка',closing:'Закрытие',spinning:'Вращение',firing:'Вспышка',revealing:'Раскрытие',holding:'Результат',finished:'Завершено',scheduled:'Ожидание'};
  function choose(i){playedCues.clear();delete $("stage").dataset.soundCues;index=i;$('fixture').value=i;event=M.demoEvent(data.events[Math.min(i,4)],0,true);event.id+='-preview-'+i;if(i===5){event.displaySlots=Array(6).fill(null);event.candidates=[];}slots=M.demoSlots(event,data.menu);position=0;anchorPosition=0;anchor=Date.now();scene.setEvent(null);scene.setEvent(event,slots);sfx?.setEvent(event,scene.slots);scene.replay();$('timeline').max=M.duration(event);$('scenario-note').textContent=notes[i];draw();}
  function draw(){const state=scene.render(position);if(index===5){scene.result.hidden=true;scene.dismiss.hidden=true;if(['holding','revealing'].includes(state.phase))scene.status.textContent='Нет доступных напитков — розыгрыш не создан';}$('timeline').value=position;$('time').textContent=(position/1000).toFixed(2)+' / '+(M.duration(event)/1000).toFixed(2);$('phase').textContent=labels[state.phase];$('pause').textContent=playing?'Пауза':'Продолжить';return state;}
  function seek(t){if(!Number.isFinite(t))return;position=M.clamp(t,0,M.duration(event));anchorPosition=position;anchor=Date.now();sfx?.begin(position);draw();}
  let playRequest=0;
  async function play(fromGesture=false){const request=++playRequest;if(fromGesture&&sound.checked&&sfx.Audio){const unlocked=await sfx.unlock();if(request!==playRequest)return;if(!unlocked)sound.checked=false;}if(position>=M.duration(event))seek(0);scene.replay();anchorPosition=position;anchor=Date.now();playing=true;sfx?.begin(position);draw();}
  function pause(){playRequest++;if(playing)position=Math.min(M.duration(event),anchorPosition+(Date.now()-anchor)*speed);playing=false;sfx?.stop();draw();}
  function tick(){const now=Date.now();if(playing){position=Math.min(M.duration(event),anchorPosition+(now-anchor)*speed);draw();if(sound.checked)sfx?.step(position,speed);if(position>=M.duration(event)){if($('sequence').checked){choose((index+1)%6);play();}else playing=false;}}raf=requestAnimationFrame(tick);}
  $('fixture').addEventListener('change',()=>{pause();choose(Number($('fixture').value));});$('play').onclick=()=>play(true);$('pause').onclick=()=>playing?pause():play(true);$('replay').onclick=()=>{seek(0);scene.replay();play(true);};$('result').onclick=()=>{pause();seek(event.revealAt+event.timings.revealMs);};$('reduced').onchange=()=>scene.setOptions({reduced:$('reduced').checked});$('speed').onchange=()=>{const running=playing;pause();speed=Number($('speed').value);if(running)play();};$('background').onchange=()=>{document.body.className=$('background').value;};
  sound.onchange=()=>{if(sound.checked){sfx?.begin(position);sfx?.unlock();}else sfx?.stop();};
  const timeInput=$('exact-time'),hint=$('seek-hint'),hintDefault=hint.textContent;
  function parseTime(value){
    const text=value.trim().replace(',','.'), match=/^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(text);
    if(!match||match[1]&&Number(match[2])>=60)return NaN;
    const ms=(Number(match[1]||0)*60+Number(match[2]))*1000;
    return Number.isFinite(ms)?Math.round(ms):NaN;
  }
  function stepTo(ms){
    pause();seek(ms);timeInput.value=(position/1000).toFixed(2);
    timeInput.removeAttribute('aria-invalid');hint.textContent=hintDefault;
  }
  $('seek-form').addEventListener('submit',e=>{
    e.preventDefault();
    const ms=parseTime(timeInput.value);
    if(!Number.isFinite(ms)){
      timeInput.setAttribute('aria-invalid','true');hint.textContent='Введи секунды (7,25) или мин:сек (0:07.25).';timeInput.focus();return;
    }
    stepTo(ms);
  });
  timeInput.addEventListener('input',()=>{timeInput.removeAttribute('aria-invalid');hint.textContent=hintDefault;});
  $('seek-back').onclick=()=>stepTo(position-1000);
  $('seek-forward').onclick=()=>stepTo(position+1000);
  const timeline=$('timeline');
  timeline.addEventListener('input',()=>stepTo(timeline.valueAsNumber));
  // Clock is absolute within the demo: background tabs catch up instead of replaying.
  const catchUp=()=>{if(playing){position=Math.min(M.duration(event),anchorPosition+(Date.now()-anchor)*speed);sfx?.begin(position);draw();}};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sfx?.stop();else catchUp();});document.addEventListener('resume',catchUp);window.addEventListener('pageshow',catchUp);
  if(obs){
    const listen=document.createElement('button');listen.type='button';listen.className='obs-demo-listen';listen.textContent='▶ OBS · со звуком';
    listen.onclick=()=>{seek(0);sound.checked=true;play(true);};
    document.body.append(listen);
  }
  choose(M.clamp(Number(params.get('fixture')||0),0,5));if(params.has('at'))seek(Number(params.get('at')));if(params.get('autoplay')==='1'||obs)play();tick(Date.now());
  // Deliberate local test API: no production mutations or network methods.
  window.rouletteDemo={scene,choose,seek,play,pause,get position(){return position;},get event(){return structuredClone(event);},get slots(){return structuredClone(scene.slots);},get playing(){return playing;},destroy(){cancelAnimationFrame(raf);sfx?.destroy();scene.destroy();}};
})();
