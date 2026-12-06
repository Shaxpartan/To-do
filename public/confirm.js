(()=>{
"use strict";
const dialog=document.getElementById("todoConfirmDialog"), titleEl=document.getElementById("todoConfirmTitle"),
  messageEl=document.getElementById("todoConfirmMessage"), cancel=document.getElementById("todoConfirmCancel"),
  accept=document.getElementById("todoConfirmAccept");
let pending=null;
function settle(answer){
  const request=pending;
  if(!request)return;
  pending=null;
  if(dialog.open)dialog.close();
  const {origin,owner,resolve}=request;
  if(origin?.isConnected&&(!owner||owner.open)&&origin.getClientRects().length)origin.focus({preventScroll:true});
  resolve(answer&&(!owner||owner.open));
}
window.todoConfirm=({title="Confirm action",message="",confirmLabel="Continue",danger=false}={})=>{
  if(pending||typeof dialog.showModal!=="function")return Promise.resolve(false);
  return new Promise(resolve=>{
    const origin=document.activeElement,owner=origin?.closest("dialog[open]");
    titleEl.textContent=title;messageEl.textContent=message;accept.textContent=confirmLabel;
    accept.classList.toggle("is-danger",danger===true);
    pending={origin,owner,resolve};
    try{dialog.showModal();cancel.focus({preventScroll:true})}
    catch{settle(false)}
  });
};
cancel.addEventListener("click",()=>settle(false));
accept.addEventListener("click",()=>settle(true));
dialog.addEventListener("cancel",e=>{e.preventDefault();settle(false)});
dialog.addEventListener("close",()=>{if(!dialog.open)settle(false)});
})();
