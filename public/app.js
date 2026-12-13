(()=>{"use strict";if(window.__overspillAppInitialized||window.todoInviteRedirecting)return;window.__overspillAppInitialized=true;

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const color=c=>/^#[0-9a-f]{6}$/i.test(c||"")?c:"#7976ed";
const id=()=>crypto.randomUUID(), dateKey=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"), today=()=>dateKey(new Date());
const initials=n=>String(n||"?").slice(0,2).toUpperCase(), done=t=>t.status==="Done";
// The last team is only a browser preference; the state API still checks membership.
const spaceCookie="todo_last_space",spaceHandoffKey="todo-space";
const validSpace=sid=>typeof sid==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(sid);
function savedSpace(){
  try{
    const value=document.cookie.split(";").map(part=>part.trim()).find(part=>part.startsWith(spaceCookie+"="))?.slice(spaceCookie.length+1);
    if(validSpace(value))return value;
  }catch{}
  return null;
}
function initialSpace(){
  // Invite joins and team deletion pass an explicit one-time destination.
  try{const value=sessionStorage.getItem(spaceHandoffKey);if(validSpace(value))return value}catch{}
  return savedSpace();
}
function rememberSpace(sid){
  if(!validSpace(sid))return;
  try{document.cookie=spaceCookie+"="+sid+"; Path=/; Max-Age=15552000; SameSite=Lax; Secure"}catch{}
}
let state=null,user="",members=[],view="all",editing=null,projectEditing=null,busy=false,loading=false,drag=null,switching=false,activeSpace=initialSpace();
const writable=()=>!switching&&!!state&&state.role!=="viewer";
const tasks=()=>state?.data.tasks||[],projects=()=>state?.data.projects||[];
let renderProjects=null,renderChildren=null;
const projectFor=t=>renderProjects?renderProjects.get(t.project):projects().find(p=>p.id===t.project);
function groupedBy(list,key){const groups=new Map();for(const item of list){const k=item[key];if(!groups.has(k))groups.set(k,[]);groups.get(k).push(item)}return groups}
const childrenOf=(parentId,list=tasks())=>renderChildren&&list===tasks()?(renderChildren.get(parentId)||[]):list.filter(t=>t.parentId===parentId);
function descendants(parentId,list=tasks()){const seen=new Set([parentId]),out=[];function walk(id){for(const t of childrenOf(id,list))if(!seen.has(t.id)){seen.add(t.id);out.push(t);walk(t.id)}}walk(parentId);return out}
let subtaskParent=null,composerProject=null,inboxTaskId=null;
function taskTree(list){const ids=new Set(list.map(t=>t.id)),seen=new Set(),byParent=groupedBy(list,"parentId");function branch(t,level=0){if(seen.has(t.id))return "";seen.add(t.id);const kids=(byParent.get(t.id)||[]).filter(x=>!seen.has(x.id));return '<div class="task-thread">'+row(t)+(kids.length?'<div class="thread-children">'+kids.map(c=>branch(c,level+1)).join("")+'</div>':"")+'</div>'}let html=list.filter(t=>!t.parentId||!ids.has(t.parentId)).map(t=>branch(t)).join("");for(const t of list)if(!seen.has(t.id))html+=branch(t);return html}

function assignees(t){return Array.isArray(t?.assignees)?[...new Set(t.assignees.filter(n=>typeof n==="string"&&n))]:t?.assignee?[t.assignee]:[]}
function chosenAssignees(f){return [...f.querySelectorAll('input[name="assignees"]:checked')].map(el=>el.value)}
let openAssignee=null;
const popoverOpen=el=>typeof el.showPopover==="function"&&el.matches(":popover-open");
function updateAssigneeSummary(f){const names=chosenAssignees(f);f.querySelector(".assignee-summary").textContent=names.length===0?"Unassigned":names.length===1?names[0]:names.length+" selected";f.querySelector(".assignee-count").textContent=names.length+" selected"}
function filterAssignees(picker){const q=picker.querySelector(".assignee-search").value.trim().toLowerCase();let visible=0;for(const row of picker.querySelectorAll(".assignee-option")){row.hidden=!row.dataset.name.toLowerCase().includes(q);if(!row.hidden)visible++}picker.querySelector(".assignee-empty").hidden=visible!==0;picker.querySelector(".assignee-options").scrollTop=0}
function placeAssigneeMenu(){const p=openAssignee;if(!p)return;const b=p.querySelector(".assignee-trigger"),menu=p.querySelector(".assignee-menu");if(!b.getClientRects().length){closeAssigneeMenu();return}
 const r=b.getBoundingClientRect(),v=window.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,w=v?.width||innerWidth,h=v?.height||innerHeight,edge=10,gap=6;
 const width=Math.min(300,w-edge*2),height=Math.min(340,Math.max(100,h-edge*2)),below=top+h-r.bottom-edge-gap,above=r.top-top-edge-gap;
 const maxHeight=Math.min(height,Math.max(above,below)>=140?Math.max(above,below):h-edge*2);
 menu.style.width=width+"px";menu.style.maxHeight=maxHeight+"px";menu.style.left=Math.max(left+edge,Math.min(r.left,left+w-edge-width))+"px";
 const actual=menu.getBoundingClientRect().height,y=below>=actual||below>=above?r.bottom+gap:r.top-gap-actual;
 menu.style.top=Math.max(top+edge,Math.min(y,top+h-edge-actual))+"px";
}
function closeAssigneeMenu(focus=false){const p=openAssignee;if(!p)return;openAssignee=null;const menu=p.querySelector(".assignee-menu"),b=p.querySelector(".assignee-trigger");if(popoverOpen(menu))menu.hidePopover();menu.hidden=true;b.setAttribute("aria-expanded","false");if(focus&&b.getClientRects().length)b.focus({preventScroll:true})}
function showAssigneeMenu(picker,keyboard=false){if(openAssignee===picker){closeAssigneeMenu(true);return}closeAssigneeMenu();const menu=picker.querySelector(".assignee-menu"),b=picker.querySelector(".assignee-trigger");picker.querySelector(".assignee-search").value="";filterAssignees(picker);openAssignee=picker;menu.hidden=false;b.setAttribute("aria-expanded","true");if(typeof menu.showPopover==="function")menu.showPopover();placeAssigneeMenu();if(keyboard)picker.querySelector(".assignee-search").focus({preventScroll:true})}
function setupAssignees(f,names){
 const picker=f.querySelector(".assignee-picker"),list=picker.querySelector(".assignee-options");if(openAssignee===picker)closeAssigneeMenu();list.replaceChildren();
 for(const name of [...new Set([...members,...names])]){
  const label=document.createElement("label"),input=document.createElement("input"),text=document.createElement("span");
  label.className="assignee-option";label.dataset.name=name;input.type="checkbox";input.name="assignees";input.value=name;input.checked=names.includes(name);
  input.disabled=!writable();text.textContent=name;label.append(input,text);list.append(label);
 }
 picker.querySelector(".assignee-search").value="";filterAssignees(picker);updateAssigneeSummary(f);
}
function assignmentFields(f){const names=chosenAssignees(f);return {assignees:names,assignee:names[0]||""}}
for(const p of $$(".assignee-picker")){p.querySelector(".assignee-trigger").onclick=e=>showAssigneeMenu(p,e.detail===0);p.querySelector(".assignee-done").onclick=()=>closeAssigneeMenu(true);p.querySelector(".assignee-search").oninput=()=>{filterAssignees(p);placeAssigneeMenu()};p.querySelector(".assignee-search").addEventListener("keydown",e=>{if(e.key==="Enter")e.preventDefault()})}
document.addEventListener("change",e=>{if(e.target.matches('input[name="assignees"]'))updateAssigneeSummary(e.target.form)});
document.addEventListener("pointerdown",e=>{if(openAssignee&&!openAssignee.contains(e.target))closeAssigneeMenu()},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&openAssignee){e.preventDefault();e.stopImmediatePropagation();closeAssigneeMenu(true)}},true);
// A click on a member label inside a modal can focus the parent dialog before
// the checkbox receives its click. Only explicit outside pointer presses, Done
// and Escape dismiss the menu; transient focus changes must not dismiss it.
document.addEventListener("scroll",e=>{if(openAssignee&&!openAssignee.querySelector(".assignee-menu").contains(e.target))placeAssigneeMenu()},true);
window.addEventListener("resize",placeAssigneeMenu);window.visualViewport?.addEventListener("resize",placeAssigneeMenu);window.visualViewport?.addEventListener("scroll",placeAssigneeMenu);
$("#taskDialog").addEventListener("close",()=>{if(openAssignee?.closest("#taskDialog"))closeAssigneeMenu()});
function assigneeAvatars(t){const names=assignees(t);if(!names.length)return state?.guest?avatar("Guest"):"";return '<span class="task-assignees" aria-label="'+esc(names.join(", "))+'" title="'+esc(names.join(", "))+'">'+names.slice(0,3).map(avatar).join("")+(names.length>3?'<span class="assignee-more">+'+(names.length-3)+'</span>':"")+'</span>'}
function avatarContent(n){if(state?.guest&&n==="Guest")return esc(initials(n))+'<img class="avatar-photo" src="/guest-avatar.svg" alt="" decoding="async">';const src=state?.data?.avatars?.[n];return esc(initials(n))+(typeof src==="string"&&(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)||/^\/api\/avatar\?(?:spaceId=[a-f0-9-]{36}&)?accountId=[a-f0-9-]{36}&v=[a-f0-9-]{36}$/.test(src))?'<img class="avatar-photo" src="'+esc(src)+'" alt="" decoding="async">':"")}
const avatar=n=>'<span class="avatar" title="'+esc(n)+'">'+avatarContent(n)+'</span>';
document.addEventListener("error",e=>{if(e.target?.classList?.contains("avatar-photo"))e.target.remove()},true);
function options(items,value,placeholder){return '<option value="">'+esc(placeholder)+'</option>'+items.map(i=>{const k=typeof i==="string"?i:i.id,label=typeof i==="string"?i:i.name;return '<option value="'+esc(k)+'" '+(k===value?"selected":"")+'>'+esc(label)+'</option>'}).join("")}
async function api(path,method="GET",data,spaceId=activeSpace,knownVersion=null){if(state?.guest)throw Error("Guest data stays on this device.");const params=new URLSearchParams();if(path==="state"){if(spaceId)params.set("spaceId",spaceId);if(method==="GET"&&knownVersion)params.set("knownVersion",knownVersion)}const query=params.toString(),target="/api/"+path+(query?"?"+query:"");const r=await fetch(target,{method,credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(15000),headers:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data)});let out;try{out=await r.json()}catch{throw Error("Server response unavailable. Try again.")}if(!r.ok){const e=Error(out.error||"Request failed");e.status=r.status;throw e}return out}
// Guest work never enters the signed-in state loader or the workspace API.
const guestKey="overspill-todo-guest-v1",guestModeKey="overspill-todo-guest-active";
const guestPalette=[
  {name:"First Flight",description:"A few small steps to get started with Todo.",old:["#64748b","#c95462"],color:"#89aa28"},
  {name:"Weekend Reset",description:"A sample project for making time for what matters.",old:["#4f7c73","#438961"],color:"#d65a9c"}
];
const emptyGuest=()=>({revision:0,data:{workspaces:[{id:"guest",name:"Guest workspace"}],projects:[],tasks:[],activity:[]}});
function readGuest(){
  const raw=localStorage.getItem(guestKey);
  if(raw===null)return emptyGuest();
  const parsed=JSON.parse(raw);
  if(!Number.isSafeInteger(parsed.revision)||!["workspaces","projects","tasks","activity"].every(k=>Array.isArray(parsed.data?.[k])))throw Error("Couldn't read the guest workspace. Your browser data was not changed.");
  // Update only unchanged starter colors. User-selected colors remain yours.
  for(const project of parsed.data.projects){
    const palette=guestPalette.find(x=>x.name===project.name&&x.description===project.description&&x.old.includes(project.color));
    if(palette)project.color=palette.color;
  }
  return parsed;
}
function guestActive(){try{return localStorage.getItem(guestModeKey)==="1"}catch{return false}}
function setGuestMode(on){if(on)localStorage.setItem(guestModeKey,"1");else try{localStorage.removeItem(guestModeKey)}catch{}}
function createGuestWorkspace(){
  const local=emptyGuest(),created=new Date().toISOString();
  const project={id:id(),workspace:local.data.workspaces[0].id,name:guestPalette[0].name,description:guestPalette[0].description,color:guestPalette[0].color};
  const weekend={id:id(),workspace:project.workspace,name:guestPalette[1].name,description:guestPalette[1].description,color:guestPalette[1].color};
  local.data.projects.push(project,weekend);
  const task=(title,status="To do",parentId=null,projectId=project.id)=>({
    id:id(),title,status,parentId,description:"",project:projectId,assignee:"",priority:"Medium",
    due:"",labels:"",checklist:[],comments:[],created
  });
  const first=task("Add your first task","Done"),organize=task("Make First Flight yours");
  const plan=task("Plan a slow Saturday","Done",null,weekend.id);
  local.data.tasks=[
    task("Open Todo by Overspill","Done"),
    first,
    organize,
    task("Choose Add task and give it a name","Done",first.id),
    task("Check it off when it’s done","Done",first.id),
    task("Open First Flight and rename the project","To do",organize.id),
    task("Pick a project color you like","To do",organize.id),
    plan,
    task("Clear out one small space","To do",null,weekend.id),
    task("Pick a place for coffee","Done",plan.id,weekend.id)
  ];
  localStorage.setItem(guestKey,JSON.stringify(local));
  return local;
}
function openGuest(firstEntry=false){
  try{
    const local=firstEntry&&localStorage.getItem(guestKey)===null?createGuestWorkspace():readGuest();
    setGuestMode(true);
    state={...local,guest:true,personal:true,role:"owner",spaceId:"guest",spaceName:"Guest workspace",user:"Guest",members:["Guest"]};
    user="Guest";members=["Guest"];view="all";
    $("#login").classList.add("hidden");$("#app").classList.remove("hidden");$("#app").classList.add("guest-mode");
    $("#guestMeta").classList.remove("hidden");finishBoot();setSync("Saved on this device");render();
    return true;
  }catch(e){$("#loginError").textContent=e instanceof SyntaxError?"The guest workspace couldn't be read. Your browser data was not changed.":e.message||"Guest mode needs browser storage.";return false}
}
function guestSignIn(){
  setGuestMode(false);state=null;activeSpace=null;$("#app").classList.add("hidden");$("#app").classList.remove("guest-mode");
  $("#guestMeta").classList.add("hidden");$("#login").classList.remove("hidden");$("#sidebar").classList.remove("open");
  window.startVerification?.();$("#username").focus();window.todoReminders?.render(null);
}
window.addEventListener("storage",e=>{
  if(e.key!==guestKey||!state?.guest||busy||document.querySelector("dialog[open]"))return;
  try{const latest=readGuest();state={...state,...latest};render()}catch{}
});
function setSync(label){const el=$("#sync");el.dataset.status=["Synced","Saved","Saved on this device"].includes(label)?"synced":["Syncing","Saving…"].includes(label)?"syncing":"error";
 const desc=label==="Saved on this device"?"Saved on this device only. Sign in to sync across devices.":label==="Synced"||label==="Saved"?"All changes saved. Todo syncs automatically.":label==="Syncing"?"Checking for changes…":label==="Saving…"?"Saving your changes…":label==="Not saved"?"Your last change was not saved. Try it again.":label==="Connection unavailable"?"Cannot reach Todo. Use Retry sync when you’re back online.":label;
 $("#syncTip").textContent=desc;el.setAttribute("aria-label","Sync status: "+label);
}
const syncButton=$("#sync");syncButton.onclick=()=>syncButton.classList.toggle("tip-open");
document.addEventListener("pointerdown",e=>{if(!syncButton.contains(e.target))syncButton.classList.remove("tip-open")});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){syncButton.classList.remove("tip-open");if(document.activeElement===syncButton)syncButton.blur()}});
syncButton.addEventListener("blur",()=>syncButton.classList.remove("tip-open"));
let bootPending=true;
const bootSkeleton=$("#workspaceLoading .workspace-skeleton").cloneNode(true);
bootSkeleton.classList.add("boot-skeleton");
$("#appBootRetry").before(bootSkeleton);
const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
function revealWorkspace(){
  if(reducedMotion.matches)return;
  for(const [i,el] of [$("#title"),$("#subtitle")].filter(el=>el.textContent).entries()){
    el.getAnimations().filter(animation=>animation.id==="todo-heading").forEach(animation=>animation.cancel());
    const animation=el.animate([{opacity:.48,translate:"0 3px"},{opacity:1,translate:"0 0"}],
      {duration:205,delay:i*30,easing:"cubic-bezier(.16,1,.3,1)"});
    animation.id="todo-heading";
  }
}
function setupMobileDrawer(){
  const app=$("#app"),sidebar=$("#sidebar"),menu=$("#menu"),backdrop=$("#navBackdrop");
  const mobile=matchMedia("(max-width: 700px)");
  const focusables=()=>[...sidebar.querySelectorAll('button:not(:disabled),a[href],select:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility==="visible");
  let gesture=null, suppressClickUntil=0, previousOpen=false;
  menu.setAttribute("aria-controls",sidebar.id);
  function sync(){
    const open=mobile.matches?sidebar.classList.contains("open"):!app.classList.contains("sidebar-collapsed");
    menu.setAttribute("aria-expanded",String(open));
    menu.setAttribute("aria-label",open?"Hide sidebar":"Show sidebar");
    sidebar.setAttribute("aria-hidden",String(!open));
    if(mobile.matches){
      if(open&&!previousOpen&&!$("dialog[open]")){sidebar.inert=false;sidebar.querySelector("#collapseSidebar").focus({preventScroll:true})}
      if(!open&&previousOpen&&sidebar.contains(document.activeElement)&&!$("dialog[open]"))menu.focus({preventScroll:true});
    }
    sidebar.inert=!open||switching;
    previousOpen=mobile.matches&&open;
  }
  const observation=new MutationObserver(sync);
  observation.observe(sidebar,{attributeFilter:["class"]});
  observation.observe(app,{attributeFilter:["class"]});
  const cleanup=()=>{
    gesture=null;app.classList.remove("drawer-dragging");
    sidebar.style.removeProperty("--drawer-x");backdrop.style.removeProperty("--drawer-opacity");
  };
  mobile.addEventListener("change",()=>{cleanup();sidebar.classList.remove("open");sync()});
  sync();
  document.addEventListener("keydown",e=>{
    if(e.key!=="Tab"||!mobile.matches||!sidebar.classList.contains("open")||$("dialog[open]"))return;
    const nodes=focusables(),first=nodes[0],last=nodes.at(-1);
    if(!first)return;
    if(!sidebar.contains(document.activeElement)||(!e.shiftKey&&document.activeElement===last)||(e.shiftKey&&document.activeElement===first)){
      e.preventDefault();(e.shiftKey?last:first).focus({preventScroll:true});
    }
  });
  document.addEventListener("touchstart",e=>{
    suppressClickUntil=0;
    if(gesture)cleanup();
    if(!mobile.matches||!state||switching||drag||$("dialog[open]")||e.touches.length!==1)return;
    const t=e.touches[0], target=e.target;
    const open=sidebar.classList.contains("open");
    if(target.closest("input,select,textarea,label,[contenteditable],[data-drag-task],[role=slider],[data-horizontal-scroll]")||getSelection()?.type==="Range")return;
    if(open&&!sidebar.contains(target)&&target!==backdrop)return;
    // The outermost strip belongs to Android/iOS back gestures, not Todo.
    if(!open&&(t.clientX<17||!app.contains(target)))return;
    gesture={id:t.identifier,x:t.clientX,y:t.clientY,start:performance.now(),open,width:sidebar.getBoundingClientRect().width,locked:false};
  },{passive:true});
  document.addEventListener("touchmove",e=>{
    if(!gesture)return;
    if(e.touches.length!==1||$("dialog[open]")||drag){cleanup();return}
    const t=e.touches[0],g=gesture;
    if(t.identifier!==g.id){cleanup();return}
    const dx=t.clientX-g.x,dy=t.clientY-g.y;
    if(!g.locked){
      if(Math.abs(dy)>9&&Math.abs(dy)>=Math.abs(dx)*.75){cleanup();return}
      if(Math.abs(dx)<10||Math.abs(dx)<Math.abs(dy)*1.4)return;
      if((g.open?dx>0:dx<0)){cleanup();return}
      g.locked=true;
    }
    if(e.cancelable)e.preventDefault();
    if(reducedMotion.matches)return;
    const position=Math.max(-g.width,Math.min(0,(g.open?0:-g.width)+dx));
    app.classList.add("drawer-dragging");
    sidebar.style.setProperty("--drawer-x",position+"px");
    backdrop.style.setProperty("--drawer-opacity",String((g.width+position)/g.width));
  },{passive:false});
  document.addEventListener("touchend",e=>{
    if(!gesture)return;
    const g=gesture,t=[...e.changedTouches].find(t=>t.identifier===g.id);
    if(t&&g.locked){
      const distance=(t.clientX-g.x)*(g.open?-1:1);
      const room=g.open?g.x:document.documentElement.clientWidth-g.x;
      const threshold=Math.min(g.width*.27,Math.max(24,room*.6));
      if(distance>=threshold||(distance>=Math.min(38,threshold)&&distance/Math.max(1,performance.now()-g.start)>.35))sidebar.classList.toggle("open",!g.open);
      suppressClickUntil=performance.now()+350;
    }
    cleanup();
  },{passive:true});
  document.addEventListener("touchcancel",cleanup,{passive:true});
  document.addEventListener("click",e=>{if((e.pointerType==="touch"||e.sourceCapabilities?.firesTouchEvents)&&performance.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation()}},true);
}
setupMobileDrawer();

function finishBoot(){bootPending=false;$("#appBoot").classList.add("hidden")}
function bootStatus(failed){
  $("#appBootTitle").textContent=failed?"Couldn’t open Todo":"Opening Todo";
  $("#appBootStatus").textContent=failed?"Check your connection and try again.":"Checking your session…";
  $("#appBootSpinner").classList.toggle("hidden",failed);
  bootSkeleton.hidden=failed;
  $("#appBootRetry").classList.toggle("hidden",!failed);
}
$("#appBootRetry").onclick=()=>{if(!loading){bootStatus(false);load()}};
function message(text=""){ $("#notice").textContent=text;const d=$("dialog[open] .dialog-error");if(d)d.textContent=text }
let syncFailures=0,nextSyncAt=0;
function resetSyncBackoff(){syncFailures=0;nextSyncAt=0}
function applyState(next,selected=false){
  resetSyncBackoff();
  const previous=state?.spaceId;
  const reveal=bootPending||previous!==next.spaceId;
  const remembered=savedSpace();
  state=next;activeSpace=next.spaceId||null;
  // Syncing an older, open tab must not overwrite a selection made in another tab.
  if(activeSpace!==remembered&&(selected||!previous||previous!==activeSpace&&previous===remembered))rememberSpace(activeSpace);
  if(!previous)try{sessionStorage.removeItem(spaceHandoffKey)}catch{}
  user=next.user;members=next.members||[];
  $("#login").classList.add("hidden");$("#app").classList.remove("hidden");$("#loginError").textContent="";
  finishBoot();setSync("Synced");render();if(reveal)revealWorkspace();
}
function applyAuthFailure(e){
  if(e.status!==428&&e.status!==401)return false;
  closeAssigneeMenu();
  finishBoot();state=null;$("#app").classList.add("hidden");
  if(e.status===428){$("#login").classList.add("hidden");window.todoAccount?.setup(true)}
  else{$("#login").classList.remove("hidden");window.startVerification?.();window.todoAccount?.offerInvitation()}
  return true;
}
async function load(silent=false){
  if(state?.guest||busy||loading||drag||silent&&(openAssignee||Date.now()<nextSyncAt))return;
  loading=true;if(!silent)setSync("Syncing");
  const knownVersion=silent&&typeof state?.syncVersion==="string"&&/^[a-f0-9]{64}$/.test(state.syncVersion)?state.syncVersion:null;
  try{
    let next;
    try{next=await api("state","GET",undefined,activeSpace,knownVersion)}
    catch(e){
      if(state?.guest)return;
      if(activeSpace&&(e.status===403||e.status===404)){
        next=await api("state","GET",undefined,null);
      }else throw e;
    }
    if(state?.guest)return;
    if(busy||drag||silent&&openAssignee)return;
    if(next?.unchanged===true){
      if(knownVersion&&state?.syncVersion===knownVersion&&next.syncVersion===knownVersion&&next.spaceId===state.spaceId&&next.revision===state.revision){
        resetSyncBackoff();setSync("Synced");return;
      }
      // Never replace the cached workspace with a revision-only response.
      next=await api("state");
      if(state?.guest||busy||drag||silent&&openAssignee)return;
    }
    if(!next?.data||!Number.isSafeInteger(next.revision))throw Error("Unexpected workspace response.");
    if(state&&state.spaceId===next.spaceId&&next.revision<state.revision){resetSyncBackoff();setSync("Synced");return}
    applyState(next);
  }catch(e){
    if(state?.guest||applyAuthFailure(e))return;
    syncFailures=Math.min(syncFailures+1,4);nextSyncAt=Date.now()+Math.min(60000,10000*2**syncFailures);
    if(bootPending)bootStatus(true);
    else if(!silent)message(e.message);
    setSync("Connection unavailable");
  }finally{loading=false}
}
function setWorkspaceLoading(visible){
  const panel=$("#workspaceLoading");
  $("#app").classList.toggle("switching-workspace",visible);panel.classList.toggle("hidden",!visible);
  for(const el of [$("#sidebar"),$("#app main > header"),$("#app .page")])el.inert=visible;
  if(visible)panel.focus({preventScroll:true});
}
async function switchSpace(sid){
  if(state?.guest||busy||loading||drag)return false;
  if(!sid||sid===activeSpace)return true;
  switching=loading=true;
  for(const d of document.querySelectorAll("dialog[open]"))d.close();
  $("#sidebar").classList.remove("open");
  setWorkspaceLoading(true);
  try{
    const next=await api("state","GET",undefined,sid);
    if(next.spaceId!==sid)throw Error("That workspace is unavailable.");
    hideComposer();view="all";inboxTaskId=null;
    $("#search").value="";$("#personFilter").value="";$("#searchPanel").classList.add("hidden");
    message();switching=false;applyState(next,true);
    requestAnimationFrame(()=>{if(!switching&&state===next)$("#title").focus({preventScroll:true})});
    return true;
  }catch(e){
    if(!applyAuthFailure(e)&&state){
      const text=e.status===403||e.status===404?"You don’t have access to that workspace.":"Couldn’t open that workspace. Try again.";
      message(text);
      requestAnimationFrame(()=>{if(!switching&&state)$("#title").focus({preventScroll:true})});
    }
    return false;
  }finally{switching=loading=false;setWorkspaceLoading(false)}
}
window.todoApp={getState:()=>state,getView:()=>view,refresh:()=>load(),switchSpace,openInbox,openAllTasks,openReminderTask};
$("#guestOpen").onclick=()=>openGuest(true);
$("#guestSignIn").onclick=guestSignIn;
// Rebase non-overlapping edits on the newest shared revision, rather than replacing it.
function equalData(a,b){if(a===b)return true;if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;const ka=Object.keys(a),kb=Object.keys(b);return ka.length===kb.length&&ka.every(k=>Object.hasOwn(b,k)&&equalData(a[k],b[k]))}
function placeProject(list,{moveProjectId,anchorId,after}){
  const from=list.findIndex(p=>p.id===moveProjectId),anchor=list.findIndex(p=>p.id===anchorId);
  if(from<0||anchor<0||from===anchor)return false;
  const [project]=list.splice(from,1);
  list.splice(list.findIndex(p=>p.id===anchorId)+Number(after),0,project);
  return true;
}
function mergeWorkspace(base,local,remote,activity,orderIntent){
  const output=structuredClone(remote);
  const conflict=()=>{throw Error("Another teammate changed the same item. Your edit was not saved; refresh and try again.")};
  for(const key of ["workspaces","projects","tasks"]){
    const before=new Map(base[key].map(x=>[x.id,x])),after=new Map(local[key].map(x=>[x.id,x])),latest=new Map(remote[key].map(x=>[x.id,x]));
    const changed=new Map(),added=[];
    for(const [id,old] of before){
      const next=after.get(id),current=latest.get(id);
      if(!next){if(current&&!equalData(old,current))conflict();if(current)changed.set(id,null);continue}
      if(equalData(old,next))continue;
      if(!current)conflict();
      const merged=structuredClone(current);
      for(const field of new Set([...Object.keys(old),...Object.keys(next)])){
        if(equalData(old[field],next[field]))continue;
        if(!equalData(old[field],current[field])&&!equalData(next[field],current[field])){
          // Comments are append-only; allow both teammates to add one.
          if(field==="comments"&&Array.isArray(old[field])&&Array.isArray(next[field])&&Array.isArray(current[field])&&equalData(next[field].slice(0,old[field].length),old[field])&&equalData(current[field].slice(0,old[field].length),old[field])){merged[field]=[...current[field],...next[field].slice(old[field].length)];continue}
          conflict();
        }
        if(Object.hasOwn(next,field))merged[field]=structuredClone(next[field]);else delete merged[field];
      }
      changed.set(id,merged);
    }
    for(const item of local[key])if(!before.has(item.id)){if(latest.has(item.id)){if(!equalData(item,latest.get(item.id)))conflict()}else added.push(structuredClone(item))}
    const retained=remote[key].map(x=>changed.has(x.id)?changed.get(x.id):x).filter(Boolean);output[key]=key==="tasks"?[...added.filter(t=>!t.parentId),...retained,...added.filter(t=>t.parentId)]:[...added,...retained];
  }
  if(orderIntent?.moveProjectId){
    if(!placeProject(output.projects,orderIntent))conflict();
  }else if(orderIntent){
    const {taskId,projectId,anchorId,after,parentId=null}=orderIntent,at=output.tasks.findIndex(t=>t.id===taskId);
    if(at<0||(output.tasks[at].parentId||null)!==parentId)conflict();
    const [task]=output.tasks.splice(at,1);
    let target=anchorId?output.tasks.findIndex(t=>t.id===anchorId&&(t.project||"")===projectId&&(t.parentId||null)===parentId):-1;
    if(anchorId&&target<0)conflict();
    if(target>=0){if(after)target++}else{for(let j=output.tasks.length-1;j>=0;j--){if((output.tasks[j].project||"")===projectId&&(output.tasks[j].parentId||null)===parentId){target=j+1;break}}if(target<0)target=output.tasks.length}
    output.tasks.splice(target,0,task);
  }
  const known=new Set(output.projects.map(p=>p.id));if(output.tasks.some(t=>t.project&&!known.has(t.project)))conflict();const allTasks=new Map(output.tasks.map(t=>[t.id,t]));for(const t of output.tasks){if(t.parentId){const parent=allTasks.get(t.parentId);if(!parent||parent.project!==t.project)conflict()}}
  output.activity=[activity,...remote.activity.filter(a=>a.id!==activity.id)].slice(0,300);
  return output;
}
async function change(fn,description,orderIntent=null){
  if(!writable()||busy)return false;
  busy=true;message();setSync("Saving…");
  try{
    const original=state,base=structuredClone(original.data),local=structuredClone(base);
    fn(local);
    const activity={id:id(),user,message:description,time:new Date().toISOString(),workspace:local.workspaces[0]?.id||"w1"};
    local.activity=[activity,...local.activity].slice(0,300);
    if(original.guest){
      const latest=readGuest(),data=latest.revision===original.revision?local:mergeWorkspace(base,local,latest.data,activity,orderIntent);
      const updated={revision:latest.revision+1,data};
      try{localStorage.setItem(guestKey,JSON.stringify(updated))}catch{throw Error("This browser couldn’t save your changes. Free some storage and try again.")}
      state={...state,...updated};setSync("Saved on this device");render();return true;
    }
    let data=local,revision=original.revision;
    for(let attempt=0;attempt<4;attempt++){
      try{const result=await api("state","PUT",{revision,data});state={...state,...result};setSync("Saved");render();return true}
      catch(e){if(e.status!==409||attempt===3)throw e;const newest=await api("state");data=mergeWorkspace(base,local,newest.data,activity,orderIntent);revision=newest.revision;state=newest;}
    }
  }catch(e){message(e.status===409?"The workspace is busy. Please try again.":e.message);setSync("Not saved");render();return false}finally{busy=false}
}
const projectOrderDialog=$("#projectOrderDialog"),projectOrderList=$("#projectOrderList");
const orderIcon=dir=>'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(dir<0?'M12 19V5m-6 6 6-6 6 6':'M12 5v14m-6-6 6 6 6-6')+'"/></svg>';
function renderProjectOrder(){
  const list=projects(),available=writable()&&list.length>1;
  $("#projectOrderSidebar").classList.toggle("hidden",!available);
  $("#projectOrderAll").classList.toggle("hidden",!available||view!=="all");
  if(!projectOrderDialog.open)return;
  projectOrderList.innerHTML=list.map((p,index)=>{
    const arrow=(kind,dir,disabled)=>'<button type="button" class="icon-button" data-project-order="'+dir+'" aria-label="Move '+esc(p.name)+' '+kind+'" title="Move '+kind+'"'+(disabled?' disabled':'')+'>'+orderIcon(dir)+'</button>';
    return '<li data-order-project="'+esc(p.id)+'"><i class="project-circle" style="--project-color:'+color(p.color)+'" aria-hidden="true"></i><span>'+esc(p.name)+'</span><div>'+arrow("up",-1,index===0)+arrow("down",1,index===list.length-1)+'</div></li>';
  }).join("");
}
function openProjectOrder(){
  if(!writable()||projects().length<2||busy||loading)return;
  $("#projectOrderStatus").textContent="";projectOrderDialog.querySelector(".dialog-error").textContent="";
  projectOrderDialog.showModal();renderProjectOrder();
  projectOrderList.querySelector("button:not(:disabled)")?.focus();
}
$("#projectOrderSidebar").onclick=openProjectOrder;$("#projectOrderAll").onclick=openProjectOrder;
projectOrderList.onclick=async e=>{
  const button=e.target.closest("[data-project-order]");
  if(!button||!writable()||busy||loading)return;
  const list=projects(),projectId=button.closest("li").dataset.orderProject,dir=Number(button.dataset.projectOrder);
  const at=list.findIndex(p=>p.id===projectId),project=list[at],neighbor=list[at+dir];
  if(!project||!neighbor)return;
  $("#projectOrderStatus").textContent="Saving project order…";
  const intent={moveProjectId:projectId,anchorId:neighbor.id,after:dir>0};
  const ok=await change(data=>placeProject(data.projects,intent),"moved project "+project.name,intent);
  if(!projectOrderDialog.open)return;
  $("#projectOrderStatus").textContent=ok?project.name+" moved "+(dir<0?"up.":"down."):"";
  const entry=[...projectOrderList.children].find(el=>el.dataset.orderProject===projectId);
  (entry?.querySelector('[data-project-order="'+dir+'"]:not(:disabled)')||entry?.querySelector("button:not(:disabled)")||projectOrderDialog.querySelector("[data-close]")).focus();
};
function currentTasks(){return tasks().filter(t=>view==="all"||view==="upcoming"&&!!t.due&&t.due>today()||view==="today"&&!!t.due&&t.due<=today()||view.startsWith("p:")&&t.project===view.slice(2))}
function filtered(list){const q=$("#search").value.trim().toLowerCase(),assignee=$("#personFilter").value;return list.filter(t=>(!assignee||assignees(t).includes(assignee))&&(!q||[t.title,t.description,t.labels,projectFor(t)?.name,...assignees(t)].join(" ").toLowerCase().includes(q)))}
function row(t){const p=projectFor(t),ck=t.checklist||[],overdue=t.due&&t.due<today()&&!done(t);let meta=[];if(p&&["today","upcoming"].includes(view))meta.push('<span><i class="project-dot" style="background:'+color(p.color)+'"></i>'+esc(p.name)+'</span>');if(t.due)meta.push('<span class="'+(overdue?"late":"")+'">'+esc(t.due===today()?"Today":t.due)+'</span>');if(t.status==="In progress")meta.push('<span>In progress</span>');const kids=childrenOf(t.id);if(kids.length)meta.push('<span>'+kids.filter(done).length+'/'+kids.length+' subtasks</span>');if(ck.length)meta.push('<span>'+ck.filter(x=>x.done).length+'/'+ck.length+' checklist</span>');return '<article data-task-id="'+esc(t.id)+'" class="task '+(done(t)?"completed":"")+'">'+((["all","inbox"].includes(view)||view.startsWith("p:"))?'<button type="button" class="drag-handle" data-drag-task="'+esc(t.id)+'" aria-label="Drag to move '+esc(t.title)+'" title="Drag to reorder; arrow keys to move"><svg width="15" height="20" viewBox="0 0 15 20" fill="currentColor" aria-hidden="true"><circle cx="5" cy="5" r="1.4"/><circle cx="10" cy="5" r="1.4"/><circle cx="5" cy="10" r="1.4"/><circle cx="10" cy="10" r="1.4"/><circle cx="5" cy="15" r="1.4"/><circle cx="10" cy="15" r="1.4"/></svg></button>':"")+'<button class="check '+(done(t)?"checked":"")+(t.priority==="High"?" high":t.priority==="Low"?" low":"")+'" data-toggle="'+esc(t.id)+'" aria-label="'+(done(t)?"Reopen":"Complete")+' task">'+(done(t)?"✓":"")+'</button><div class="task-main"><button type="button" class="task-title" data-toggle="'+esc(t.id)+'" aria-label="'+(done(t)?"Reopen ":"Complete ")+esc(t.title)+'">'+esc(t.title)+'</button>'+(meta.length?'<div class="task-meta">'+meta.join("")+'</div>':"")+'</div>'+assigneeAvatars(t)+'<button class="icon-button subtask-add" data-subtask="'+esc(t.id)+'" title="Add subtask" aria-label="Add subtask to '+esc(t.title)+'">+</button><button class="icon-button row-action" data-edit="'+esc(t.id)+'" aria-label="Edit or delete '+esc(t.title)+'" title="Edit or delete">⋯</button></article>'}
function render(){if(!state)return;renderProjects=new Map(projects().map(p=>[p.id,p]));renderChildren=groupedBy(tasks(),"parentId");try{const reopenPicker=openAssignee;renderProjectOrder();$("#guestSync").hidden=!(state.guest&&view==="all");$("#app").classList.toggle("notification-view",view==="inbox");$("#reminderFeed").classList.toggle("hidden",view!=="inbox");renderReminderTask();if(view.startsWith("p:")&&!projects().some(p=>"p:"+p.id===view))view="all";const project=projects().find(p=>"p:"+p.id===view),title=project?.name||({today:"Today",inbox:"Inbox",upcoming:"Upcoming",all:"All tasks"}[view]||"All tasks");$("#title").textContent=title;$("#title").classList.toggle("project-title",!!project);if(project)$("#title").style.setProperty("--project-color",color(project.color));else $("#title").style.removeProperty("--project-color");$("#crumb").textContent=title;$("#subtitle").textContent=project?.description||(view==="today"?new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}):view==="inbox"?"Task reminders and notifications":view==="upcoming"?"Scheduled tasks":"");$("#editProject").classList.toggle("hidden",!project);$("#allCount").textContent=tasks().filter(t=>!done(t)).length;$("#todayCount").textContent=tasks().filter(t=>!done(t)&&t.due&&t.due<=today()).length;$("#upcomingCount").textContent=tasks().filter(t=>!done(t)&&t.due&&t.due>today()).length;const openByProject=groupedBy(tasks().filter(t=>!done(t)),"project");$("#projects").innerHTML=projects().map(p=>'<button data-view="p:'+esc(p.id)+'"><i class="project-circle" style="--project-color:'+color(p.color)+'"></i><span class="project-name project-tint" style="--project-color:'+color(p.color)+'">'+esc(p.name)+'</span><small>'+(openByProject.get(p.id)||[]).length+'</small></button>').join("");$$("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view));if(state.guest){$("#pickedSpaceLabel").textContent="Team";$("#pickedSpaceName").textContent="Guest";$("#teamLabel").textContent="Guest Members"}$("#sidebarRoster").hidden=!!(state.personal&&!state.guest);$("#members").innerHTML=state.personal&&!state.guest?"":members.map(n=>'<li>'+avatar(n)+'<span title="'+esc(n)+'">'+esc(n)+(n===user?' <small>(you)</small>':"")+'</span></li>').join("")+(state.guest&&location.hostname==="todo.overspill.net"?'<li><span class="avatar" aria-hidden="true">SI<img class="avatar-photo" src="/api/guest-avatar" loading="lazy" decoding="async" alt=""></span><span>Shahed Iqbal <small>(example)</small></span></li>':"");$("#profile").innerHTML=avatarContent(user);$("#profile").title=user;const filter=$("#personFilter"),currentMembers=[...filter.options].slice(1).map(o=>o.value);if(!filter.options.length||currentMembers.length!==members.length||currentMembers.some((name,i)=>name!==members[i]))filter.innerHTML=options(members,filter.value,"Everyone");const all=currentTasks(),completed=all.filter(done).length,percent=all.length?Math.round(completed/all.length*100):0;$("#progressText").textContent=completed+" of "+all.length+" tasks completed";$("#progressValue").textContent=percent+"%";$("#progressFill").style.width=percent+"%";$(".track").setAttribute("aria-valuenow",String(percent));const list=filtered(all);const section=(name,a,p=null,drop=null)=>'<div class="task-section'+(!a.length&&view==="all"&&(!p||!writable())?' empty-drop-group':"")+'"'+(drop!==null?' data-drop-project="'+esc(drop)+'"':"")+' >'+(name?(p?'<div class="project-section-head"><h2 class="project-section-title" style="--project-color:'+color(p.color)+'"><i class="project-circle" aria-hidden="true"></i>'+esc(name)+'</h2>'+(writable()?'<button type="button" class="icon-button project-task-add" data-add-in-project="'+esc(p.id)+'" aria-label="Add task to '+esc(p.name)+'" title="Add task to '+esc(p.name)+'"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>':"")+'</div>':'<h2>'+esc(name)+'</h2>'):"")+taskTree(a)+'</div>';let rows;if(view==="upcoming"){const byDate=groupedBy(list,"due"),dates=[...byDate.keys()].sort();rows=dates.map(d=>section(new Date(d+"T12:00:00").toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"}),byDate.get(d))).join("")}else if(view==="all"){const known=new Set(projects().map(p=>p.id)),byProject=groupedBy(list,"project");rows=projects().map(p=>{const items=byProject.get(p.id)||[];return section(p.name,items,p,p.id)}).join("");const unassigned=list.filter(t=>!known.has(t.project));rows+=section("No project",unassigned,null,"")}else rows=section("",list,null,view==="inbox"?"":view.startsWith("p:")?view.slice(2):null);$("#app").classList.toggle("read-only",!writable());const focused=$("#quickAdd").contains(document.activeElement)?document.activeElement:null;
dockComposer(false);$("#content").innerHTML=(list.length||view==="all"&&projects().length&&writable())?rows:'<div class="empty"><span class="empty-mark">✓</span><h2>'+((($("#search").value||$("#personFilter").value))?"No matching tasks":"You’re all caught up")+'</h2><p>'+((($("#search").value||$("#personFilter").value))?"Try another search or assignee.":"Add a task to get started.")+'</p></div>';dockComposer(true);if(reopenPicker&&openAssignee===reopenPicker){const menu=reopenPicker.querySelector(".assignee-menu");if(!popoverOpen(menu)&&typeof menu.showPopover==="function")menu.showPopover();placeAssigneeMenu()}if(focused?.getClientRects().length)focused.focus({preventScroll:true});$$('[data-toggle]').forEach(b=>b.disabled=!writable());window.todoReminders?.render(state);if(!state.guest)window.todoAccount?.onState(state)}finally{renderProjects=null;renderChildren=null}}
function navigateTaskView(next){
 const changed=view!==next;view=next;window.scrollTo(0,0);hideComposer();$("#searchPanel").classList.add("hidden");
 $("#search").value="";$("#personFilter").value="";$("#sidebar").classList.remove("open");render();if(changed)revealWorkspace();
}
function openAllTasks(){if(state){navigateTaskView("all");$("#title").focus({preventScroll:true})}}
$("#homeTasks").onclick=openAllTasks;
function openInbox(shouldFocus=true){
  if(!state)return;
  const changed=view!=="inbox";if(shouldFocus)inboxTaskId=null;view="inbox";$("#sidebar").classList.remove("open");hideComposer();
  $("#searchPanel").classList.add("hidden");$("#search").value="";$("#personFilter").value="";render();
  if(changed){window.scrollTo(0,0);revealWorkspace()}
  if(shouldFocus)$("#title").focus({preventScroll:true});
}
function renderReminderTask(){
  const p=$("#reminderTask"),t=view==="inbox"?tasks().find(t=>t.id===inboxTaskId):null,root=$("#reminderTaskRow");
  p.hidden=!t;if(!t){root.replaceChildren();return}
  $("#reminderTaskContext").textContent=t.parentId?"Subtask of "+(tasks().find(parent=>parent.id===t.parentId)?.title||"parent task"):projectFor(t)?.name||"No project";
  const wasFocused=root.contains(document.activeElement),asTitle=document.activeElement?.classList.contains("task-title");
  root.innerHTML=row(t);
  if(wasFocused)(root.querySelector(asTitle?".task-title":".check")||$("#reminderTaskTitle")).focus({preventScroll:true});
}
function openReminderTask(key){
  inboxTaskId=tasks().some(t=>t.id===key)?key:null;
  openInbox(false);
  (inboxTaskId?$("#reminderTaskTitle"):$("#title")).focus({preventScroll:true});
  if(inboxTaskId)$("#reminderTask").scrollIntoView({block:"nearest"});
}
$("#closeReminderTask").onclick=()=>{inboxTaskId=null;renderReminderTask();$("#title").focus({preventScroll:true})};
async function toggleTask(taskId,control){
 const t=tasks().find(t=>t.id===taskId);if(!t||!writable()||busy)return;
 const focused=control===document.activeElement,asTitle=control?.classList.contains("task-title"),inInbox=view==="inbox";
 await change(data=>{const current=data.tasks.find(x=>x.id===taskId);if(current)current.status=done(t)?"To do":"Done"},(done(t)?"reopened ":"completed ")+t.title);
 if(focused&&(view==="inbox")===inInbox&&document.activeElement===document.body){
  const scope=inInbox?$("#reminderTaskRow"):$("#content");
  [...scope.querySelectorAll(asTitle?".task-title":".check")].find(b=>b.dataset.toggle===taskId)?.focus({preventScroll:true});
 }
}
function openTask(t){if(!t)return;closeAssigneeMenu();editing=t.id;const f=$("#taskForm");f.reset();f.querySelector("details").open=false;f.elements.project.innerHTML=options(projects(),t.project||"","No project");f.elements.project.disabled=!!t.parentId;setupAssignees(f,assignees(t));for(const key of ["title","description","due","labels"])f.elements[key].value=t[key]||"";f.elements.status.value=t.status||"To do";f.elements.priority.value=t.priority||"Medium";f.elements.checklist.value=(t.checklist||[]).map(x=>x.title).join("\n");$("#checklistItems").innerHTML=(t.checklist||[]).map((x,i)=>'<label class="checkitem"><input type="checkbox" data-checklist="'+i+'" '+(x.done?"checked":"")+'>'+esc(x.title)+'</label>').join("");$("#comments").innerHTML=(t.comments||[]).map(c=>'<div class="comment"><strong>'+esc(c.user)+'</strong><p>'+esc(c.text)+'</p></div>').join("");f.querySelector(".dialog-error").textContent="";for(const el of f.querySelectorAll("input,textarea,select"))el.disabled=!writable()||(el.name==="project"&&!!t.parentId);f.querySelector(".primary").classList.toggle("hidden",!writable());$("#deleteTask").classList.toggle("hidden",!writable());$("#taskDialog").showModal();f.elements.title.focus()}
function openProject(p){if(!writable())return;projectEditing=p?.id||null;const f=$("#projectForm");f.reset();f.querySelector(".dialog-error").textContent="";$("#projectHeading").textContent=p?"Edit project":"New project";$("#saveProject").textContent=p?"Save changes":"Create project";$("#deleteProject").classList.toggle("hidden",!p);if(p){f.elements.name.value=p.name;f.elements.description.value=p.description||"";f.elements.color.value=color(p.color)}syncProjectColors();$("#projectDialog").showModal();f.elements.name.focus()}
$("#logout").onclick=async()=>{if(state?.guest){guestSignIn();return}try{await api("logout","POST");location.reload()}catch(e){message(e.message)}};
function dockComposer(inline){
  const form=$("#quickAdd");let anchor=null;
  if(inline&&!form.classList.contains("hidden")){
    if(subtaskParent)anchor=$$("#content [data-task-id]").find(el=>el.dataset.taskId===subtaskParent);
    else if(composerProject!==null)anchor=$$("#content [data-add-in-project]").find(el=>el.dataset.addInProject===composerProject)?.parentElement;
  }
  form.classList.toggle("anchored-composer",!!anchor);
  const place=anchor||$("#composerHome");
  if(place.nextElementSibling!==form)place.after(form);
}
function composerTrigger(){
  if(subtaskParent)return $$("[data-subtask]").find(el=>el.dataset.subtask===subtaskParent&&el.getClientRects().length);
  if(composerProject!==null)return $$("[data-add-in-project]").find(el=>el.dataset.addInProject===composerProject);
  return $("#openComposer");
}
function showComposer(parent=null,projectId=null){
  if(openAssignee)closeAssigneeMenu();
  if(!writable()||busy)return;
  if(view==="inbox")navigateTaskView("all");
  if(!parent?.id)parent=null;
  const f=$("#quickAdd"),nextParent=parent?.id||null;
  if(!f.classList.contains("hidden")&&subtaskParent===nextParent&&composerProject===projectId){f.elements.title.focus();return}
  hideComposer();
  subtaskParent=nextParent;composerProject=parent?null:projectId;
  $("#composerParent").textContent=parent?"Subtask of "+parent.title:"";
  $("#composerParent").classList.toggle("hidden",!parent);
  f.classList.remove("hidden");$("#openComposer").classList.add("hidden");
  f.elements.project.innerHTML=options(projects(),parent?parent.project||"":projectId??(view.startsWith("p:")?view.slice(2):""),"No project");
  f.elements.project.disabled=!!parent;
  setupAssignees(f,members.includes(user)?[user]:[]);
  f.elements.due.value=view==="today"?today():view==="upcoming"?dateKey(new Date(Date.now()+86400000)):"";
  dockComposer(true);f.elements.title.focus({preventScroll:true});f.scrollIntoView({block:"nearest"});
}
function hideComposer(restoreFocus=false){
  if(openAssignee?.closest("#quickAdd"))closeAssigneeMenu();
  const trigger=restoreFocus?composerTrigger():null;
  subtaskParent=null;composerProject=null;
  const f=$("#quickAdd");f.elements.project.disabled=false;$("#composerParent").classList.add("hidden");
  f.reset();$("#composerError").textContent="";f.classList.add("hidden");$("#openComposer").classList.remove("hidden");dockComposer(false);
  if(trigger?.getClientRects().length)trigger.focus({preventScroll:true});
}
function showSearch(){if(view==="inbox"){view="all";render()}$("#searchPanel").classList.remove("hidden");$("#search").focus()}$("#sidebarAdd").onclick=()=>{$("#sidebar").classList.remove("open");showComposer()};$("#openComposer").onclick=()=>showComposer();$("#cancelAdd").onclick=()=>{if(!busy)hideComposer(true)};$("#sidebarSearch").onclick=()=>{$("#sidebar").classList.remove("open");showSearch()};$("#closeSearch").onclick=()=>{$("#search").value="";$("#searchPanel").classList.add("hidden");render()};$("#collapseSidebar").onclick=()=>{if(innerWidth<=700)$("#sidebar").classList.remove("open");else $("#app").classList.add("sidebar-collapsed")};$("#newProject").onclick=()=>openProject();$("#editProject").onclick=()=>openProject(projects().find(p=>"p:"+p.id===view));$("#refresh").onclick=()=>load();$("#navBackdrop").onclick=()=>$("#sidebar").classList.remove("open");document.addEventListener("keydown",e=>{if(e.key==="Escape")$("#sidebar").classList.remove("open")});$("#menu").onclick=()=>{if(innerWidth<=700)$("#sidebar").classList.toggle("open");else $("#app").classList.toggle("sidebar-collapsed")};$("#search").oninput=render;$("#personFilter").onchange=render;
$("#quickAdd").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,title=f.elements.title.value.trim();if(!title||busy)return;const b=f.querySelector('button[type="submit"]');b.disabled=true;$("#cancelAdd").disabled=true;$("#composerError").textContent="";try{const parent=subtaskParent?tasks().find(t=>t.id===subtaskParent):null;if(subtaskParent&&!parent){$("#composerError").textContent="That parent task no longer exists.";return}const t={id:id(),title,parentId:parent?.id||null,description:f.elements.description.value.trim(),project:parent?parent.project||"":f.elements.project.value,...assignmentFields(f),status:"To do",priority:"Medium",due:f.elements.due.value,labels:"",checklist:[],comments:[],created:new Date().toISOString()};if(await change(d=>{if(t.parentId)d.tasks.push(t);else d.tasks.unshift(t)},"created "+title)){hideComposer(true)}else{$("#composerError").textContent=$("#notice").textContent||"Couldn’t save the task. Try again."}}finally{b.disabled=false;$("#cancelAdd").disabled=false}});
// Coordinate-only clicks can land on another task after an assignee picker changes
// the list, an async refresh, or a scroll. A tap must begin and end on the same
// still-connected row and control. Keyboard or assistive clicks on the named
// task buttons remain supported without a pointer.
function taskTarget(el){
 if(el?.closest?.(".assignee-picker"))return null;
 const row=el?.closest?.("[data-task-id]");
 if(!row)return null;
 const button=el.closest("button");
 if(button)return button.hasAttribute("data-toggle")?{row,button}:null;
 return el.closest("a,input,textarea,select,label,[contenteditable]")?null:{row,button:null};
}
let taskPress=null;
document.addEventListener("pointerdown",e=>{
 const target=e.isPrimary&&e.button===0&&taskTarget(e.target);
 taskPress=target?{...target,pointer:e.pointerId,x:e.clientX,y:e.clientY,released:false}:null;
},true);
document.addEventListener("pointermove",e=>{
 if(taskPress&&e.pointerId===taskPress.pointer&&Math.hypot(e.clientX-taskPress.x,e.clientY-taskPress.y)>9)taskPress=null;
},true);
document.addEventListener("pointercancel",()=>{taskPress=null},true);
document.addEventListener("scroll",()=>{taskPress=null},true);
document.addEventListener("pointerup",e=>{
 if(!taskPress||e.pointerId!==taskPress.pointer)return;
 const end=taskTarget(document.elementFromPoint(e.clientX,e.clientY));
 if(taskPress.row.isConnected&&end?.row===taskPress.row&&end.button===taskPress.button&&Math.hypot(e.clientX-taskPress.x,e.clientY-taskPress.y)<=9)
   taskPress.released=true;
 else taskPress=null;
},true);
document.addEventListener("change",e=>{if(e.target.matches('#personFilter,input[name="assignees"]'))taskPress=null},true);
document.addEventListener("click",e=>{
 const start=taskPress;taskPress=null;
 const b=e.target.closest("button"),target=taskTarget(e.target);
 if(target){
   const keyboard=!!target.button&&e.detail===0&&!e.pointerType;
   const tap=start?.released&&start.row===target.row&&start.button===target.button;
   if((keyboard||tap)&&getSelection()?.type!=="Range")void toggleTask(target.row.dataset.taskId,target.button);
   return;
 }
 if(!b)return;
 const d=b.dataset;
 if(d.close)$("#"+d.close).close();
 if(d.view==="inbox")openInbox();else if(d.view)navigateTaskView(d.view);
 if(d.addInProject!==undefined)showComposer(null,d.addInProject);
 if(d.subtask)showComposer(tasks().find(t=>t.id===d.subtask));
 if(d.edit)openTask(tasks().find(t=>t.id===d.edit));
});
$("#taskForm").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,a=Object.fromEntries(new FormData(f)),old=tasks().find(t=>t.id===editing),checks=$$("[data-checklist]");if(!writable()||!old||!a.title?.trim())return;const t={...old,title:a.title.trim(),description:a.description,project:a.project,...assignmentFields(f),due:a.due,status:a.status,priority:a.priority,labels:a.labels,checklist:a.checklist.split("\n").map(x=>x.trim()).filter(Boolean).map(title=>{const i=(old.checklist||[]).findIndex(x=>x.title===title);return {title,done:i>=0&&!!checks[i]?.checked}}),comments:[...(old.comments||[])]};if(a.comment.trim())t.comments.push({user,text:a.comment.trim(),time:new Date().toISOString()});const b=f.querySelector(".primary");b.disabled=true;try{if(await change(data=>{const nextProject=t.parentId?(data.tasks.find(x=>x.id===t.parentId)?.project||""):t.project;t.project=nextProject;const ids=new Set(descendants(t.id,data.tasks).map(x=>x.id));data.tasks=data.tasks.map(x=>x.id===t.id?t:ids.has(x.id)?{...x,project:nextProject}:x)},"updated "+t.title))$("#taskDialog").close()}finally{b.disabled=false}});
$("#deleteTask").onclick=async()=>{const t=tasks().find(x=>x.id===editing);const space=state?.spaceId;if(!t||!await window.todoConfirm({title:"Delete task?",message:childrenOf(t.id).length?"“"+t.title+"” will be deleted. Its subtasks will be kept.":"“"+t.title+"” will be permanently deleted.",confirmLabel:"Delete task",danger:true})||state?.spaceId!==space||editing!==t.id)return;if(await change(d=>{d.tasks=d.tasks.filter(x=>x.id!==t.id).map(x=>x.parentId===t.id?{...x,parentId:t.parentId||null}:x)},"deleted "+t.title))$("#taskDialog").close()};
$("#projectForm").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,a=Object.fromEntries(new FormData(f)),name=a.name.trim(),key=projectEditing||id(),existing=!!projectEditing;if(!name)return;const b=$("#saveProject");b.disabled=true;try{if(await change(d=>{const fields={name,description:a.description,color:color(a.color)};if(existing){const p=d.projects.find(x=>x.id===key);if(!p)throw Error("Project no longer exists");Object.assign(p,fields)}else d.projects.push({id:key,workspace:d.workspaces[0]?.id||"w1",...fields})},(existing?"updated project ":"created project ")+name)){view="p:"+key;$("#projectDialog").close();render()}}finally{b.disabled=false}});
$("#deleteProject").onclick=async()=>{const p=projects().find(x=>x.id===projectEditing);const space=state?.spaceId;if(!p||!await window.todoConfirm({title:"Delete project?",message:"“"+p.name+"” will be deleted. Its tasks will remain in All tasks without a project.",confirmLabel:"Delete project",danger:true})||state?.spaceId!==space||projectEditing!==p.id)return;if(await change(d=>{d.projects=d.projects.filter(x=>x.id!==p.id);d.tasks=d.tasks.map(t=>t.project===p.id?{...t,project:""}:t)},"deleted project "+p.name)){$("#projectDialog").close();view="all";render()}};
document.addEventListener("keydown",e=>{if(switching||!state||$("dialog[open]")||e.ctrlKey||e.metaKey||e.altKey||["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName))return;if(e.key==="n"){e.preventDefault();showComposer()}if(e.key==="/"){e.preventDefault();showSearch()}});
function autoSync(){if(state&&!state.guest&&!busy&&!loading&&!drag&&!openAssignee&&!$("dialog[open]")&&document.visibilityState==="visible")void load(true)}
setInterval(autoSync,10000);
window.addEventListener("online",()=>{resetSyncBackoff();autoSync()});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){resetSyncBackoff();autoSync()}});
if(window.todoRecovery?.pending.invite||!guestActive()||!openGuest())load().finally(()=>{if(!state)window.startVerification?.()});

function syncProjectColors(){const selected=$("#projectForm").elements.color.value.toLowerCase();$$("[data-project-color]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.projectColor===selected)))}
$("#projectSwatches").addEventListener("click",e=>{const b=e.target.closest("[data-project-color]");if(!b)return;$("#projectForm").elements.color.value=b.dataset.projectColor;syncProjectColors()});$("#projectForm").elements.color.addEventListener("input",syncProjectColors);

async function moveTask(taskId,projectId,anchorId=null,after=false){
  if(!writable()||busy)return false;
  const task=tasks().find(t=>t.id===taskId),anchor=tasks().find(t=>t.id===anchorId),parentId=task?.parentId||null;
  if(!task||anchorId===taskId||(projectId&&!projects().some(p=>p.id===projectId)))return false;
  if(parentId&&((task.project||"")!==projectId||!anchorId))return false;
  if(anchorId&&(!anchor||(anchor.parentId||null)!==parentId||(anchor.project||"")!==projectId))return false;
  const targetName=projects().find(p=>p.id===projectId)?.name||"Inbox";
  return change(d=>{
    const from=d.tasks.findIndex(t=>t.id===taskId);
    if(from<0)throw Error("Task no longer exists");
    const [item]=d.tasks.splice(from,1);item.project=projectId;for(const child of descendants(item.id,d.tasks))child.project=projectId;
    let i=anchorId?d.tasks.findIndex(t=>t.id===anchorId&&(t.project||"")===projectId&&(t.parentId||null)===parentId):-1;
    if(i>=0){if(after)i++}else{for(let j=d.tasks.length-1;j>=0;j--){if((d.tasks[j].project||"")===projectId&&(d.tasks[j].parentId||null)===parentId){i=j+1;break}}if(i<0)i=d.tasks.length}
    d.tasks.splice(i,0,item);
  },(task.project||"")===projectId?"reordered "+task.title:"moved "+task.title+" to "+targetName,{taskId,projectId,anchorId,after,parentId});
}
function clearDrop(){document.querySelectorAll(".drop-before,.drop-after,.drop-project").forEach(e=>e.classList.remove("drop-before","drop-after","drop-project"))}
function locateDrop(x,y){
  clearDrop();
  const el=document.elementFromPoint(x,y);
  if(!el)return null;
  const source=tasks().find(t=>t.id===drag.id);if(!source)return null;const parentId=source.parentId||null;
  const sidebar=el.closest('#projects [data-view]');
  if(sidebar){if(parentId)return null;const v=sidebar.dataset.view;if(v.startsWith("p:")||v==="inbox"){sidebar.classList.add("drop-project");return {project:v==="inbox"?"":v.slice(2),anchor:null,after:true}}}
  const section=el.closest("[data-drop-project]");
  if(!section)return null;
  const project=section.dataset.dropProject;
  const row=el.closest("[data-task-id]");
  if(row&&row.dataset.taskId!==drag.id&&(tasks().find(t=>t.id===row.dataset.taskId)?.parentId||null)===parentId&&(!parentId||project===(source.project||""))){const b=row.getBoundingClientRect(),after=y>b.top+b.height/2;row.classList.add(after?"drop-after":"drop-before");return {project,anchor:row.dataset.taskId,after}}
  if(row||parentId)return null;
  section.classList.add("drop-project");return {project,anchor:null,after:true};
}
let dragFrame=0;
function dragTick(){if(!drag?.active)return;const edge=70,y=drag.y,top=$("header").getBoundingClientRect().bottom;let delta=0;if(y<top+edge)delta=-Math.ceil((top+edge-y)/5);else if(y>innerHeight-edge)delta=Math.ceil((y-(innerHeight-edge))/5);if(delta){window.scrollBy(0,delta);drag.target=locateDrop(drag.x,drag.y)}dragFrame=requestAnimationFrame(dragTick)}
document.addEventListener("pointerdown",e=>{
  const h=e.target.closest("[data-drag-task]");
  if(!h||busy||loading||drag||e.button!==0)return;
  const row=h.closest("[data-task-id]");
  drag={id:h.dataset.dragTask,pointer:e.pointerId,h,row,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,active:false,target:null};
  try{h.setPointerCapture(e.pointerId)}catch{}
});
document.addEventListener("pointermove",e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  drag.x=e.clientX;drag.y=e.clientY;
  if(!drag.active){if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<5)return;drag.active=true;document.body.classList.add("task-dragging");drag.row.classList.add("drag-source");dragFrame=requestAnimationFrame(dragTick)}
  if(e.cancelable)e.preventDefault();
  drag.target=locateDrop(drag.x,drag.y);
},{passive:false});
function finishDrag(e,commit){if(!drag||drag.pointer!==e.pointerId)return;const d=drag,target=d.active&&commit?locateDrop(e.clientX,e.clientY):null;drag=null;cancelAnimationFrame(dragFrame);clearDrop();document.body.classList.remove("task-dragging");d.row.classList.remove("drag-source");try{d.h.releasePointerCapture(d.pointer)}catch{}if(target)moveTask(d.id,target.project,target.anchor,target.after)}
document.addEventListener("pointerup",e=>finishDrag(e,true));
document.addEventListener("pointercancel",e=>finishDrag(e,false));
document.addEventListener("lostpointercapture",e=>{if(drag?.pointer===e.pointerId)finishDrag(e,false)});
document.addEventListener("keydown",async e=>{const h=e.target.closest?.("[data-drag-task]");if(!h||!["ArrowUp","ArrowDown"].includes(e.key)||busy||loading)return;e.preventDefault();const section=h.closest("[data-drop-project]"),parentId=tasks().find(t=>t.id===h.dataset.dragTask)?.parentId||null,rows=[...section.querySelectorAll("[data-task-id]")].filter(r=>(tasks().find(t=>t.id===r.dataset.taskId)?.parentId||null)===parentId),i=rows.findIndex(r=>r.dataset.taskId===h.dataset.dragTask),j=i+(e.key==="ArrowUp"?-1:1);if(j<0||j>=rows.length)return;const taskId=h.dataset.dragTask;if(await moveTask(taskId,section.dataset.dropProject,rows[j].dataset.taskId,j>i))document.querySelectorAll("[data-drag-task]").forEach(b=>{if(b.dataset.dragTask===taskId)b.focus()})});

})();
