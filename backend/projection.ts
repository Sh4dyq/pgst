export function viewerProjection(state:State,menu:Menu) {
  const active=state.history.filter(entry=>!entry.undone);
  const summary={portions:active.reduce((sum,entry)=>sum+entry.quantity,0),volume:active.reduce((sum,entry)=>sum+drinkById(menu,entry.drinkId).volume*entry.quantity,0)};
  // Keep reads small. Viewers do not receive the full log, donor ledger or voter IDs.
  return {...publicState(state,menu,'',false),history:[],donations:[],summary};
}
