(() => {
  const { phaseAt,ease } = PandemoniumSceneMath;
  const servingNames={shot:'Шот',low:'Рокс',highball:'Хайбол',goblet:'Бокал'};
  const voteNames=list=>Array.isArray(list)?list.filter(n=>typeof n==='string'&&n.trim()).map(n=>n.trim()):[];
  const percent=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:n>0&&n<.001?3:2}).format(n*100)+'%';
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  class RouletteScene {
    constructor(root,options={}) {
      this.root=root;this.options={hand:true,reduced:false,obs:false,...options};this.dismissed=new Set();this.event=null;
      root.classList.add('roulette-stage');this.canvas=el('canvas','weapon-canvas');this.canvas.setAttribute('aria-hidden','true');root.append(this.canvas);
      this.renderer=new PandemoniumDrumRenderer(this.canvas);
      this.result=el('section','roulette-result');this.result.hidden=true;this.result.setAttribute('aria-label','Результат розыгрыша');root.append(this.result);
      this.status=el('div','scene-status');this.status.setAttribute('role','status');root.append(this.status);
      this.dismiss=el('button','dismiss-result','Закрыть ×');this.dismiss.type='button';this.dismiss.hidden=true;this.dismiss.setAttribute('aria-label','Закрыть результат только у себя');root.append(this.dismiss);
      this.dismiss.addEventListener('click',()=>this.close());
      this.onKey=e=>{if(e.key==='Escape'&&!this.result.hidden)this.close();};document.addEventListener('keydown',this.onKey);
      this.onClick=e=>{if(!this.options.obs&&!this.result.hidden&&!e.target.closest('button,details,a'))this.close();};this.result.addEventListener('click',this.onClick);
      this.ro=new ResizeObserver(()=>this.resize());this.ro.observe(root);this.resize();
      this.media=matchMedia('(prefers-reduced-motion: reduce)');
      this.clock=null;this.raf=0;this.unsubscribe=null;
    }
    resize(){const r=this.root.getBoundingClientRect();this.renderer.resize(Math.max(1,r.width),Math.max(1,r.height));if(this.lastTime!==undefined)this.render(this.lastTime);}
    setOptions(options){const oldObs=this.options.obs,oldStrength=this.options.strengthDisplay;Object.assign(this.options,options);if((oldObs!==this.options.obs||oldStrength!==this.options.strengthDisplay)&&this.event)this.buildResult();if(this.lastTime!==undefined)this.render(this.lastTime);}
    setEvent(event,slots=event?.displaySlots){if(this.event?.id===event?.id)return;this.event=event;this.slots=event?PandemoniumSceneMath.visualSlots(event,slots):null;this.renderedPhase='';if(event)this.buildResult();else {this.result.hidden=true;this.dismiss.hidden=true;this.status.textContent='';this.renderer.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);}}
    buildResult(){
      const e=this.event,w=e.winner,d=w.recipe,type=w.key.split('@')[1];this.result.replaceChildren();
      const hero=el('div','result-hero'),glass=el('div','result-glass');
      const layers=PandemoniumDrumRenderer.drinkLayers(type,d.color);
      const body=el('span','result-glass-body'),face=el('img');
      face.alt='';face.src=layers.face;body.dataset.serving=layers.type;
      body.style.setProperty('--result-ink',layers.color);
      body.style.setProperty('--result-mask','url("'+layers.fill+'")');
      body.append(face);glass.append(body);hero.append(glass);
      hero.append(el('div','result-kind',e.mode==='donation'?'ОПЛАЧЕННЫЙ ПРОКРУТ':w.origin==='random'?'Random':'ВЫБОР ГОЛОСОВАНИЯ'));
      hero.append(el('h2','result-name',d.name));hero.append(el('p','result-profile',d.profile||''));
      const info=el('aside','result-info');
      if(e.mode==='donation'){info.append(el('span','info-label','Прокрут подарил'),el('strong','result-donor',e.donor||'Аноним'),el('div','result-amount',new Intl.NumberFormat('ru-RU').format(e.amount||0)+' ₽'));}
      const row=(label,value)=>{const r=el('div','result-row');r.append(el('span','info-label',label),el('strong','',value));info.append(r);};
      row('Подача',servingNames[type]||type);row('Крепость',this.options.strengthDisplay?this.options.strengthDisplay(w.strength):w.strength===null?'Не определена':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(w.strength)+'%');row('Ходы',String(w.turns));row('Шанс напитка',percent(w.probability));
      if(!this.options.obs){const det=el('details','odds-details');det.append(el('summary','','Подробнее о шансе'),el('p','',`Прямой путь: ${percent(w.directProbability)} · Через случай: ${percent(w.randomProbability)}`));info.append(det);}
      if(e.mode==='vote'){
        const names=(label,list,winner=false)=>{const box=el('div','voter-group'+(winner?' result-winner-voters':''));box.append(el('span','info-label',label));
          if(!list.length)box.append(el('p','','Прямых голосов не было'));
          else if(this.options.obs)box.append(el('p','',list.slice(0,3).join(', ')+(list.length>3?` +${list.length-3}`:'')));
          else box.append(el('p','',list.join(', ')));
          (winner?hero:info).append(box);};
        names('Голосовали за напиток',voteNames(w.voters),true);
        const randomVoters=voteNames(e.randomVoters);
        if(randomVoters.length)names('За случай',randomVoters);
      }
      this.result.append(hero,info);
      this.resultParts={glass,copy:Array.from(hero.children).slice(1),info};
    }
    close(){if(!this.event)return;this.dismissed.add(this.event.id);this.render(this.lastTime);}
    replay(){if(this.event)this.dismissed.delete(this.event.id);}
    render(now){
      this.lastTime=now;const e=this.event;if(!e)return;const state=phaseAt(e,now),hidden=this.dismissed.has(e.id),reduced=this.options.reduced||this.media?.matches;
      this.renderer.render(e,state,this.slots,{...this.options,reduced,dismissed:hidden});
      const resultVisible=!hidden&&['revealing','holding'].includes(state.phase);
      const q=state.phase==='revealing'&&!reduced?state.progress:1;
      this.result.hidden=!resultVisible;
      this.result.inert=resultVisible&&q<.35;
      this.dismiss.hidden=!resultVisible||this.options.obs||q<.9;
      if(resultVisible){
        const {glass,copy,info}=this.resultParts;
        const settle=(node,start,end,rise)=>{
          const v=ease((q-start)/(end-start));
          node.style.opacity=String(v);
          node.style.transform=v===1?'':`translateY(${(1-v)*rise}px)`;
        };
        settle(glass,0,.42,8);
        copy.forEach((node,i)=>settle(node,.10+i*.06,.54+i*.06,6));
        settle(info,.70,.99,6);
      }
      this.status.textContent=reduced&&!hidden&&['opening','loading','closing','spinning'].includes(state.phase)?'Розыгрыш идёт…':'';
      this.root.dataset.phase=state.phase;this.root.dataset.event=e.id;this.root.dataset.dismissed=String(hidden);
      this.phase=state;return state;
    }
    // Future live integration: render the supplied schedule exactly. No demo timing overrides here.
    connect(adapter,{delayMs=0}={}){
      this.disconnect();this.liveEvents=[];this.clock=()=>adapter.getServerTime()-delayMs;
      this.unsubscribe=adapter.subscribe(events=>{this.liveEvents=events;});
      const tick=()=>{const now=this.clock(),event=this.liveEvents.find(e=>now>=e.startAt&&now<e.endAt);this.setEvent(event||null);if(event)this.render(now);this.raf=requestAnimationFrame(tick);};tick();
    }
    disconnect(){cancelAnimationFrame(this.raf);this.unsubscribe?.();this.unsubscribe=null;this.clock=null;}
    destroy(){this.disconnect();this.ro.disconnect();document.removeEventListener('keydown',this.onKey);this.root.replaceChildren();}
  }
  globalThis.PandemoniumRouletteScene=RouletteScene;
})();
