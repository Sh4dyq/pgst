/* Decorative 2D roulette. It only renders the existing event and never draws a winner. */
(() => {
  const {clamp,ease,spinAngle}=PandemoniumSceneMath, tau=Math.PI*2;
  const hub=[.497,.501];
  const wells=[[.4984,.2204],[.7517,.3635],[.7495,.6486],[.4977,.7767],[.2469,.6480],[.2440,.3634]].map(([x,y])=>[x-hub[0],y-hub[1]]);
  const stopFor=index=>index<0?0:((-Math.PI/2-Math.atan2(wells[index][1],wells[index][0]))%tau+tau)%tau;
  const mix=(a,b,t)=>a+(b-a)*t;
  const cubic=(a,b,c,d,t)=>{const m=1-t;return m*m*m*a+3*m*m*t*b+3*m*t*t*c+t*t*t*d;};
  const mod=angle=>((angle%tau)+tau)%tau;
  // Align each pocket of the decorative carousel with the same screen-side entry.
  const loadStops=wells.map(([x,y],i)=>{
    const angle=Math.PI-Math.atan2(y,x);
    return i===0?mod(angle)-tau:angle-tau;
  });
  for(let i=1;i<loadStops.length;i++)while(loadStops[i]>=loadStops[i-1])loadStops[i]-=tau;
  const sparkKeys=Array.from({length:6},(_,i)=>'ember-'+(i+1));
  const sparkStep=42,sparkLife=252,sparksPerStep=4;
  function hash(value){
    value=Math.imul(value^(value>>>16),0x7feb352d);
    value=Math.imul(value^(value>>>15),0x846ca68b);
    return ((value^(value>>>16))>>>0)/4294967296;
  }
  const base=document.currentScript.src,art={},colors=new Map(),types=['shot','low','highball','goblet'];
  const glass={},defaultColor='#b983a2';
  const typeFor=type=>types.includes(type)?type:'shot';
  const colorFor=color=>/^#[0-9a-f]{6}$/i.test(color||'')?color:defaultColor;
  const slotType=slot=>typeFor(slot.serving||slot.key?.split('@')[1]);
  const loadArt=path=>{const img=new Image();img.src=new URL(path,base).href;return img;};
  for(const type of types){
    const path='../tavern/catalog-glass/'+type;
    glass[type]={face:loadArt(path+'-art.webp'),fill:loadArt(path+'-fill.webp'),bottom:loadArt('sprites/base-'+type+'.png')};
  }
  for(const k of ['drum','shelf','wood',...sparkKeys,'impact-painted','impact-crescent','impact-dust','slot-halo']){
    const img=art[k]=new Image();
    img.src=new URL(k==='drum'?'drum-scalloped.webp':'sprites/'+k+'.webp',base).href;
  }
  function artFilter(hex){
    if(!/^#[0-9a-f]{6}$/i.test(hex||''))return 'none';
    const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),top=Math.max(r,g,b),dif=top-Math.min(r,g,b);
    const h=!dif?335:60*(top===r?(g-b)/dif:top===g?2+(b-r)/dif:4+(r-g)/dif);
    return 'hue-rotate('+Math.round(h-335)+'deg) saturate('+(dif<.08?.15:.85)+')';
  }
  function tinted(img,hex){
    if(!img.complete||!img.naturalWidth||!/^#[0-9a-f]{6}$/i.test(hex||''))return img;
    const key=img.src+':'+hex;
    if(colors.has(key))return colors.get(key);
    const tile=document.createElement('canvas');tile.width=img.naturalWidth;tile.height=img.naturalHeight;
    const c=tile.getContext('2d');c.filter=artFilter(hex);
    c.drawImage(img,0,0);
    if(colors.size>=96)colors.delete(colors.keys().next().value);
    colors.set(key,tile);return tile;
  }
  function spinPath(winner,random){
    const from=loadStops.at(-1),to=winner<0?from:from-mod(from-stopFor(winner));
    const correction=from-to,travel=spinAngle(1)+correction;
    // Apply slot alignment during braking, not during the accent-driven launch.
    return {from,to,travel,angleAt:p=>from-spinAngle(p)-correction*ease(clamp((p-.6)/.4))};
  }
  class DrumRenderer {
    static spinPath(winner,random){return spinPath(winner,random);}

    constructor(canvas) { this.canvas=canvas;this.ctx=canvas.getContext('2d'); }
    resize(width,height){
      const dpr=Math.min(window.devicePixelRatio||1,2);
      this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);
      this.width=width;this.height=height;
    }
    clear(){
      const c=this.ctx;
      c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.canvas.width,this.canvas.height);
      c.setTransform(this.canvas.width/this.width,0,0,this.canvas.height/this.height,0,0);
    }
    static drinkLayers(serving,color){
      const type=typeFor(serving),{face,fill,bottom}=glass[type];
      return {type,face:face.src,fill:fill.src,bottom:bottom.src,color:colorFor(color)};
    }
    static drinkImage(serving,color){
      const type=typeFor(serving),{face,fill}=glass[type],ink=colorFor(color);
      if(!face.naturalWidth||!fill.naturalWidth)return face;
      const key='cel:'+type+':'+ink;
      if(colors.has(key))return colors.get(key);
      const tile=document.createElement('canvas');tile.width=face.naturalWidth;tile.height=face.naturalHeight;
      const ctx=tile.getContext('2d');
      ctx.fillStyle=ink;ctx.fillRect(0,0,tile.width,tile.height);
      ctx.globalCompositeOperation='destination-in';ctx.drawImage(fill,0,0,tile.width,tile.height);
      ctx.globalCompositeOperation='source-over';ctx.drawImage(face,0,0);
      if(colors.size>=96)colors.delete(colors.keys().next().value);
      colors.set(key,tile);return tile;
    }
    cup(x,y,r,slot){
      this.blit(tinted(glass[slotType(slot)].bottom,colorFor(slot.color)),x-r,y-r,r*2,r*2);
    }
    uprightCup(x,y,r,color,tilt,serving){
      const c=this.ctx,type=typeFor(serving),img=DrumRenderer.drinkImage(type,color);
      const height=r*2.7;
      const width=height*(252/288)*(type==='goblet'?.77:1);
      const h=height*(1-tilt*.53);
      c.save();c.translate(x,y);c.rotate(-tilt*.24);
      this.blit(img,-width/2,r*.99-h,width,h);
      c.restore();
    }
    blit(img,x,y,w,h){
      if(img?.width>0&&img?.height>0&&(!('complete' in img)||img.complete&&img.naturalWidth))this.ctx.drawImage(img,x,y,w,h);
    }
    counter(width,y,spacing,reveal,x){
      const c=this.ctx;c.save();c.globalAlpha=reveal;
      this.blit(art.shelf,x-width/2,y-spacing*.088,width,width*.177);
      c.restore();
    }
    label(name,x,y,width,fontSize,random=false){
      const c=this.ctx,words=name.trim().split(/\s+/),lines=[words.shift()||''];
      c.font='600 '+fontSize+'px system-ui, sans-serif';
      for(const word of words){
        const i=lines.length-1,joined=lines[i]+' '+word;
        if(c.measureText(joined).width<=width)lines[i]=joined;
        else if(lines.length===1)lines.push(word);
        else {lines[1]+='…';break;}
      }
      c.fillStyle=random?'#f5c783':'#fce4dd';c.textAlign='center';c.textBaseline='top';
      c.shadowColor='#201321';c.shadowBlur=2;
      lines.forEach((line,i)=>c.fillText(line,x,y+i*fontSize*1.12,width));
      c.shadowBlur=0;
    }
    spriteFace(d){
      this.blit(art.drum,-d*hub[0],-d*hub[1],d,d);
    }
    inkPop(x,y,d,beat){
      const c=this.ctx;
      const layer=(key,cy,scale,alpha,fitHeight=false)=>{
        if(alpha<=0)return;
        const img=art[key],aspect=img.naturalHeight/img.naturalWidth||1;
        const limit=fitHeight?2*(Math.min(cy,this.height-cy)-3)/aspect:d*scale;
        const w=Math.min(d*scale,Math.max(1,limit)),h=w*aspect;
        c.save();c.globalAlpha=alpha;this.blit(img,x-w*.5,cy-h*.5,w,h);c.restore();
      };
      if(beat<0)return;
      const toCrescent=ease((beat-42)/77);
      if(beat<119)layer('impact-painted',y,mix(1.18,1.31,ease(beat/85)),1-toCrescent,true);
      if(beat>=42&&beat<284){
        const spread=ease((beat-52)/180),fade=1-ease((beat-118)/166);
        layer('impact-crescent',y,mix(1.02,1.48,spread),toCrescent*fade);
      }
      if(beat>=108&&beat<380){
        const spread=ease((beat-108)/272);
        layer('impact-dust',y,mix(1.08,1.62,spread),ease((beat-108)/45)*.78*(1-spread)**1.2);
      }
    }
    spotlight(x,y,d,amount){
      const c=this.ctx,r=d*.142;c.save();c.globalAlpha*=amount;
      this.blit(art['slot-halo'],x-r,y-r,2*r,2*r);c.restore();
    }
    skidSparks(x,y,d,elapsed,speedAt,event){
      const c=this.ctx;
      // Rebuild only the recent buckets so a seek lands on the same particles as playback.
      if(this.sparkEvent!==event){
        this.sparkEvent=event;
        this.sparkSeed=Array.from(String(event.id??'')+':'+String(event.startAt??0))
          .reduce((acc,ch)=>Math.imul(acc,31)+ch.charCodeAt(0)|0,19);
      }
      const first=Math.max(0,Math.floor((elapsed-sparkLife)/sparkStep));
      const last=Math.floor(elapsed/sparkStep);
      for(let bucket=first;bucket<=last;bucket++){
        const speed=speedAt(bucket*sparkStep+sparkStep*.5);
        const density=ease((speed-.07)/.93);
        if(!density)continue;
        for(let i=0;i<sparksPerStep;i++){
          const key=this.sparkSeed^Math.imul(bucket*sparksPerStep+i+1,0x9e3779b9);
          if(hash(key)>=density)continue;
          const jitter=hash(key+1),age=elapsed-(bucket+jitter)*sparkStep;
          const life=mix(.54,1,hash(key+2))*sparkLife;
          if(age<0||age>=life)continue;
          const t=age/life,angle=hash(key+3)*tau;
          const radius=d*mix(.39,.50,hash(key+4)),drift=d*mix(.033,.11,hash(key+5))*ease(t);
          const tangent=d*mix(.035,.15,hash(key+6))*t*(.45+.55*speed);
          const size=d*mix(.012,.051,hash(key+7)**1.55)*(1-.43*ease(t));
          const img=art[sparkKeys[Math.floor(hash(key+8)*sparkKeys.length)]];
          const h=size*(img.naturalHeight/img.naturalWidth||.7);
          const sin=Math.sin(angle),cos=Math.cos(angle);
          c.save();
          c.translate(x+cos*(radius+drift)+sin*tangent,y+sin*(radius+drift)-cos*tangent);
          c.rotate(angle-Math.PI/2+(hash(key+9)-.5)*2.3+t*.64);
          c.globalAlpha=mix(.66,1,hash(key+10))*ease(t/.12)*(1-ease((t-.41)/.59));
          this.blit(img,-size/2,-h/2,size,h);
          c.restore();
        }
      }
    }
    spinTextures(slots,d){
      const ready=art.drum.naturalWidth&&slots.every(v=>!v||glass[slotType(v)].bottom.naturalWidth);
      const size=Math.min(640,Math.max(128,Math.round(d*this.canvas.width/this.width)));
      const key=size+':'+slots.map(v=>v?slotType(v)+':'+colorFor(v.color):'-').join(',');
      if(!ready)return null;
      if(this.spinCache?.key===key)return this.spinCache;
      // Flatten the drum and six inserts once, then pre-bake the angular exposure once.
      const sharp=document.createElement('canvas');sharp.width=sharp.height=size;
      const sharpCtx=sharp.getContext('2d'),old=this.ctx;
      this.ctx=sharpCtx;
      sharpCtx.save();sharpCtx.translate(size/2,size/2);
      this.spriteFace(size*.97);
      slots.forEach((v,i)=>{if(v){const [a,b]=wells[i];this.cup(a*size*.97,b*size*.97,size*.97*.094,v);}});
      sharpCtx.restore();this.ctx=old;
      const blur=document.createElement('canvas');blur.width=blur.height=size;
      const g=blur.getContext('2d');g.globalCompositeOperation='lighter';g.globalAlpha=1/25;
      for(let i=0;i<25;i++){
        g.save();g.translate(size/2,size/2);g.rotate(i/24*.96);
        g.drawImage(sharp,-size/2,-size/2);g.restore();
      }
      return this.spinCache={key,sharp,blur};
    }
    paintSpin(textures,x,y,d,angle,speed){
      const c=this.ctx,a=speed*.38,w=d/.97;
      c.save();c.translate(x,y);c.rotate(angle);
      // Preserve the full opaque face; the blur is only an overlay.
      this.blit(textures.sharp,-w/2,-w/2,w,w);
      if(a>.005){c.globalAlpha=a;this.blit(textures.blur,-w/2,-w/2,w,w);}
      c.restore();
    }
    render(event,state,slots=[],opts={}){
      this.clear();
      const {phase,progress:q}=state;
      if(opts.dismissed||['scheduled','finished','holding'].includes(phase)||opts.reduced)return;
      const c=this.ctx,W=this.width,H=this.height;
      const loading=phase==='opening'||phase==='loading';
      const barFade=loading?1:phase==='closing'?1-ease(q):0;
      const d=Math.min(W*.565,H*.85),x=W*(.50+.205*barFade),y=H*.48;
      const winning=PandemoniumSceneMath.visibleWinner(event,slots);
      const random=event.winner.origin==='random';
      const {from:lastAngle,to:goal,angleAt}=spinPath(winning,random);
      const loadTime=phase==='opening'?0:phase==='loading'?q*6:6;
      const current=Math.min(5,Math.floor(loadTime));
      const step=loadTime-current;
      const rotate=ease(clamp(step/.36));
      const indexAngle=mix(loadStops[Math.max(0,current-1)],loadStops[current],rotate);
      const motionMs=PandemoniumSceneMath.spinMotionMs(event.timings);
      const spinQ=PandemoniumSceneMath.spinProgress(q,event.timings);
      const angle=loading?indexAngle:phase==='closing'?lastAngle:phase==='spinning'?angleAt(spinQ):goal;
      const opacity=phase==='opening'?.86+.14*ease(q):phase==='revealing'?1-ease(q*1.55):1;
      const hitAt=PandemoniumSceneMath.flashProgress,shotCels=450;
      const beat=phase==='firing'?(q-hitAt)*shotCels:phase==='revealing'?(1-hitAt)*shotCels+q*320:-shotCels;
      const hasWinner=winning>=0;
      // At peak the painted cel takes over, never exposing the drum in the follow-through.
      const drumVisible=!hasWinner||beat<0;
      const picked=hasWinner&&drumVisible&&phase==='firing'?ease(q/.28):0;
      const anticipation=phase==='firing'&&beat<0?ease((q-.19)/.24):0;
      const squeeze=1-anticipation*.019;
      const axisY=y-d*.006*anticipation,axisX=x;
      const spacing=Math.min(W*.128,H*.24),barX=W*.205,baseY=H*.44;
      const voted=new Set((event.mode==='vote'?event.candidates||[]:[]).filter(v=>v.votes>0).map(v=>v.key));
      if(barFade&&slots.some(Boolean)){
        const counterWidth=spacing*3.05,lowerY=baseY+H*.36;
        c.save();c.globalAlpha=barFade*opacity;
        this.blit(art.wood,barX-counterWidth*.46,baseY,spacing*.20,lowerY-baseY);
        this.blit(art.wood,barX+counterWidth*.46-spacing*.20,baseY,spacing*.20,lowerY-baseY);
        c.restore();
        this.counter(counterWidth,baseY,spacing,barFade*opacity,barX);
        this.counter(counterWidth,lowerY,spacing,barFade*opacity,barX);
      }
      const paint=(rotation,alpha)=>{
        c.save();c.globalAlpha=alpha;c.translate(axisX,axisY);c.scale(2-squeeze,squeeze);c.rotate(rotation);
        c.globalAlpha=alpha;
        this.spriteFace(d);
        slots.forEach((v,i)=>{
          if(!v||(loading&&i>=current))return;
          c.globalAlpha=alpha*(i===winning?1:1-picked*.43);
          const [sx,sy]=wells[i];this.cup(sx*d,sy*d,d*.094,v);
        });
        c.restore();
      };
      let speed=0;
      const textures=phase==='spinning'||phase==='closing'?this.spinTextures(slots,d):null;
      if(drumVisible&&phase==='spinning'&&textures){
        const lookback=42/motionMs,trail=angleAt(Math.max(0,spinQ-lookback))-angle;
        speed=clamp(trail/1.18);
        if(picked>0)paint(angle,opacity);
        else this.paintSpin(textures,x,axisY,d,angle,speed);
      }else if(drumVisible)paint(angle,opacity);
      if(loading){
        const labelSize=Math.max(8,Math.min(13,spacing*.148));
        slots.forEach((v,i)=>{
          if(!v||i<current)return;
          const progress=i===current?clamp((step-.23)/.77):0;
          const flight=ease(progress),turn=ease(clamp((progress-.25)/.46)),r=spacing*.235;
          const row=i<3?0:1,barY=baseY+row*H*.36;
          const fromX=barX+(i%3-1)*spacing,fromY=barY-spacing*.088-r*.99;
          const [sx,sy]=wells[i],seatX=x-Math.hypot(sx,sy)*d;
          const rimX=x-d*.445;
          // A single curve has no second ease-in or stop at the rim. Its arrival is horizontal.
          const cupX=cubic(fromX,mix(fromX,rimX,.39),rimX-d*.06,seatX,flight),
                cupY=cubic(fromY,fromY-d*.135,y,y,flight);
          const radius=mix(r,d*.094,flight);
          c.save();c.globalAlpha=opacity;
          if(turn<1){
            c.save();c.globalAlpha*=1-turn;
            this.uprightCup(cupX,cupY,radius,v.color,turn,v.serving||v.key?.split('@')[1]);
            c.restore();
          }
          if(turn>0){
            c.save();c.globalAlpha*=turn;c.translate(cupX,cupY);c.scale(1,.52+turn*.48);
            this.cup(0,0,radius,v);c.restore();
          }
          const randomSlot=v.role==='random';
          const name=randomSlot?'Random':v.role==='popular'&&voted.has(v.key)?v.name:'';
          if(name&&progress<.35){
            c.globalAlpha*=1-progress/.35;
            this.label(name,fromX,barY+spacing*.19,spacing*.97,labelSize,randomSlot);
          }
          c.restore();
        });
      }
      if(phase==='spinning'){
        const spinMs=motionMs,look=18;
        // Radians per millisecond, normalized to a fixed speed across both event types.
        const speedAt=ms=>{
          const start=clamp(ms-look,0,spinMs),end=clamp(ms+look,0,spinMs);
          return clamp((angleAt(start/spinMs)-angleAt(end/spinMs))/Math.max(1,end-start)/.029);
        };
        this.skidSparks(x,y,d,q*event.timings.spinMs,speedAt,event);
      }
      if(picked>0){
        const [sx,sy]=wells[winning],cos=Math.cos(angle),sin=Math.sin(angle);
        const targetX=axisX+(sx*cos-sy*sin)*d*(2-squeeze);
        const targetY=axisY+(sx*sin+sy*cos)*d*squeeze;
        this.spotlight(targetX,targetY,d,picked);
        if(slots[winning]?.role==='random'){
          c.save();c.globalAlpha=picked;this.label('Random',axisX,Math.min(H-15,axisY+d*.50),d*.55,Math.max(9,Math.min(16,d*.066)),true);c.restore();
        }
      }
      if(hasWinner&&beat>=0)this.inkPop(axisX,axisY,d,beat);
    }
  }
  globalThis.PandemoniumDrumRenderer=DrumRenderer;
})();
