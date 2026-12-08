/* OBS donation queue. Reads existing host state; never changes the bar. */
(()=>{
'use strict';
const byId=id=>document.getElementById(id);
const types=new Set(['shot','low','highball','goblet']), limit=4;
function buildQueue(state){
 if(state?.admin!==true)return {items:[],overflow:0};
 const menu=state.catalog,book=new Map(
  [...(Array.isArray(menu?.retired)?menu.retired:[]),...(Array.isArray(menu?.drinks)?menu.drinks:[])]
   .filter(Boolean).map(d=>[String(d.id),d]));
 const raw=Array.isArray(state.donationQueue)?state.donationQueue:[];
 const active=state.donationActive?.source==='donation'?state.donationActive:null;
 const orders=raw.filter(o=>o?.source==='donation'&&(!active||o.id!==active.id));
 if(active)orders.unshift(active);
 return {items:orders.slice(0,limit).map(o=>{
   const fallback=book.get(String(o.drinkId));
   const d=o.recipeSnapshot||fallback;
   const name=typeof d?.name==='string'&&d.name.trim()?d.name.trim().slice(0,120):'Напиток';
   const type=types.has(o.serving)?o.serving:types.has(d?.preferredServing)?d.preferredServing:'highball';
   const color=/^#[0-9a-f]{6}$/i.test(d?.color||'')?d.color:'#b983a2';
   const donor=typeof o.donor==='string'?o.donor.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/gu,' ').trim().slice(0,60):'';
   return {name,type,color,active:o===active,...(donor?{donor}:{})};
 }),overflow:Math.max(0,orders.length-limit)};
}
window.PandemoniumDonationObs={buildQueue};
const widget=byId('donation-widget');
if(!widget)return;
const params=new URLSearchParams(location.search),bar=byId('broadcast'),panel=params.get('panel');
if(bar&&['current','vote','next'].includes(panel))return;
const mode=params.get('preview'),preview=mode==='1'||!!bar&&['vote','result','pause','idle','spin'].includes(mode);
const setup=!preview&&params.get('setup')==='1';
if(bar&&setup)bar.hidden=true;
const list=byId('donation-cards'),form=byId('donation-login'),notice=byId('login-state');
let lastModel='';
function render(state){
 const queue=buildQueue(state),model=JSON.stringify(queue);
 const empty=byId('donation-empty');
 if(empty)empty.hidden=setup||state?.admin!==true||queue.items.length>0;
 if(model===lastModel)return;
 lastModel=model;
 widget.hidden=!queue.items.length||setup;
 byId('donation-count').textContent=queue.overflow?'ещё +'+queue.overflow:'';
 list.replaceChildren(...queue.items.map(d=>{
  const item=document.createElement('li'),thumb=document.createElement('span'),img=document.createElement('img'),copy=document.createElement('div'),label=document.createElement('p');
  if(d.active){item.className='is-active';const active=document.createElement('small');active.textContent='На стойке';copy.append(active);}
  thumb.className='thumb';thumb.dataset.type=d.type;thumb.style.setProperty('--pg-fill',d.color);thumb.setAttribute('aria-hidden','true');
  img.alt='';img.src='./tavern/catalog-glass/'+d.type+'-art.webp';thumb.append(img);
  label.className='drink-label';label.textContent=d.name;label.title=d.name;copy.append(label);
  copy.className='donation-copy';
  if(d.donor){const donor=document.createElement('small');donor.className='donation-donor';donor.dir='auto';donor.textContent=d.donor;copy.append(donor);}
  item.append(thumb,copy);return item;
 }));
}
if(preview){
 if(bar)bar.dataset.queuePreview='true';
 const item=(id,name,serving,color,donor)=>({id,source:'donation',serving,donor,recipeSnapshot:{name,color}});
 if((bar&&mode==='idle'&&params.get('queue')!=='1')||params.get('queue')==='0'){render({admin:true});return;}
 byId('donation-preview').hidden=!!bar;
 render({admin:true,donationActive:item('a','Femme Soule','highball','#ed82bd','NightFox'),donationQueue:[item('b','Violet Confession','goblet','#ab72dc','Очень длинный ник для проверки в OBS'),item('c','Soul Seal','shot','#d9436b','Мияби'),item('d','Cola Rosary','low','#a75b46'),item('e','Cherry Fizz','highball','#dc5868')]});
 return;
}
const client=new PandemoniumSupabase(window.PANDEMONIUM_CONFIG);
function isHost(){return !!client.session&&!client.session.user?.is_anonymous;}
function showSetup(label){if(setup)notice.textContent=label;}
async function refresh(){
 if(!client.configured||!isHost()){render(null);showSetup('Войди аккаунтом ведущего.');return;}
 try{
  const fresh=await client.snapshot(-1);
  render(fresh);
  if(fresh?.admin===true){if(setup){form.reset();byId('host-enter').disabled=true;}showSetup('Подключено. Убери ?setup=1 из URL источника OBS.');}
  else showSetup('У этой сессии нет доступа ведущего.');
 }catch{render(null);showSetup('Не удалось получить очередь. Проверь вход и соединение.');}
}
if(setup){
 form.hidden=false;
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const button=byId('host-enter'),password=byId('host-password');button.disabled=true;
  try{
   if(!client.configured)throw Error('Supabase не настроен');
   await client.login(byId('host-email').value,password.value);
   await refresh();
  }catch{showSetup('Войти не удалось. Проверь почту, пароль и права ведущего.');button.disabled=false;}
  finally{password.value='';}
 });
}
const tick=async()=>{try{await refresh();}finally{if(!setup)setTimeout(tick,client.pollMs);}};
void tick();
})();
