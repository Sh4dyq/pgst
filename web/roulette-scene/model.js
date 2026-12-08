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
  // Legacy schedule: slow short visual phases without moving the advertised result.
  function presentationEvent(event) {
    const t=event.timings;
    if(t.loadEachMs!==220||t.shotMs!==180||t.spinMs!==9000)return event;
    const staged={...t,openMs:850,loadEachMs:420,closeMs:650,shotMs:420};
    staged.spinMs=t.spinMs-(staged.openMs-t.openMs)-6*(staged.loadEachMs-t.loadEachMs)-(staged.closeMs-t.closeMs)-(staged.shotMs-t.shotMs);
    return {...event,timings:staged};
  }
  // Only for the isolated demo: never use this to rewrite a live server schedule.
  function demoEvent(source, startAt = 0) {
    const e = structuredClone(source);
    e.timings = { openMs: 850, loadEachMs: 650, closeMs: 700, spinMs: e.winner.origin === 'random' ? 13500 : 9000, shotMs: 450, revealMs: 1000, holdMs: 8000 };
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
  // Integrated raised-cosine velocity: continuous launch, cruise, brake and stop.
  function spinAngle(p, random) {
    p=clamp(p);
    const launch=.24, brake=.47, tail=1-brake;
    const rise=q=>(q-Math.sin(Math.PI*q)/Math.PI)/2;
    const fall=q=>(q+Math.sin(Math.PI*q)/Math.PI)/2;
    const path = p<launch ? launch*rise(p/launch)
      : p<brake ? launch/2+p-launch : brake-launch/2+tail*fall((p-brake)/tail);
    const full=brake-launch/2+tail/2;
    return path/full*Math.PI*2*(random?12:8);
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
  globalThis.PandemoniumSceneMath = { clamp, ease, phaseAt, duration, presentationEvent, demoEvent, demoSlots, spinAngle, visualSlots, visibleWinner };
})();
