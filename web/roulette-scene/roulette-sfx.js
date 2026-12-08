/* Original PGST samples, synchronized with the current animation. */
(() => {
  const M=PandemoniumSceneMath;
  function timeline(event,slots){
    if(!event||M.visibleWinner(event,slots)<0)return {sheet:[],spin:null};
    const t=event.timings,reveal=M.revealOffset(event),stop=reveal-t.shotMs;
    const start=t.openMs+6*t.loadEachMs+t.closeMs;
    const spin={start,length:M.spinMotionMs(t)};
    const sheet=[];
    const cue=(at,clip,gain,tone=1,pan=0)=>sheet.push({at,clip,gain,tone,pan});
    slots.forEach((v,i)=>{
      const step=t.openMs+i*t.loadEachMs;
      if(i)cue(step+Math.max(0,t.loadEachMs*.22-100),'index'+(1+(i-1)%3),.55);
      if(v)cue(step+t.loadEachMs-Math.min(180,t.loadEachMs*.44),'contact',.8);
    });
    cue(start-Math.min(95,t.closeMs*.15),'latch',.35,.93);
    const flash=stop+t.shotMs*M.flashProgress;
    cue(stop,'fixation',.55);
    cue(flash,'flash',.34);
    cue(flash,'ring',.25,.95);cue(reveal+t.revealMs*.08,'ring',.24,1.06);
    cue(reveal+t.revealMs*.235,'ring',.15,1.25);
    sheet.sort((a,b)=>a.at-b.at);return {sheet,spin};
  }
  class RouletteSfx {
    constructor({background=false,onCue=null}={}){
      this.Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
      this.background=background;this.onCue=onCue;this.voices=new Set();this.sheet=[];this.next=0;
    }
    setEvent(event,slots=[]){this.stop();({sheet:this.sheet,spin:this.spin}=timeline(event,slots));this.next=0;}
    async unlock(){
      if(!this.Audio)return false;
      try{
        if(!this.ctx){
          this.ctx=new this.Audio();
          this.master=this.ctx.createGain();this.master.gain.value=.48;this.master.connect(this.ctx.destination);
        }
        // Request resume synchronously inside the user's gesture, before decoding.
        const resumed=this.ctx.resume();
        if(!this.loading){
          this.loading=Promise.all(Object.entries(PANDEMONIUM_DEMO_SFX_DATA).map(async ([name,data])=>{
            const bytes=Uint8Array.from(atob(data),b=>b.charCodeAt(0));
            return [name,await this.ctx.decodeAudioData(bytes.buffer)];
          })).then(entries=>this.buffers=Object.fromEntries(entries));
          this.loading.catch(()=>{this.loading=null;});
        }
        await Promise.all([resumed,this.loading]);
        return this.ctx.state==='running';
      }catch(_){return false;}
    }
    stop(){
      for(const voice of this.voices){try{voice.stop();}catch(_){}}
      this.voices.clear();this.spinStarted=false;
    }
    begin(position){
      this.stop();const i=this.sheet.findIndex(c=>c.at>=position-24);this.next=i<0?this.sheet.length:i;
    }
    follow(event,slots,now){
      const key=event?event.id+':'+event.startAt:'';
      if(this.key!==key){
        this.key=key;this.setEvent(event,event?(slots??M.visualSlots(event)):[]);if(event)this.begin(now-event.startAt);
      }
      if(event)this.step(now-event.startAt,1);
    }
    spinBed(position,rate,now){
      const spin=this.spin;
      if(!spin||this.spinStarted||position>=spin.start+spin.length||
         position+52*rate<spin.start)return;
      const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
      source.buffer=this.buffers.continuous;
      const length=source.buffer.duration;
      source.playbackRate.value=length/(spin.length/1000)*rate;
      gain.gain.value=.78;
      source.connect(gain);gain.connect(this.master);
      this.voices.add(source);
      source.onended=()=>{this.voices.delete(source);source.disconnect();gain.disconnect();};
      const offset=Math.max(0,position-spin.start)/spin.length*length;
      source.start(now+Math.max(0,spin.start-position)/rate/1000,offset);
      this.spinStarted=true;
      this.onCue?.('continuous');
    }
    step(position,rate=1){
      if(!this.buffers||this.ctx.state!=='running'||(!this.background&&document.hidden))return;
      const limit=position+52*rate,now=this.ctx.currentTime;this.spinBed(position,rate,now);
      while(this.next<this.sheet.length&&this.sheet[this.next].at<=limit){
        const c=this.sheet[this.next++];
        if(position-c.at>72*rate)continue;
        const node=this.ctx.createBufferSource(),gain=this.ctx.createGain();
        node.buffer=this.buffers[c.clip];node.playbackRate.value=c.tone*M.clamp(Math.sqrt(rate),.67,1.28);
        gain.gain.value=c.gain;node.connect(gain);
        const stereo=this.ctx.createStereoPanner?.();
        if(stereo){stereo.pan.value=c.pan;gain.connect(stereo);stereo.connect(this.master);}else gain.connect(this.master);
        this.voices.add(node);node.onended=()=>{this.voices.delete(node);node.disconnect();gain.disconnect();stereo?.disconnect();};
        node.start(now+Math.max(0,c.at-position)/rate/1000);this.onCue?.(c.clip);
      }
    }
    destroy(){this.stop();this.ctx?.close().catch(()=>{});}
  }
  globalThis.PandemoniumRouletteSfx=RouletteSfx;
  globalThis.PandemoniumRouletteTimeline=timeline;
})();
