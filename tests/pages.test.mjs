import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Pages resources remain within a repository subdirectory',()=>{
 const html=read('web/index.html');
 for(const [,ref]of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const resolved=new URL(ref,'https://owner.github.io/project/');
  assert.ok(resolved.pathname.startsWith('/project/'),ref);
  assert.ok(existsSync(new URL('../web/'+ref,import.meta.url)),ref);
 }
 assert.ok(!existsSync(new URL('../START.cmd',import.meta.url)));
 assert.ok(!existsSync(new URL('../scripts/serve.mjs',import.meta.url)));
 assert.ok(!JSON.parse(read('package.json')).scripts.start);
});
test('static catalogue opens without backend requests or a broken host sign-in',async()=>{
 const calls=[],app={innerHTML:'',querySelectorAll:()=>[]};
 const sandbox={URLSearchParams,Intl,URL,console,location:{search:''},setTimeout,clearTimeout,document:{querySelector:q=>q==='#app'?app:null,querySelectorAll:()=>[],addEventListener(){}},addEventListener(){},fetch:async url=>{calls.push(url);assert.equal(url,'./menu.json');return {ok:true,json:async()=>JSON.parse(read('lib/menu.json'))};},setInterval(){assert.fail('Unconfigured backend must not be polled');}};
 sandbox.window=sandbox;vm.createContext(sandbox);
 for(const f of ['config.js','copy-review.js','app.js'])vm.runInContext(read('web/'+f),sandbox,{filename:f});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,['./menu.json']);
 assert.ok(app.innerHTML.includes('Femme Soule'));
 assert.ok(app.innerHTML.includes('Berry Blackout'));
 assert.ok(!app.innerHTML.includes('signin-with-chatgpt'));
 assert.ok(!app.innerHTML.includes('notice danger'));
 assert.ok(!app.innerHTML.includes('Я ведущий'));
});
