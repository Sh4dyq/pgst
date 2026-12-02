/* Supabase REST transport. No SDK/CDN, cookies or secrets in the Pages bundle. */
(function(global){
 'use strict';
 class BarConnection {
  constructor(config={},dependencies={}) {
   this.fetch=dependencies.fetch||global.fetch.bind(global);
   try{this.storage=dependencies.storage||global.localStorage;}catch{this.storage=null;}
   this.locks=dependencies.locks||global.navigator?.locks;
   this.session=null;this.refreshing=null;this.signingIn=null;this.authGeneration=0;
   this.url=String(config.supabaseUrl||'').replace(/\/$/,'');
   this.key=String(config.publishableKey||'');this.functionName=config.functionName||'bar';
   this.pollMs=Math.min(30000,Math.max(5000,Number(config.pollIntervalMs)||6000));
   this.configured=!!this.url&&!!this.key;this.configError='';
   if(!!this.url!==!!this.key)this.configError='Заполни оба поля: URL Supabase и Publishable key.';
   if(this.configured) {
    try {const u=new URL(this.url);if(u.protocol!=='https:'||u.pathname!=='/'||u.search||u.hash||u.username||u.password)throw Error();
     if(!/^[a-z][a-z0-9-]*$/.test(this.functionName))throw Error();
     if(this.key.startsWith('sb_secret_'))throw Error();
     if(this.key.startsWith('eyJ')){const claims=JSON.parse(global.atob(this.key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(claims.role!=='anon')throw Error();}
     else if(!this.key.startsWith('sb_publishable_'))throw Error();
    }catch{this.configured=false;this.configError='Проверь URL Supabase и публичный Publishable key в config.js.';}
   }
   this.storageKey='pgst-supabase-session:'+this.url;
   this.readStored();
  }
  readStored(){if(!this.storage)return this.session;try{const value=JSON.parse(this.storage.getItem(this.storageKey)||'null');this.session=value?.access_token&&value?.refresh_token?value:null;}catch{this.storage=null;}return this.session;}
  syncSession(){this.authGeneration++;return this.readStored();}
  saveSession(value){this.session=value;try{if(value)this.storage?.setItem(this.storageKey,JSON.stringify(value));else this.storage?.removeItem(this.storageKey);}catch{this.storage=null;}}
  acceptSession(data){if(!data.access_token||!data.refresh_token||!data.user?.id)throw Error('Supabase не вернул сессию.');const session={access_token:data.access_token,refresh_token:data.refresh_token,expires_at:data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600),user:{id:data.user.id,is_anonymous:!!data.user.is_anonymous}};this.saveSession(session);return session;}
  async auth(path,body,token){
   let response;try {response=await this.fetch(this.url+'/auth/v1/'+path,{method:'POST',credentials:'omit',headers:{apikey:this.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});}catch{throw Error('Нет связи с Supabase. Попробуй ещё раз.');}
   const data=await response.json().catch(()=>({}));
   if(!response.ok){const error=Error(response.status===429?'Слишком много попыток входа. Повтори позже.':data.error_code==='anonymous_provider_disabled'||data.code==='anonymous_provider_disabled'?'Включи Anonymous Sign-Ins в настройках Supabase.':response.status>=500?'Вход временно недоступен.':path.startsWith('token?grant_type=password')?'Неверная почта или пароль.':'Сессия истекла. Повтори вход.');error.status=response.status;throw error;}
   return data;
  }
  async refresh(force=false){
   if(this.refreshing)return this.refreshing;
   const previousToken=this.session?.access_token;
   const run=async()=>{
    // Re-read after the cross-tab lock: refresh tokens rotate.
    const stored=this.readStored();
    if(!stored)return null;
    if(stored.expires_at>Date.now()/1000+60&&(!force||stored.access_token!==previousToken))return stored;
    const generation=this.authGeneration;
    try {const data=await this.auth('token?grant_type=refresh_token',{refresh_token:stored.refresh_token});if(generation!==this.authGeneration)return this.session;return this.acceptSession(data);}
    catch(error){if(generation===this.authGeneration&&(error.status===400||error.status===401||error.status===403))this.saveSession(null);throw error;}
   };
   this.refreshing=(this.locks?this.locks.request(this.storageKey+':refresh',run):run()).finally(()=>this.refreshing=null);
   return this.refreshing;
  }
  async ensureSession(create=false){
   if(this.session&&this.session.expires_at<=Date.now()/1000+60)await this.refresh();
   if(this.session||!create)return this.session;
   if(!this.signingIn)this.signingIn=(async()=>{const generation=this.authGeneration;const data=await this.auth('signup',{data:{}});if(generation!==this.authGeneration)return this.session;return this.acceptSession(data);})().finally(()=>this.signingIn=null);
   return this.signingIn;
  }
  async request(path,method='POST',body,repeat=true){
   await this.ensureSession(false);
   let response;try{response=await this.fetch(this.url+path,{method,credentials:'omit',headers:{apikey:this.key,...(body===undefined?{}:{'Content-Type':'application/json'}),...(this.session?{Authorization:'Bearer '+this.session.access_token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});}catch{throw Error(method==='POST'&&path.includes('/functions/')?'Ответ не получен. Проверь очередь или журнал перед повтором.':'Нет связи с баром.');}
   if(response.status===401&&this.session&&repeat){await this.refresh(true);return this.request(path,method,body,false);}
   const data=await response.json().catch(()=>({}));
   if(!response.ok){const message=typeof data.error==='string'?data.error:response.status===404?'Функция bar не найдена. Проверь её публикацию.':response.status===401?'Сессия не подтверждена. Повтори вход.':'Проверь настройку Supabase и setup.sql.';throw Error(message);}
   return data;
  }
  async snapshot(version=-1){
   if(!this.configured)throw Error(this.configError||'Supabase ещё не подключён.');
   const result=await this.request('/rest/v1/rpc/bar_snapshot','POST',{p_known_version:version});
   if(!result)throw Error('Сначала выполни setup.sql в Supabase.');
   if(result.admin)return this.request('/functions/v1/'+this.functionName,'GET');
   return result;
  }
  async mutate(action){if(!this.configured)throw Error('Supabase ещё не подключён.');await this.ensureSession(true);return this.request('/functions/v1/'+this.functionName,'POST',action);}
  async login(email,password){if(this.session?.user?.is_anonymous)try{this.storage?.setItem(this.storageKey+':guest',JSON.stringify(this.session));}catch{}this.authGeneration++;const data=await this.auth('token?grant_type=password',{email:email.trim(),password});this.acceptSession(data);const snapshot=await this.snapshot(-1);if(!snapshot.admin){await this.logout();throw Error('У этого аккаунта нет прав ведущего. Добавь его UUID в bar_private.hosts.');}return snapshot;}
  async logout(){this.authGeneration++;const token=this.session?.access_token;this.saveSession(null);if(token)try{await this.auth('logout?scope=local',undefined,token);}catch{/* Local sign-out must still complete. */}try{const guest=JSON.parse(this.storage?.getItem(this.storageKey+':guest')||'null');if(guest?.user?.is_anonymous)this.saveSession(guest);}catch{}}
 }
 global.PandemoniumSupabase=BarConnection;
})(window);
