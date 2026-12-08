/* Read-only presentation math. No votes, draws, orders or payment requests. */
(() => {
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
  const phases = ['opening', 'loading', 'closing', 'spinning', 'firing', 'revealing', 'holding'];
  function phaseAt(event, now) {
    const t = event.timings;
    const durations = [t.openMs, 6 * t.loadEachMs, t.closeMs, t.spinMs, t.shotMs, t.revealMs, t.holdMs];
    let elapsed = now - event.startAt;
    if (elapsed < 0) return { phase: 'scheduled', progress: 0, loaded: 0, elapsed };
    for (let i = 0; i < phases.length; i++) {
      if (elapsed < durations[i]) return { phase: phases[i], progress: clamp(elapsed / durations[i]), loaded: i === 0 ? 0 : i === 1 ? Math.min(6, Math.floor(elapsed / t.loadEachMs)) : 6, elapsed };
      elapsed -= durations[i];
    }
    return { phase: 'finished', progress: 1, loaded: 6, elapsed };
  }
  function duration(event) { const t = event.timings; return t.openMs + 6*t.loadEachMs + t.closeMs + t.spinMs + t.shotMs + t.revealMs + t.holdMs; }
  const flashProgress=.43;
  // Hold the stopped carousel before the reveal, on the same clock as its audio.
  const spinMotionMs=({spinMs})=>Math.max(1,spinMs-Math.min(520,spinMs*.15));
  const spinProgress=(q,t)=>clamp(q*t.spinMs/spinMotionMs(t));
  const revealOffset=({timings:t})=>t.openMs+6*t.loadEachMs+t.closeMs+t.spinMs+t.shotMs;
  // Legacy schedule: slow short visual phases without moving the advertised result.
  function presentationEvent(event) {
    const t=event.timings;
    if(t.loadEachMs!==220||t.shotMs!==180||t.spinMs!==9000)return event;
    const staged={...t,openMs:850,loadEachMs:420,closeMs:650,shotMs:420};
    staged.spinMs=t.spinMs-(staged.openMs-t.openMs)-6*(staged.loadEachMs-t.loadEachMs)-(staged.closeMs-t.closeMs)-(staged.shotMs-t.shotMs);
    return {...event,timings:staged};
  }
  // Only for the isolated demo: never use this to rewrite a live server schedule.
  function demoEvent(source, startAt = 0, live = false) {
    const e = structuredClone(source);
    e.timings = live ? {openMs:850,loadEachMs:420,closeMs:650,spinMs:9000,shotMs:420,revealMs:1000,holdMs:4500} : { openMs: 850, loadEachMs: 650, closeMs: 700, spinMs: e.winner.origin === 'random' ? 13500 : 9000, shotMs: 450, revealMs: 1000, holdMs: 8000 };
    e.startAt = startAt;
    e.endAt = startAt + duration(e);
    e.revealAt = e.endAt - e.timings.holdMs - e.timings.revealMs;
    return e;
  }
  function demoSlots(event, menu) {
    const available = event.candidates.map(c => {
      const [id, serving] = c.key.split('@');
      const d = menu.find(x => x.id === id);
      return d ? { key: c.key, name: d.name, color: d.color, serving, role: 'filler' } : null;
    }).filter(Boolean);
    // Deterministic decorative repeats, no new winner; the live component never calls this.
    let seed = Array.from(event.id).reduce((a,c) => (Math.imul(a,31)+c.charCodeAt(0))>>>0, 7);
    return Array.from({length:6}, (_, i) => {
      if (event.displaySlots[i]) return event.displaySlots[i];
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      return available.length ? available[seed % available.length] : null;
    });
  }
  // Measured onsets of the approved spin recording in its first 625 ms.
  // Show the first small movement on the launch accent, then one pocket per click.
  const sourceSeconds=9.16, pulsesPerTurn=6;
  const launch=[.025,.105,.170,.230,.280,.325,.365,.405,.445,.485,.525,.560,.595,.625];
  const spinBeats=[[0,0],...launch.map((t,i)=>[t,i+.25]),
    [.99,23.25],[2,49.25],[3,77.25],[4,105.25],[4.8,127.25],[5.3,140.25],
    [6.3,160.25],[7.3,177.25],[8.25,189.25],[8.82,195.25],[9.09,197.85],[sourceSeconds,198]];
  const beatRate=spinBeats.slice(1).map(([t,n],i)=>(n-spinBeats[i][1])/(t-spinBeats[i][0]));
  const beatSlope=spinBeats.map((_,i)=>i===0||i===spinBeats.length-1?0:
    2/(1/beatRate[i-1]+1/beatRate[i]));
  // Keep the launch intact. Give the last clicks and their decay more room.
  const taperTimes=[[0,0,1],[.625,.625,1],[6.88,7.30,1],[8.93,9.09,.49],[9.16,9.16,.19]];
  function spinSourceTime(output) {
    const t=clamp(output,0,sourceSeconds);
    if(t<=.625)return t;
    let i=2;
    while(i<taperTimes.length-1&&t>taperTimes[i][0])i++;
    const [a,v,r0]=taperTimes[i-1],[b,w,r1]=taperTimes[i];
    const h=b-a,u=(t-a)/h;
    return v+(w-v)*(3*u*u-2*u**3)+h*(r0*u*(1-u)**2-r1*u*u*(1-u));
  }
  function spinAngle(p) {
    const t=spinSourceTime(clamp(p)*sourceSeconds);
    let i=1;
    while(i<spinBeats.length-1&&t>spinBeats[i][0])i++;
    const [a,v]=spinBeats[i-1],[b,w]=spinBeats[i];
    const u=(t-a)/(b-a),m0=(b-a)*beatSlope[i-1],m1=(b-a)*beatSlope[i];
    const step=v+(w-v)*(3*u*u-2*u**3)+m0*u*(1-u)**2-m1*u*u*(1-u);
    return step/pulsesPerTurn*Math.PI*2;
  }
  function visualSlots(event,source=event?.displaySlots||[]){
    const shown=source.filter(v=>v&&v.role!=='random').slice(0,5);
    if(!shown.length&&!event.candidates?.length)return Array(6).fill(null); // Empty demo.
    if(event.mode==='vote'&&event.winner.origin==='votes'&&!shown.some(v=>v.key===event.winner.key)){
      const {key,recipe}=event.winner;
      const saved=source.find(v=>v?.key===key);
      const direct=saved||{key,name:recipe.name,color:recipe.color,serving:key.split('@')[1],role:'popular'};
      shown[Math.min(shown.length,4)]=direct;
    }
    while(shown.length<5)shown.push(null);
    return [...shown,{key:'random',color:'#f2b45e',serving:'shot',role:'random'}];
  }
  function visibleWinner(event,slots){
    return event.mode==='donation'||event.winner.origin==='random'?
      slots.findIndex(v=>v?.role==='random'):slots.findIndex(v=>v?.key===event.winner.key);
  }
  globalThis.PandemoniumSceneMath = { clamp, ease, phaseAt, duration, revealOffset, flashProgress, spinMotionMs, spinProgress, presentationEvent, demoEvent, demoSlots, spinSourceTime, spinAngle, visualSlots, visibleWinner };
})();
