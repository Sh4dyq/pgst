import {readFile} from 'node:fs/promises';
const read=async n=>JSON.parse(await readFile(new URL('../lib/'+n,import.meta.url),'utf8'));
export function classifyFlavors(menu,{removed,move}){
 const drinks=menu.drinks.map(d=>d.category===removed&&Object.hasOwn(move,d.id)?{...d,category:move[d.id]}:d);
 return {...menu,drinks,categories:menu.categories.filter(c=>c!==removed||drinks.some(d=>d.category===removed))};
}
export async function readFlavorRules(){return read('presets/flavor-categories.json');}
export async function readMenuPreset(){return read('presets/audited-menu.json');}
