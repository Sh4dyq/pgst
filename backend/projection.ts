export function viewerProjection(state:State,menu:Menu){return publicState(state,menu,'',false);}

export function actCatalog(state:State,preset:Menu,action:any,ctx:{actor:string;admin:boolean;id:string;now:string}):State{
 if(!ctx.admin||!state.menuCatalog)throw Error('Catalog editing requires host access');
 if(state.processed?.includes(ctx.id))return state;
 if(action.expectedRevision!==state.menuCatalog.revision)throw Error('Catalog changed in another tab; reload before saving');
 const next=structuredClone(state),c=next.menuCatalog!;
 if(action.type==='saveCatalogDraft')c.draft=checkedCatalog(action.catalog,c.published);
 else if(action.type==='restoreCatalogPreset')c.draft=checkedCatalog(presetDraft(preset,c.published),c.published);
 else if(action.type==='publishCatalog'){
  if(!c.draft)throw Error('Save a draft before publishing');
  c.published={...checkedCatalog(c.draft,c.published),version:'catalog-'+(c.revision+1)};c.draft=null;
 }else throw Error('Unknown catalog action');
 c.revision++;
 let result=next;
 if(action.type==='publishCatalog'){const menu=activeCatalog(next,preset);result=normalizeState(next,menu);assertCatalogTurnMinimum(result,menu);ensurePromotion(result,menu);}
 result.processed=[...result.processed.slice(-999),ctx.id];return result;
}
