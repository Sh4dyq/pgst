/* State art only. All layered frames use the same view, board and serving mark. */
(() => {
  const known={ready:'idle',vote:'vote',draw:'draw',result:'result',pause:'pause',taste:'taste'};
  const available=new Map();
  let current='ready';
  const imgUrl=id=>'./tavern/'+known[id]+'.webp';
  const preload=id=>{
    const key=known[id];
    if(!available.has(key))available.set(key,new Promise(resolve=>{
      const art=new Image();
      art.onload=()=>resolve(true);art.onerror=()=>resolve(false);art.src=imgUrl(id);
    }));
    return available.get(key);
  };
  function render(){
    const stage=document.querySelector('.pgst-stage'), art=stage?.querySelector('.pgst-room-art');
    if(!art)return;
    const id=current;if(stage.dataset.femmeWanted===id)return;
    stage.dataset.femmeWanted=id;
    preload(id).then(ok=>{
      if(!art.isConnected||stage.dataset.femmeWanted!==id)return;
      const src=ok?imgUrl(id):imgUrl('ready');
      if(art.getAttribute('src')!==src)art.src=src;
      stage.dataset.femmePose=ok?id:'ready';
    });
  }
  window.addEventListener('pgst:reaction',event=>{
    if(!Object.hasOwn(known,event.detail?.state))return;
    current=event.detail.state;render();
  });
  window.addEventListener('pgst:bar-rendered',render);
  window.addEventListener('load',()=>{for(const id of ['vote','draw','result','pause','taste'])preload(id);},{once:true});
  render();
})();
