import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
export async function readConfig() {
 const sandbox={window:{}};vm.createContext(sandbox);
 vm.runInContext(await readFile(new URL('../web/config.js',import.meta.url),'utf8'),sandbox,{timeout:1000});
 const c=sandbox.window.PANDEMONIUM_CONFIG;
 if(!c||Object.keys(c).some(k=>!['supabaseUrl','publishableKey','functionName','pollIntervalMs','donatexUrl'].includes(k)))throw Error('config.js must contain only public connection settings.');
 if(c.donatexUrl){const donatex=new URL(c.donatexUrl);if(donatex.origin!=='https://donatex.gg'||!donatex.pathname.startsWith('/donate/')||donatex.username||donatex.password||donatex.search||donatex.hash)throw Error('Use only the public DonateX donation page, without tokens or OBS links.');}
 if(!c.supabaseUrl&&!c.publishableKey)return c;
 if(typeof c.supabaseUrl!=='string'||typeof c.publishableKey!=='string'||!c.supabaseUrl||!c.publishableKey)throw Error('Fill both supabaseUrl and publishableKey.');
 const url=new URL(c.supabaseUrl);
 if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash||url.username||url.password)throw Error('Use the HTTPS Supabase project origin without /rest or /functions paths.');
 if(c.publishableKey.startsWith('eyJ')){const claims=JSON.parse(Buffer.from(c.publishableKey.split('.')[1],'base64url').toString('utf8'));if(claims.role!=='anon')throw Error('A service_role JWT cannot be published.');}
 else if(!c.publishableKey.startsWith('sb_publishable_'))throw Error('Use a publishable key, never a secret key.');
 if(c.functionName&&!/^[a-z][a-z0-9-]*$/.test(c.functionName))throw Error('Invalid function name.');
 return c;
}
