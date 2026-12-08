/* Time-driven distortion of the painted hearth cel. Shared canvas, no frame atlas playback. */
(()=>{
 if(!document.documentElement.hasAttribute('data-pg-hearth-flow-preview'))return; // Preserve original cel-based production VFX.
 const quiet=matchMedia('(prefers-reduced-motion: reduce)'), desktop=matchMedia('(min-width:1024px) and (hover:hover) and (pointer:fine)');
 const selector='.pg-docket .cx-random[data-action="v2-random"]:not(:disabled)>.pg-famm-vfx,.pg-order-tagged.pg-order-devilish>.pg-sale-corner,.pg-order-tagged.pg-order-devilish>.pg-promotion-price';
 const img=new Image(), asset=new URL('./famm-hearth-paint.webp',document.currentScript.src);
 let gpu,bank=new Map(),raf=0,needsScan=true,epoch=performance.now(),textureReady=false,failed=false;
 const vsrc='attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
 const fsrc=`
 precision highp float;
 uniform sampler2D ember;
 uniform float t;
 varying vec2 uv;
 void main(){
  vec2 p=uv; float y=p.y;
  // The edge is fixed; the hotter upper portion bends with rising waves.
  float root=smoothstep(.04,.44,y);
  float phase=p.x*23.4-5.8*y+t*5.;
  float shear=(sin(phase)+sin(p.x*48.5-9.*y+t*3.1)*.39)*.018*root;
  float lift=(sin(p.x*21.-8.7*y+t*4.8)*.063+sin(p.x*40.+5.2*y-t*2.7)*.021)*root;
  vec2 sampleUV=vec2(p.x+shear,y+lift);
  vec4 c=texture2D(ember,clamp(sampleUV,0.,1.));
  float wake=.5+.5*sin(p.x*32.+(1.-y)*20.+t*7.7+sin(p.x*15.+t*2.4));
  float head=smoothstep(.38,.93,y);
  c.rgb=mix(c.rgb,vec3(1.,.51,.71),wake*.16*root);
  c.a*= (1.-.33*head*wake)*(1.-smoothstep(.88,1.,y));
  c.a*= step(0.,sampleUV.x)*step(sampleUV.x,1.)*step(0.,sampleUV.y)*step(sampleUV.y,1.);
  gl_FragColor=c;
 }`;
 function active(el){
   if(el.classList.contains('pg-famm-vfx')){
     return desktop.matches&&el.parentElement.matches(':hover,:focus-visible')&&!el.parentElement.disabled;
   }
   const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight;
 }
 function init(){
   const surface=document.createElement('canvas');surface.width=256;surface.height=64;
   const gl=surface.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
   if(!gl)return;
   function shader(type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;}
   const pg=gl.createProgram();gl.attachShader(pg,shader(gl.VERTEX_SHADER,vsrc));gl.attachShader(pg,shader(gl.FRAGMENT_SHADER,fsrc));gl.linkProgram(pg);
   if(!gl.getProgramParameter(pg,gl.LINK_STATUS))return;
   gl.useProgram(pg);
   const v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
   const p=gl.getAttribLocation(pg,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
   const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
   gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
   for(const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
   for(const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,name,gl.LINEAR);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);gl.uniform1i(gl.getUniformLocation(pg,'ember'),0);
   const time=gl.getUniformLocation(pg,'t');gl.viewport(0,0,surface.width,surface.height);
   surface.addEventListener('webglcontextlost',()=>{failed=true;for(const {canvas} of bank.values())canvas.remove();bank.clear();});
   return {surface,gl,time};
 }
 function scan(){
   needsScan=false;
   for(const [el,{canvas}] of bank)if(!el.isConnected||quiet.matches||!el.matches(selector)){
      canvas.remove();bank.delete(el);
   }
   if(quiet.matches||!gpu)return;
   for(const el of document.querySelectorAll(selector))if(!bank.has(el)){
     const canvas=document.createElement('canvas');canvas.className='pg-hearth-flow';canvas.width=256;canvas.height=64;
     canvas.setAttribute('aria-hidden','true');const cx=canvas.getContext('2d',{alpha:true});if(!cx)continue;
     bank.set(el,{canvas,cx});el.append(canvas);
   }
 }
 function frame(now){
   raf=0;if(!textureReady||failed||document.hidden)return;
   if(needsScan)scan();
   const live=[...bank].filter(([el])=>active(el));if(!live.length)return;
   const {surface,gl,time}=gpu;gl.uniform1f(time,((now-epoch)/1000)%(Math.PI*20));gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
   for(const [, {canvas,cx}] of live){cx.clearRect(0,0,canvas.width,canvas.height);cx.drawImage(surface,0,0);canvas.classList.add('is-flowing');}
   raf=requestAnimationFrame(frame);
 }
 const wake=()=>{if(!raf&&textureReady&&!failed&&!document.hidden)raf=requestAnimationFrame(frame);};
 const rescan=()=>{needsScan=true;wake();};
 for(const n of ['pointerover','pointerout','focusin','focusout','scroll','resize','visibilitychange'])window.addEventListener(n,wake,{passive:true,capture:true});
 quiet.addEventListener('change',rescan);desktop.addEventListener('change',rescan);
 new MutationObserver(records=>{
  if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&!n.classList.contains('pg-hearth-flow'))))rescan();
 }).observe(document.body,{childList:true,subtree:true});
 img.onload=()=>{if(quiet.matches){textureReady=true;return;}try{gpu=init();textureReady=Boolean(gpu);rescan();}catch{}};
 quiet.addEventListener('change',()=>{if(!quiet.matches&&!gpu&&img.complete&&img.naturalWidth){try{gpu=init();textureReady=Boolean(gpu);rescan();}catch{}}});
 img.src=asset.href;
})();
