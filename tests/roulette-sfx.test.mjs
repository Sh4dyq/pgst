import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const checksum=s=>createHash('sha256').update(Buffer.from(s,'base64')).digest('hex');
const read=p=>file(new URL('../'+p,import.meta.url),'utf8');
const readScene=n=>read('web/roulette-scene/'+n+'.js');
const started=[];
class AudioContext{
 state='suspended';currentTime=10;destination={};
 async resume(){this.state='running';}
 async decodeAudioData(bytes){
  const wav=Buffer.from(bytes);
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,12),'WAVE');return {duration:wav.readUInt32LE(40)/wav.readUInt32LE(28)};
 }
 createGain(){return {gain:{value:1,setTargetAtTime(){}},connect(){},disconnect(){}};}
 createBufferSource(){return {playbackRate:{setTargetAtTime(){}},connect(){},disconnect(){},start(at,offset){started.push({at,tone:this.playbackRate.value,offset});},stop(){}};}
}
const document={hidden:false},box=vm.createContext({structuredClone,document,AudioContext,atob});
for(const p of ['model','demo-data','demo-sfx-data','roulette-sfx'])vm.runInContext(readScene(p),box);
const M=box.PandemoniumSceneMath, Player=box.PandemoniumRouletteSfx;
const fixtures=vm.runInContext('PANDEMONIUM_DEMO_DATA',box);
const event=M.demoEvent(fixtures.events[0],1000,true);
event.displaySlots=M.demoSlots(event,fixtures.menu);
const slots=M.visualSlots(event),{sheet}=box.PandemoniumRouletteTimeline(event,slots),cues=sheet.filter(c=>c.clip==='ring');
test('original reveal cue uses the same PCM and hits the new drum flash and reveal',()=>{
 const bank=vm.runInContext('PANDEMONIUM_DEMO_SFX_DATA',box);
 assert.equal(checksum(bank.ring),'24b5f1d4c01e0f893a32acf6638bdab7bba9944c75c585104fb8ae2a7caf6a76');
 assert.equal(checksum(bank.contact),'d4129835abba3d9989ec13e981572199ddd4afc2c8138049a63288ebacb5ffab');
 assert.equal(checksum(bank.continuous),'d73daafb01f042ba1b3dd0501160d4de478e4d0571637f54c10abc1b4dff0080');
 assert.equal(checksum(bank.fixation),'eab29918e9f3ddaee11f791e02592fd7566f4f4e4080436b86cda3660e7582a8');
 for(const c of sheet)assert.ok(bank[c.clip],c.clip);
 assert.equal(cues.length,3);
 const [flash,pick,tail]=Array.from(cues,c=>event.startAt+c.at);
 assert.equal(M.phaseAt(event,flash).phase,'firing');
 assert.ok(Math.abs(M.phaseAt(event,flash).progress-M.flashProgress)<1e-8);
 assert.equal(pick-event.revealAt,80);assert.equal(tail-event.revealAt,235);
 assert.equal(box.PandemoniumRouletteTimeline(event,Array(6).fill(null)).sheet.length,0);
 const current=JSON.parse(read('lib/engine-v2.ts').match(/const timings=(\{openMs:[^}]+\})/)[1].replace(/([a-zA-Z]+):/g,'"$1":'));
 assert.deepEqual(JSON.parse(JSON.stringify(event.timings)),current);
});
test('same event does not repeat on redraw; late join, mute and background are gated',async()=>{
 const p=new Player,obs=new Player({background:true});
 await p.unlock();await obs.unlock();
 started.length=0;
 const flash=event.startAt+cues[0].at;
 p.follow(event,null,flash-20);p.follow(event,null,flash+1);
 assert.deepEqual(started,[{at:10.02,tone:1,offset:undefined},{at:10.02,tone:.95,offset:undefined}]);
 p.follow(null,[],flash+10);p.follow(event,null,flash+650);
 assert.equal(started.length,2);
 document.hidden=true;
 p.follow({...event,id:'new'},slots,flash);
 obs.follow(event,slots,flash);
 assert.equal(started.length,4);
 document.hidden=false;
});
test('website, OBS and demo load the shared player after model and audio data',()=>{
 for(const page of ['index','roulette-obs','roulette-demo']){
  const html=read('web/'+page+'.html');
  assert.ok(html.indexOf('model.js')<html.indexOf('demo-sfx-data.js'));
  assert.ok(html.indexOf('demo-sfx-data.js')<html.indexOf('roulette-sfx.js'));
  assert.ok(html.indexOf('roulette-sfx.js')<html.indexOf(({index:'live','roulette-obs':'obs','roulette-demo':'demo'})[page]+'.js'));
 }
});

test('approved sounds are loaded once, hit placement, and leave the rotation tail clean',async()=>{
 const p=new Player,heard=[];p.onCue=k=>heard.push(k);
 await p.unlock();assert.equal(Object.keys(p.buffers).length,9);assert.ok(!p.buffers.sweep&&!p.buffers.seatDrag);
 p.setEvent(event,slots);p.begin(0);
 for(let t=0;t<M.duration(event);t+=16){p.ctx.currentTime=t/1000;p.step(t);}
 for(const key of ['contact','latch','continuous','index1','index2','index3','fixation','flash','ring'])assert.ok(heard.includes(key),key);
 assert.equal(sheet.some(c=>c.at<event.timings.openMs||c.clip==='sweep'),false);
 assert.equal(heard.filter(key=>key==='continuous').length,1);
 assert.equal(heard.filter(key=>key==='contact').length,slots.filter(Boolean).length);
 assert.equal(heard.filter(key=>key.startsWith('index')).length,5);
 for(const c of sheet.filter(c=>c.clip.startsWith('index')))assert.equal(M.phaseAt(event,event.startAt+c.at).phase,'loading');
 assert.equal(sheet.find(c=>c.clip==='contact').at+180,event.timings.openMs+event.timings.loadEachMs);
 const s=box.PandemoniumRouletteTimeline(event,slots).spin;started.length=0;
 const late=new Player;await late.unlock();late.follow(event,slots,event.startAt+s.start+s.length/2);
 assert.equal(started.length,1);assert.ok(Math.abs(started[0].offset-late.buffers.continuous.duration/2)<.00001);
 late.follow(event,slots,event.startAt+s.start+s.length/2+40);assert.equal(started.length,1);
});

test('rotation and its recording finish before the unlock and result',()=>{
 const t=event.timings,{spin,sheet}=box.PandemoniumRouletteTimeline(event,slots);
 const finish=spin.start+spin.length,fix=sheet.find(c=>c.clip==='fixation');
 assert.equal(fix.at-finish,520);
 assert.equal(M.spinProgress(spin.length/t.spinMs,t),1);
 assert.equal(M.spinProgress((spin.length+300)/t.spinMs,t),1);
 assert.ok(M.spinProgress((spin.length-150)/t.spinMs,t)<1);
 assert.equal(M.phaseAt(event,event.startAt+finish+300).phase,'spinning');
 assert.equal(M.phaseAt(event,event.startAt+fix.at).phase,'firing');
 assert.ok(event.revealAt-event.startAt-finish>=900);
});

test('tail edit preserves the launch bytes and fades the final recorded clicks to silence',()=>{
 const b=Buffer.from(vm.runInContext('PANDEMONIUM_DEMO_SFX_DATA',box).continuous,'base64');
 const rate=b.readUInt32LE(24),n=b.readUInt32LE(40)/2;
 assert.equal(n/rate,9.16);
 assert.equal(createHash('sha256').update(b.subarray(44,44+2*Math.round(.625*rate))).digest('hex'),"5efc5fc794c836d6f11f8ab8d85c749e7e407ab9ee91ac05e4b391982c5774af");
 assert.equal(b.readInt16LE(b.length-2),0);
 assert.ok(M.spinSourceTime(8.93)>8.93);
 assert.ok((9.16-M.spinSourceTime(8.93))/(9.16-8.93)<.35);
 for(let i=1;i<=2000;i++)assert.ok(M.spinSourceTime(9.16*i/2000)>M.spinSourceTime(9.16*(i-1)/2000));
});
