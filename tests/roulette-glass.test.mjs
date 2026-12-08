import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const web=new URL('../web/',import.meta.url);
test('roulette uses each catalog silhouette, fill mask and matching unique glass bottom',()=>{
 const cx={URL,Image:class {},document:{currentScript:{src:'https://local.invalid/roulette-scene/drum.js'}}};
 vm.runInNewContext(read(new URL('roulette-scene/model.js',web),'utf8'),cx);
 vm.runInNewContext(read(new URL('roulette-scene/drum.js',web),'utf8'),cx);
 const hashes=new Set();
 for(const type of ['shot','low','highball','goblet']){
  const layers=cx.PandemoniumDrumRenderer.drinkLayers(type,'#9b154e');
  assert.equal(layers.type,type);
  assert.equal(layers.color,'#9b154e');
  assert.match(layers.face,new RegExp('/tavern/catalog-glass/'+type+'-art\\.webp$'));
  assert.match(layers.fill,new RegExp('/tavern/catalog-glass/'+type+'-fill\\.webp$'));
  for(const src of [layers.face,layers.fill,layers.bottom])assert.ok(read(new URL(new URL(src).pathname.slice(1),web)).length>0);
  assert.match(layers.bottom,new RegExp('/sprites/base-'+type+'\\.png$'));
  const png=read(new URL(new URL(layers.bottom).pathname.slice(1),web));
  assert.equal(png.toString('ascii',12,16),'IHDR');
  assert.equal(png[25],6,'full alpha for '+type);
  hashes.add(createHash('sha256').update(png).digest('hex'));
 }
 assert.equal(hashes.size,4);
 assert.equal(cx.PandemoniumDrumRenderer.drinkLayers('unknown','bad-color').type,'shot');
});

