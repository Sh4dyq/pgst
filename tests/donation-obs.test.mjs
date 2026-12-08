import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import vm from 'node:vm';
const boot=()=>{const c=vm.createContext({window:{},document:{getElementById:()=>null}});vm.runInContext(file(new URL('../web/tavern/donation-obs.js',import.meta.url),'utf8'),c);return c.window.PandemoniumDonationObs.buildQueue;};
const canon=value=>JSON.parse(JSON.stringify(value));
test('donation overlay keeps only four ordered cards and includes public nicks without exposing amounts or other payment data',()=>{
 const build=boot(),current={id:'a',source:'donation',serving:'shot',recipeSnapshot:{name:'Frozen recipe',color:'#abcdef'},donor:'PRIVATE',amount:900};
 const wait=Array.from({length:5},(_,i)=>({id:String(i),source:'donation',drinkId:'a',serving:'low',donor:'PRIVATE',amount:900}));
 const state={admin:true,catalog:{retired:[{id:'a',name:'Old menu recipe',color:'#c03355'}]},donationActive:current,donationQueue:[current,...wait],queue:[{source:'vote',recipeSnapshot:{name:'Vote'}}]};
 const model=canon(build(state));
 assert.deepEqual(model.items[0],{name:'Frozen recipe',type:'shot',color:'#abcdef',active:true,donor:'PRIVATE'});
 assert.equal(model.items[1].name,'Old menu recipe');assert.equal(model.items.length,4);assert.equal(model.overflow,2);
 assert.doesNotMatch(JSON.stringify(model),/amount|Vote|900/);
 assert.deepEqual(canon(build({...state,admin:false})),{items:[],overflow:0});
 assert.deepEqual(canon(build({admin:true,donationQueue:[{source:'vote'}]})),{items:[],overflow:0});
});
test('live widget starts hidden and no credential is accepted through URL',()=>{
 const html=file(new URL('../web/donation-obs.html',import.meta.url),'utf8');
 const js=file(new URL('../web/tavern/donation-obs.js',import.meta.url),'utf8');
 assert.match(html,/id="donation-widget"[^>]+hidden/);
 assert.match(html,/id="donation-login" hidden/);
 assert.doesNotMatch(html,/<input[^>]* name=/);
 assert.doesNotMatch(js,/mutate\(|innerHTML|params\.get\(['"](token|password)/);
});

test('public nick is optional and receives a bounded, single-line label',()=>{
 const build=boot(),o={source:'donation',recipeSnapshot:{name:'Example'}};
 const queue=donor=>build({admin:true,donationQueue:[{...o,donor}]}).items[0];
 assert.equal(queue(' \t ').donor,undefined);
 assert.equal(queue(' A\nB\u202e  ').donor,'A B');
 assert.equal(queue('a'.repeat(80)).donor.length,60);
});
