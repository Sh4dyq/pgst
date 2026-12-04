/* Preview only: sample playback follows the same event clock as the animation. */
(() => {
  const {clamp,spinAngle,visibleWinner}=PandemoniumSceneMath;
  // Park the prototype foley mix; keep the approved glass reveal cues only.
  const revealOnly=true;
  const tonal=[.96,1.025,.94,1.02,1.05,.985];
  const velocity=(p,random,spinMs)=>
    clamp((spinAngle(p+.003,random)-spinAngle(p-.003,random))/(.006*spinMs*.031));
  function cueSheet(event,slots){
    const {openMs,loadEachMs,closeMs,spinMs,shotMs,revealMs}=event.timings;
    const sheet=[];
    const cue=(at,clip,gain,tone=1,pan=0)=>sheet.push({at,clip,gain,tone,pan});
    slots.forEach((slot,i)=>{
      if(!slot)return;
      const seat=openMs+(i+.985)*loadEachMs;
      cue(seat-61,'seatDrag',.18,tonal[i],-.14);
      cue(seat,'seat'+i%4,.54,tonal[i],-.10);
    });
    const spinStart=openMs+6*loadEachMs+closeMs;
    if(visibleWinner(event,slots)>=0){
      const random=event.winner.origin==='random',full=spinAngle(1,random);
      const tooth=Math.PI*.77;
      for(let tick=1;tick*tooth<full-.2;tick++){
        let lo=0,hi=1;
        for(let i=0;i<17;i++){
          const mid=(lo+hi)/2;
          if(spinAngle(mid,random)<tick*tooth)lo=mid;else hi=mid;
        }
        const p=(lo+hi)/2;
        if(p>.982)break;
        const v=velocity(p,random,spinMs);
        cue(spinStart+p*spinMs,'detent'+(tick%3),(.27-v*.12)*(.83+(tick%4)*.07),
          .78+v*.32+((tick%5)-2)*.016,Math.sin(tick*1.84)*.095);
      }
      const stop=spinStart+spinMs,flash=stop+shotMs*.43,reveal=stop+shotMs;
      cue(stop,'latch',.57);
      cue(flash-45,'sweep',.34);
      cue(flash,'flash',.53);
      cue(flash,'ring',.30,.95);
      cue(reveal+revealMs*.08,'ring',.25,1.06);
      cue(reveal+revealMs*.235,'ring',.16,1.25);
    }
    return sheet;
  }
  class DemoSfx {
    constructor(){
      this.Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
      this.voices=new Set();
      this.sheet=[];
      this.next=0;
    }
    setEvent(event,slots){
      this.stop();
      this.sheet=cueSheet(event,slots).filter(c=>!revealOnly||c.clip==='ring');
      const t=event.timings;
      this.spin=!revealOnly&&visibleWinner(event,slots)>=0?{
        start:t.openMs+6*t.loadEachMs+t.closeMs,length:t.spinMs,random:event.winner.origin==='random',
      }:null;
      this.next=0;
    }
    async unlock(){
      if(!this.Audio)return;
      try{
        if(!this.ctx){
          this.ctx=new this.Audio();
          this.master=this.ctx.createGain();
          this.master.gain.value=.55;
          this.master.connect(this.ctx.destination);
        }
        const resume=this.ctx.resume();
        if(!this.loading){
          this.loading=Promise.all(Object.entries(PANDEMONIUM_DEMO_SFX_DATA).filter(([clip])=>!revealOnly||clip==='ring').map(async ([k,data])=>{
            const bytes=Uint8Array.from(atob(data),b=>b.charCodeAt(0));
            return [k,await this.ctx.decodeAudioData(bytes.buffer)];
          })).then(entries=>{this.buffers=Object.fromEntries(entries);},()=>{this.loading=null;});
        }
        await resume;
      }catch(_){ /* Keep a working silent preview if audio is unavailable. */ }
    }
    stop(){
      for(const source of this.voices){
        try{source.stop();}catch(_){}
      }
      this.voices.clear();
      this.bed=null;
    }
    begin(position){
      this.stop();
      const i=this.sheet.findIndex(cue=>cue.at>=position);
      this.next=i<0?this.sheet.length:i;
    }
    spinBed(position,rate,now){
      const spin=this.spin,p=spin?(position-spin.start)/spin.length:-1;
      if(p<0||p>=.974){
        if(this.bed){
          this.bed.gain.gain.setTargetAtTime(0,now,.028);
          this.bed.source.stop(now+.12);
          this.bed=null;
        }
        return;
      }
      const v=velocity(p,spin.random,spin.length);
      if(!this.bed){
        if(v<.045)return;
        const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
        source.buffer=this.buffers.spinBed;
        source.loop=true;
        gain.gain.value=0;
        source.connect(gain);gain.connect(this.master);
        this.voices.add(source);
        source.onended=()=>{this.voices.delete(source);source.disconnect();gain.disconnect();};
        source.start(now,p*source.buffer.duration);
        this.bed={source,gain};
      }
      this.bed.gain.gain.setTargetAtTime((.32*v**1.4)*Math.min(1,p*60),now,.065);
      this.bed.source.playbackRate.setTargetAtTime((.57+.67*v)*clamp(Math.sqrt(rate),.67,1.28),now,.085);
    }
    step(position,rate){
      if(!this.buffers||this.ctx.state!=='running'||document.hidden)return;
      const limit=position+52*rate;
      const now=this.ctx.currentTime;
      this.spinBed(position,rate,now);
      while(this.next<this.sheet.length&&this.sheet[this.next].at<=limit){
        const c=this.sheet[this.next++];
        if(position-c.at>72*rate)continue;
        const node=this.ctx.createBufferSource(),gain=this.ctx.createGain();
        node.buffer=this.buffers[c.clip];
        node.playbackRate.value=c.tone*clamp(Math.sqrt(rate),.67,1.28);
        gain.gain.value=c.gain;
        const stereo=this.ctx.createStereoPanner?.();
        node.connect(gain);
        if(stereo){
          stereo.pan.value=c.pan;
          gain.connect(stereo);stereo.connect(this.master);
        }else gain.connect(this.master);
        this.voices.add(node);
        node.onended=()=>{this.voices.delete(node);node.disconnect();gain.disconnect();stereo?.disconnect();};
        node.start(now+Math.max(0,c.at-position)/rate/1000);
      }
    }
    destroy(){this.stop();this.ctx?.close().catch(()=>{});}
  }
  globalThis.PandemoniumDemoSfx=DemoSfx;
})();
