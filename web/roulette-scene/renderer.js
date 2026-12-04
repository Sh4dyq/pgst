/* Original flat-shaded vector geometry projected into Canvas2D. No WebGL/assets/network. */
(() => {
  const { clamp, ease, spinAngle } = PandemoniumSceneMath;
  const INK = '#1c1720', METAL = '#4d4954', PALE = '#b7acbf';
  const TAU = Math.PI*2;
  const circle = (x,y,z,r,n=32) => Array.from({length:n}, (_,i)=>[x,y+Math.cos(i/n*TAU)*r,z+Math.sin(i/n*TAU)*r]);
  class WeaponRenderer {
    constructor(canvas) { this.canvas=canvas; this.ctx=canvas.getContext('2d',{alpha:true}); this.hand=true; this.reduced=false; this.width=1600; this.height=900; }
    resize(w,h,dpr=Math.min(devicePixelRatio||1,2)) { this.canvas.width=Math.round(w*dpr); this.canvas.height=Math.round(h*dpr); this.width=w; this.height=h; this.dpr=dpr; }
    project([x,y,z]) {
      const a=this.yaw, sx=x*Math.cos(a)+z*Math.sin(a), depth=-x*Math.sin(a)+z*Math.cos(a);
      const sy=y-depth*.10, c=Math.cos(this.roll), s=Math.sin(this.roll);
      return [this.cx+(sx*c-sy*s)*this.scale, this.cy+(sx*s+sy*c)*this.scale,depth];
    }
    poly(points, fill, stroke=INK, line=2.6) {
      if(!points.length)return; const c=this.ctx;c.beginPath();c.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))c.lineTo(p[0],p[1]);c.closePath();
      if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.lineJoin='round';c.lineCap='round';c.stroke();}
    }
    face(points,fill,stroke=INK,line=2.6) { const pts=points.map(p=>this.project(p));this.faces.push({pts,fill,stroke,line,depth:pts.reduce((a,p)=>a+p[2],0)/pts.length}); }
    extrude(poly,z0,z1,front=METAL,side='#302d37') {
      this.face(poly.map(([x,y])=>[x,y,z0]),side);
      for(let i=0;i<poly.length;i++) {let a=poly[i],b=poly[(i+1)%poly.length];this.face([[...a,z0],[...b,z0],[...b,z1],[...a,z1]],i%3===0?'#807887':side);}
      this.face(poly.map(([x,y])=>[x,y,z1]),front);
    }
    rod(x0,x1,y,z,r,n=12,angle=0) {
      const a=circle(x0,y,z,r,n).map(([x,yy,zz])=>[x,y+(yy-y)*Math.cos(angle)-(zz-z)*Math.sin(angle),z+(yy-y)*Math.sin(angle)+(zz-z)*Math.cos(angle)]);
      const b=a.map(p=>[x1,p[1],p[2]]);
      for(let i=0;i<n;i++)this.face([a[i],b[i],b[(i+1)%n],a[(i+1)%n]],['#46434d','#393640','#33313b','#57525f','#77707e','#938997','#77707e','#514b59','#46434d','#393640','#33313b','#57525f'][i%12],INK,1.8);
      this.face(a,'#716877');this.face(b,'#3a3541');
    }
    detail(poly,z,color,stroke=null,width=1.5) {this.face(poly.map(p=>[...p,z]),color,stroke,width);}
    inkPath(commands,z,fill,stroke=INK,width=2.5) {
      const c=this.ctx;c.beginPath();for(const [kind,...v] of commands){const p=[];for(let i=0;i<v.length;i+=2)p.push(this.project([v[i],v[i+1],z]));if(kind==='M')c.moveTo(...p[0].slice(0,2));if(kind==='L')c.lineTo(...p[0].slice(0,2));if(kind==='C')c.bezierCurveTo(...p.flatMap(x=>x.slice(0,2)));if(kind==='Q')c.quadraticCurveTo(...p.flatMap(x=>x.slice(0,2)));if(kind==='Z')c.closePath();}
      if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.lineWidth=width*this.scale*.75;c.strokeStyle=stroke;c.lineJoin='round';c.lineCap='round';c.stroke();}
    }
    drawGlove() {
      // Drawn contour and cel shadow patches; no extruded polygon edges on skin/fabric.
      const P=(d,fill,stroke=INK,w=2.5,z=74)=>this.inkPath(d,z,fill,stroke,w);
      P([['M',116,49],['C',139,48,171,67,184,91],['C',204,122,203,166,218,196],['L',273,289],['Q',249,313,212,324],['C',186,295,169,268,149,254],['C',118,247,91,225,83,206],['L',79,161],['C',65,147,61,126,69,106],['Q',75,87,91,81],['Z']],'#9c90a3');
      P([['M',125,54],['C',144,52,174,75,183,93],['L',192,129],['C',199,169,197,196,219,236],['L',248,285],['L',228,301],['C',212,275,201,246,191,228],['C',174,206,171,181,168,158],['C',164,127,150,108,129,100],['L',110,85],['Q',106,69,125,54],['Z']],'#fff4fb',null);
      P([['M',106,87],['C',93,82,79,79,62,82],['C',50,85,40,96,28,92],['Q',14,89,17,76],['C',19,64,43,59,61,60],['C',78,58,98,63,110,70],['Q',119,78,106,87],['Z']],'#b7aabc');
      P([['M',22,74],['Q',39,61,59,64],['L',80,67],['Q',58,69,47,75],['L',29,80],['Z']],'#fff5fb',null);
      P([['M',88,115],['C',103,120,121,133,126,145],['Q',131,158,120,168],['C',105,173,81,163,72,151],['Q',59,138,68,124],['Q',75,113,88,115],['Z']],'#b8aabd');
      P([['M',70,125],['Q',77,115,87,120],['L',108,133],['L',94,129],['L',86,135],['L',75,133],['Z']],'#fff6fc',null);
      P([['M',83,160],['C',100,165,128,172,137,187],['Q',146,200,132,211],['C',116,215,95,205,83,196],['Q',65,184,73,170],['Q',76,161,83,160],['Z']],'#b5a7ba');
      P([['M',77,171],['L',94,170],['L',115,181],['L',97,179],['L',90,185],['L',79,181],['Z']],'#fff4fa',null);
      P([['M',86,201],['C',106,209,127,213,137,228],['Q',142,241,126,249],['C',111,248,91,239,82,226],['Q',72,211,86,201],['Z']],'#b1a3b6');
      P([['M',85,210],['L',99,212],['L',115,223],['L',99,221],['L',91,224],['Z']],'#f4e7f2',null);
      P([['M',188,266],['Q',211,265,233,247],['L',252,278],['Q',234,297,210,302],['Z']],'#d2c3d5');
      P([['M',202,280],['Q',220,277,236,266]],null,INK,1.4);
      P([['M',140,106],['Q',150,118,151,131]],null,INK,1.6);
    }
    gun(open,angle) {
      // Grip, backstrap and a real open trigger guard assembled as strips.
      this.extrude([[62,25],[116,24],[126,61],[113,91],[143,186],[135,208],[72,210],[60,194],[63,154],[41,82]],-22,25,'#392831','#241c25');
      this.detail([[75,57],[105,51],[104,91],[131,185],[124,195],[83,194],[81,154],[60,91]],27,'#563c46',INK,2);
      this.detail([[79,67],[89,62],[82,103],[104,177],[94,183],[71,112]],28,'#6b4c55');
      this.extrude([[-55,35],[-47,87],[-22,116],[31,123],[61,106],[77,61],[67,57],[51,98],[27,110],[-16,104],[-34,82],[-43,35]],-12,16,'#4e4753');
      this.extrude([[23,38],[34,42],[34,66],[21,87],[11,90],[12,83],[22,66]],-4,9,'#827788');
      // Frame surrounds the cylinder opening; it is not a solid rectangle hiding the drum.
      this.extrude([[-92,-65],[68,-65],[88,-42],[105,-16],[98,45],[57,55],[54,40],[70,29],[69,-38],[-83,-38]],-27,28);
      this.extrude([[-89,-39],[-72,-37],[-72,39],[62,39],[61,56],[-92,51]],-27,28);
      this.extrude([[63,-59],[71,-88],[96,-99],[110,-94],[100,-81],[87,-80],[86,-47]],-13,13,'#635b69');
      this.detail([[72,-63],[79,-83],[97,-90],[100,-88],[84,-72]],15,'#a396a7');
      // Long octagonal barrel with raised sight, muzzle ring and bore.
      this.rod(-329,-83,-43,0,24,8);
      this.rod(-341,-326,-43,0,28,12);
      this.face(circle(-342,-43,0,17),'#211e27',INK,2);
      this.face(circle(-343,-43,0,10),'#0f0d13',null);
      this.extrude([[-324,-65],[-311,-80],[-298,-80],[-295,-64]],-6,7,'#5e5564');
      this.detail([[-314,-61],[-104,-61],[-96,-56],[-306,-56]],20,'#b4a5b8');
      this.extrude([[-296,-17],[-94,-17],[-87,-8],[-287,-8]],-9,11,'#48424e');
      this.detail([[72,-24],[89,-17],[87,20],[76,24]],30,'#625868',INK,1.5);
      this.face(Array.from({length:20},(_,i)=>[80+Math.cos(i/20*TAU)*7,9+Math.sin(i/20*TAU)*7,32]),'#8a7c90',INK,1.7);
      this.detail([[75,12],[84,6],[85,8],[76,14]],34,INK);
      // Crane translates the drum out of the frame toward the viewer.
      const dz=open*112, dy=open*36;
      this.extrude([[-74,32],[-62,31],[-49,34+dy],[-27,37+dy],[-25,47+dy],[-58,47+dy],[-73,39]],26,26+dz,'#756979');
      this.rod(-65,48,dy,dz,59,12,angle);
      this.drumFront={dy,dz,angle};
      // Front frame edge stays in front of the closed cylinder, behind the open one.
      this.extrude([[-91,-38],[-78,-37],[-78,37],[-92,39]],27,35,'#655b6b');
      this.detail([[-86,-32],[-82,-31],[-82,27],[-86,23]],37,'#a295aa');
    }
    glass(x,y,size,color='#df649c',serving='shot',alpha=1,rotation=0) {
      const c=this.ctx;c.save();c.translate(x,y);c.rotate(rotation);c.scale(size/60,size/60);c.globalAlpha*=alpha;
      const tall=serving==='highball',goblet=serving==='goblet',low=serving==='low', top=tall?-43:-28,bot=tall?40:28,w=low?31:24;
      if(goblet){this.poly([[-28,-30],[28,-30],[24,3],[9,17],[3,19],[3,37],[20,42],[-20,42],[-3,37],[-3,19],[-9,17],[-24,3]],'#eee4ef',INK,3);this.poly([[-22,-15],[22,-15],[18,2],[0,11],[-18,2]],color,null);}
      else {this.poly([[-w,top],[w,top],[w-5,bot],[-w+5,bot]],'#d2c4d7',INK,3);this.poly([[-w+4,top+15],[w-4,top+15],[w-8,bot-6],[-w+8,bot-6]],color,null);this.poly([[-w+4,top+4],[-w+9,top+5],[-w+7,bot-6],[-w+10,bot-4],[-w+13,top+4]],'#fff8fc',null);}
      c.strokeStyle='#fff5fb';c.lineWidth=3;c.beginPath();c.moveTo(-14,-10);c.lineTo(-8,-5);c.lineTo(1,-11);c.stroke();c.restore();
    }
    sparkle(x,y,r,angle=0,color='#ffe6f4') {const pts=[];for(let i=0;i<8;i++){const a=i/8*TAU+angle,rr=i%2?r*.18:r;pts.push([x+Math.cos(a)*rr,y+Math.sin(a)*rr]);}this.poly(pts,color,INK,1.7);}
    render(event,state,slots,opts={}) {
      const c=this.ctx,W=this.canvas.width,H=this.canvas.height;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);
      c.setTransform(W/1600,0,0,H/900,0,0);this.faces=[];
      if(['finished','scheduled'].includes(state.phase)||opts.dismissed)return;
      const {phase:p,progress:q}=state,random=event.winner.origin==='random',moving=!opts.reduced;
      if(p==='holding'||opts.reduced)return;
      let open=p==='opening'?ease(q):p==='loading'?1:p==='closing'?1-ease(q):0;
      let turn=p==='spinning'?ease((q-.88)/.12):['firing','revealing'].includes(p)?1:0;
      this.yaw=.88-turn*.76;this.roll=-.15+turn*.12;this.cx=850;this.cy=367;this.scale=1.62;
      if(!moving){this.yaw=.55;this.roll=0;}
      if(p==='opening'){this.cy+=35*(1-ease(q));c.globalAlpha=ease(q*3);}
      if(p==='firing'&&moving){const kick=Math.sin(clamp(q*2)*Math.PI);this.cx+=kick*43;this.cy-=kick*18;this.roll-=kick*.11;}
      const angle=p==='spinning'?spinAngle(q,random):0;
      if(p!=='revealing'||q<.36) {
        this.gun(open,angle);
        this.faces.sort((a,b)=>a.depth-b.depth);for(const f of this.faces)this.poly(f.pts,f.fill,f.stroke,f.line*this.scale*.75);
        // Coplanar details must follow the cylinder face, not average-depth sorting.
        const {dy,dz}=this.drumFront,front=(pts,fill,stroke=INK,w=2)=>this.poly(pts.map(p=>this.project(p)),fill,stroke,w*this.scale*.75);
        front(circle(-66,dy,dz,57),'#827487',INK,3);front(circle(-67,dy,dz,51),'#665b6e','#aa9aaf',1.8);
        for(let i=0;i<6;i++){const a=i/6*TAU+angle-Math.PI/2,y=dy+Math.cos(a)*36,z=dz+Math.sin(a)*36;front(circle(-68,y,z,15,32),'#211c2b');front(circle(-69,y+1,z,10.5,24),'#100e16',null);}
        front(circle(-70,dy,dz,7,16),'#d0bdcf');front(circle(-71,dy,dz,2.5,16),'#514558',null);
        // Grip panel is another coplanar painted detail.
        this.inkPath([['M',75,58],['Q',91,50,103,54],['Q',101,79,106,98],['L',130,181],['Q',133,197,119,197],['L',86,195],['Q',78,191,81,173],['Q',82,134,65,101],['Q',57,78,75,58],['Z']],29,'#533a43',INK,2);
        this.inkPath([['M',76,70],['Q',69,86,79,111],['L',99,174]],31,null,'#7c5a62',2);
        if(opts.hand)this.drawGlove();
        if(['opening','loading','closing'].includes(p)) {
          for(let i=0;i<6;i++) {
            let a=i/6*TAU-Math.PI/2;const target=this.project([-72,open*36+Math.cos(a)*36,open*112+Math.sin(a)*36]);
            let local=p==='loading'?clamp((q*6-i)):p==='closing'?1:0;
            if(local<=0)continue;const arrive=ease(local), from=[260+i*30,650+(i%2)*30];
            const x=from[0]+(target[0]-from[0])*arrive,y=from[1]+(target[1]-from[1])*arrive-Math.sin(arrive*Math.PI)*150;
            const slot=slots[i];this.glass(x,y,62-(arrive*37),slot?.color||'#b7a3c4',slot?.serving||'shot',p==='closing'?1-ease(q):1,-(1-arrive)*.6);
            if(local>.82&&local<1)this.sparkle(target[0]+20,target[1]-10,13*Math.sin((local-.82)/.18*Math.PI));
          }
        }
        if(p==='spinning'&&moving) {
          const center=this.project([-67,0,0]);const fade=clamp(q/.06)*clamp((.96-q)/.10),n=random?19:8;
          for(let i=0;i<n;i++){const v=(q*(random?26:14)+i*.618)%1,a=i*2.399+q*7,r=80+v*(random?150:95);c.globalAlpha=fade*(1-v);this.sparkle(center[0]+Math.cos(a)*r,center[1]+Math.sin(a)*r*.7,(random?17:11)*(1-v)+2,a,i%3?'#f8e1ef':'#dd8db9');}
          c.globalAlpha=1;
          // Hand-inked speed arcs, not glow or strobing.
          c.strokeStyle=random?'#dca4ce':'#a699af';c.lineWidth=2.8;c.globalAlpha=fade*.8;
          for(let i=0;i<3;i++){c.beginPath();c.ellipse(center[0],center[1],80+i*11,102+i*8,.15,q*80+i*2,q*80+i*2+1.15);c.stroke();}c.globalAlpha=1;
        }
      }
      c.globalAlpha=1;
      // An expanding anime ink/smoke wipe fully occludes the weapon before it is removed.
      if(p==='firing'||p==='revealing') {
        const t=p==='firing'?q*.36:.36+q*.64;
        const expand=ease(t/.48),fade=t<.60?1:1-ease((t-.60)/.40);
        const r=expand*1050,ox=690,oy=410;c.globalAlpha=fade;
        const cloud=Array.from({length:48},(_,i)=>{const a=i/48*TAU,rr=r*(1+Math.sin(i*2.7)*.095);return [ox+Math.cos(a)*rr,oy+Math.sin(a)*rr*.68];});
        this.poly(cloud,'#d8c6df',INK,5);
        if(r>15){const inner=cloud.map(([x,y])=>[ox+(x-ox)*.78,oy+(y-oy)*.78]);this.poly(inner,'#fff0f8',null);}
        for(let i=0;i<9;i++){let a=i/9*TAU;this.sparkle(ox+Math.cos(a)*r*.8,oy+Math.sin(a)*r*.55,20+expand*15,a,'#fff7fc');}
        c.globalAlpha=1;
      }
    }
  }
  globalThis.PandemoniumWeaponRenderer=WeaponRenderer;
})();
