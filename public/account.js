(()=>{"use strict";
const $=s=>document.querySelector(s),app=()=>window.todoApp,state=()=>app()?.getState(),rec=()=>window.todoRecovery;
async function api(op,p,method="POST",timeout=25000){if(state()?.guest)throw Error("Sign in to use account and team features.");const url=new URL("/api/"+op,location.origin);if(method==="GET"&&p)for(const [k,v] of Object.entries(p))url.searchParams.set(k,v);const r=await fetch(url,{method,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:method==="GET"?undefined:JSON.stringify(p||{}),signal:AbortSignal.timeout(timeout)});let out;try{out=await r.json()}catch{throw Error("Service unavailable")}if(!r.ok)throw Error(out.error||"Request failed");return out}
const txt=(id,value)=>$(id).textContent=value,hidden=(id,on)=>$(id).classList.toggle("hidden",on);
function err(id,value=""){const el=$(id+" .dialog-error");if(el){el.classList.remove("success-status");el.textContent=value}}
function open(id){for(const d of document.querySelectorAll("dialog[open]"))if("#"+d.id!==id)d.close();err(id);if(!$(id).open)$(id).showModal()}
function run(id,fn){return async e=>{e?.preventDefault();const b=e?.submitter||e?.currentTarget;if(b?.dataset?.pending)return;if(b){b.dataset.pending="1";if(b.tagName==="BUTTON")b.disabled=true}err(id);try{await fn(e)}catch(e){err(id,e.message)}finally{if(b){delete b.dataset.pending;if(b.tagName==="BUTTON")b.disabled=false}}}}
const formData=f=>Object.fromEntries(new FormData(f)),space=()=>state()?.spaceId,role=()=>state()?.role,canManage=()=>["owner","admin"].includes(role())&&!state()?.personal;
const link=(key,value,extra={})=>location.origin+"/#"+new URLSearchParams({[key]:value,...extra});
function button(label,fn,klass="secondary"){const b=document.createElement("button");b.type="button";b.textContent=label;b.className=klass;b.onclick=fn;return b}
function line(root,text,...buttons){const d=document.createElement("div"),s=document.createElement("span");s.textContent=text;d.append(s,...buttons);root.append(d);return d}
function listEmpty(root,text){if(!root.children.length){const p=document.createElement("p");p.className="muted small-copy";p.textContent=text;root.append(p)}}
async function copy(id){const i=$(id);try{await navigator.clipboard.writeText(i.value)}catch{i.select()}}
function setup(required=false){open("#setupDialog");const d=$("#setupDialog"),f=$("#setupForm");f.reset();rec().initQuestions(f);rec().stepForm(f,{setup:true});d.querySelector("[data-close]").classList.toggle("hidden",required);d.dataset.required=String(required)}
$("#setupDialog").addEventListener("cancel",e=>{if(e.currentTarget.dataset.required==="true")e.preventDefault()});
$("#setupLogout").onclick=async()=>{try{await api("logout",{})}finally{location.reload()}};
$("#setupForm").onsubmit=run("#setupDialog",async e=>{const f=e.currentTarget,p=formData(f);p.questions=rec().questions(f);const out=await api("setup",p);f.reset();$("#setupDialog").close();rec().showCode(out.recoveryCode,()=>location.reload())});
function setPhoto(el,n,src){el.replaceChildren(document.createTextNode(n.slice(0,2).toUpperCase()));if(typeof src==="string"&&src.startsWith("/api/avatar?")){const img=document.createElement("img");img.className="avatar-photo";img.src=src;img.alt="";img.onerror=()=>img.remove();el.append(img)}}
function account(){const s=state();if(!s)return;open("#accountDialog");txt("#accountName",s.user);txt("#accountRole",s.platformAdmin?"Platform administrator":"Your account");setPhoto($("#accountAvatar"),s.user,s.data.avatars?.[s.user]);hidden("#adminUsers",!s.platformAdmin);$("#avatarForm").reset()}
$("#profile").onclick=$("#settings").onclick=$("#sidebarSettings").onclick=()=>{$("#sidebar").classList.remove("open");account()};
$("#changeRecovery").onclick=()=>setup(false);
async function encodeAvatar(file){if(!file||file.size>8*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Choose a JPEG, PNG or WebP image under 8 MB.");const bitmap=await createImageBitmap(file);try{if(bitmap.width*bitmap.height>40000000)throw Error("Image dimensions too large");const side=Math.min(bitmap.width,bitmap.height),canvas=document.createElement("canvas");canvas.width=canvas.height=256;canvas.getContext("2d").drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);for(const quality of [.8,.65,.45,.3]){const out=canvas.toDataURL("image/webp",quality);if(out.startsWith("data:image/webp;")&&out.length<87000)return out}throw Error("Could not optimize image")}finally{bitmap.close()}}
$("#avatarForm").onsubmit=run("#accountDialog",async e=>{const file=e.currentTarget.elements.image.files[0];await api("profile",{avatar:await encodeAvatar(file)});await app().refresh();account();err("#accountDialog","Picture saved.")});
$("#removeAvatar").onclick=run("#accountDialog",async()=>{await api("profile",{avatar:null});await app().refresh();account()});
$("#workspaceSelect").onchange=async e=>{if(!await app().switchSpace(e.target.value)&&state())e.target.value=space()};
let previewToken=null;
function parseInvite(value){let v=value.trim();if(/^[a-f0-9]{48}$/.test(v))return v;try{const u=new URL(v);if(u.origin!==location.origin)throw Error();v=new URLSearchParams(u.hash.slice(1)).get("invite")||"";if(/^[a-f0-9]{48}$/.test(v))return v}catch{}throw Error("Paste a valid invitation link or code.")}
async function previewInvite(value){const token=parseInvite(value),p=await api("invite_preview",{token});previewToken=token;open("#inviteDialog");txt("#inviteInfo","Join "+p.name+" as "+p.role+"?");}
$("#joinTeamForm").onsubmit=run("#teamDialog",async e=>previewInvite(formData(e.currentTarget).invite));
$("#acceptInvite").onclick=run("#inviteDialog",async()=>{if(!previewToken)return;const r=await api("invite_join",{token:previewToken});rec().clearPending("invite");previewToken=null;$("#inviteDialog").close();await app().switchSpace(r.spaceId)});
$("#declineInvite").onclick=()=>{previewToken=null;rec().clearPending("invite");$("#inviteDialog").close()};
const TEAM_SETTINGS="#teamSettingsDialog";
const teamPanelButtons=[...document.querySelectorAll("[data-team-panel]")];
let discoveryRun=0;
async function discover(){
 const root=$("#discoverList"),runId=++discoveryRun;
 root.replaceChildren();listEmpty(root,"Finding teams…");
 try{
  const r=await api("discover",{},"GET");
  if(runId!==discoveryRun)return;
  root.replaceChildren();
  for(const t of r.teams||[])line(root,t.name,button("Join",run("#teamDialog",async()=>{
   if(!confirm("Join "+t.name+" as a viewer?"))return;
   const v=await api("discover_join",{spaceId:t.id});await app().switchSpace(v.spaceId);
  })));
  listEmpty(root,"No public teams right now. Have an invitation? Use Join by link.");
 }catch{
  if(runId!==discoveryRun)return;
  root.replaceChildren();line(root,"Could not load teams.",button("Try again",discover));
 }
}
function showTeamPanel(name){
 err("#teamDialog");
 for(const b of teamPanelButtons)b.setAttribute("aria-pressed",String(b.dataset.teamPanel===name));
 for(const section of document.querySelectorAll("[data-team-content]"))section.hidden=section.dataset.teamContent!==name;
 if(name==="discover")return discover();
}
teamPanelButtons.forEach(b=>b.onclick=()=>showTeamPanel(b.dataset.teamPanel));
function teams(panel="discover"){open("#teamDialog");return showTeamPanel(panel)}
async function invites(){
 const sid=space(),root=$("#inviteList");root.replaceChildren();listEmpty(root,"Loading invitations…");
 try{
  const r=await api("invite_list",{spaceId:sid},"GET");if(space()!==sid)return;
  root.replaceChildren();
  for(const i of r.invites||[]){
   const inactive=i.revoked||new Date(i.expires_at)<=new Date()||i.uses>=i.max_uses;
   line(root,i.role+" · "+i.uses+"/"+i.max_uses+" uses"+(inactive?" · inactive":" · expires "+new Date(i.expires_at).toLocaleDateString()),...(inactive?[]:[button("Revoke",run(TEAM_SETTINGS,async()=>{await api("invite_revoke",{spaceId:sid,inviteId:i.id});await invites()}))]));
  }
  listEmpty(root,"No invitations yet.");
 }catch{if(space()===sid){root.replaceChildren();line(root,"Could not load invitations.",button("Try again",invites))}}
}
async function bans(){
 if(!canManage())return;
 const sid=space(),root=$("#banList");root.replaceChildren();listEmpty(root,"Loading banned members…");
 try{
  const r=await api("ban_list",{spaceId:sid},"GET");if(space()!==sid)return;
  root.replaceChildren();
  for(const b of r.bans||[])line(root,b.username,...(role()!=="owner"&&b.previousRole==="admin"?[]:[button("Unban",run(TEAM_SETTINGS,async()=>{
   if(!confirm("Allow "+b.username+" to rejoin this team?"))return;
   await api("member_unban",{spaceId:sid,accountId:b.id});await bans();
  }))]));
  listEmpty(root,"No banned members.");
 }catch{if(space()===sid){root.replaceChildren();line(root,"Could not load banned members.",button("Try again",bans))}}
}
function renderMembers(){
 const root=$("#memberManage"),s=state();
 root.replaceChildren();if(!s||!canManage())return;
 for(const m of s.memberDetails||[]){
  const editable=m.username!==s.user&&m.role!=="owner"&&(s.role==="owner"||m.role!=="admin");
  if(!editable){line(root,m.username+" · "+m.role);continue}
  const select=document.createElement("select");select.setAttribute("aria-label","Role for "+m.username);
  for(const r of(s.role==="owner"?["owner","admin","editor","viewer"]:["editor","viewer"]))select.add(new Option(r,r));
  select.value=m.role;
  select.onchange=run(TEAM_SETTINGS,async()=>{
   if(!confirm("Change "+m.username+"'s role to "+select.value+"?")){select.value=m.role;return}
   try{await api("member_role",{spaceId:s.spaceId,accountId:m.id,role:select.value})}catch(e){select.value=m.role;throw e}
   await app().refresh();renderMembers()
  });
  const actions=document.createElement("div");actions.className="member-actions";
  for(const [label,operation,description] of [["Kick","member_remove","They can rejoin with an eligible invite or through discovery."],["Ban","member_ban","They will be removed and cannot rejoin unless unbanned."]]){
   const b=button(label,run(TEAM_SETTINGS,async()=>{
    if(!confirm(label+" "+m.username+"? "+description))return;
    await api(operation,{spaceId:s.spaceId,accountId:m.id});await app().refresh();renderMembers();
    if(operation==="member_ban"&&$(".team-bans").open)await bans()
   }),label==="Ban"?"danger":"secondary");b.setAttribute("aria-label",label+" "+m.username);actions.append(b);
  }
  line(root,m.username,select,actions);
 }
}
const settingsPanelButtons=[...document.querySelectorAll("[data-settings-panel]")];
function showSettingsPanel(name){
 err(TEAM_SETTINGS);
 for(const b of settingsPanelButtons)b.setAttribute("aria-pressed",String(b.dataset.settingsPanel===name));
 for(const section of document.querySelectorAll("[data-settings-content]"))section.hidden=section.dataset.settingsContent!==name;
 $("#teamDanger").hidden=name!=="general";
 if(name==="invites")void invites();
}
settingsPanelButtons.forEach(b=>b.onclick=()=>showSettingsPanel(b.dataset.settingsPanel));
function teamSettings(){
 const s=state();if(!s||s.personal)return;
 open(TEAM_SETTINGS);txt("#currentTeamName",s.spaceName+" settings");
 const manager=canManage();hidden("#currentTeamControls",!manager);hidden("#teamLeaveSection",manager);
 hidden("#teamDanger",!manager);hidden("#inviteLinkBox",true);$("#inviteLink").value="";
 $("#teamDanger").open=false;$(".team-bans").open=false;txt("#copyInviteStatus","");hidden("#inviteLink",true);
 if(manager){
  const f=$("#teamSettingsForm");f.elements.name.value=s.spaceName;f.elements.discoverable.checked=!!s.discoverable;f.elements.presence.checked=!!s.presenceEnabled;
  const invite=$("#inviteForm");invite.reset();invite.elements.role.querySelector('[value="admin"]').disabled=s.role!=="owner";
  const del=$("#deleteTeamForm");del.reset();del.querySelector("button").disabled=true;txt("#deleteTeamName",s.spaceName);
  renderMembers();showSettingsPanel("general");
 }
}
$(".team-bans").addEventListener("toggle",e=>{if(e.currentTarget.open&&$(TEAM_SETTINGS).open)void bans()});
$("#manageTeams").onclick=()=>teams();
$("#currentTeamSettings").onclick=teamSettings;
$("#createTeamForm").onsubmit=run("#teamDialog",async e=>{const form=e.currentTarget,p=formData(form);p.discoverable=form.elements.discoverable.checked;const r=await api("team_create",p);form.reset();await app().switchSpace(r.spaceId)});
$("#teamSettingsForm").onsubmit=run(TEAM_SETTINGS,async e=>{
 const f=e.currentTarget;if(!canManage())return;
 await api("team_settings",{spaceId:space(),name:f.elements.name.value,discoverable:f.elements.discoverable.checked,presence:f.elements.presence.checked});
 await app().refresh();const s=state();if(s){
  txt("#currentTeamName",s.spaceName+" settings");txt("#deleteTeamName",s.spaceName);$("#deleteTeamForm").reset();$("#deleteTeamForm button").disabled=true;
 }
 err(TEAM_SETTINGS,"Team settings saved.");
});
$("#inviteForm").onsubmit=run(TEAM_SETTINGS,async e=>{if(!canManage())return;const p=formData(e.currentTarget);p.spaceId=space();const r=await api("invite_create",p);$("#inviteLink").value=link("invite",r.token);hidden("#inviteLink",true);hidden("#inviteLinkBox",false);txt("#copyInviteStatus","");await invites()});
$("#copyInvite").onclick=async()=>{
 const input=$("#inviteLink");if(!input.value)return;
 try{await navigator.clipboard.writeText(input.value);txt("#copyInviteStatus","Link copied.");hidden("#inviteLink",true)}
 catch{hidden("#inviteLink",false);input.focus();input.select();txt("#copyInviteStatus","Copy the selected link.")}
};
function personalSpace(s){return s?.spaces?.find(x=>x.personal)?.id}
$("#leaveTeam").onclick=run(TEAM_SETTINGS,async()=>{
 const s=state(),fallback=personalSpace(s);if(!s||s.personal||canManage()||!fallback)return;
 if(!confirm("Leave "+s.spaceName+"?"))return;
 await api("team_leave",{spaceId:s.spaceId});if(!await app().switchSpace(fallback))location.reload();
});
$("#deleteTeamForm").oninput=e=>{e.currentTarget.querySelector("button").disabled=e.currentTarget.elements.name.value!==state()?.spaceName};
$("#deleteTeamForm").onsubmit=run(TEAM_SETTINGS,async e=>{
 const s=state(),fallback=personalSpace(s),form=e.currentTarget;
 if(!s||!canManage()||!fallback)return;
 if(form.elements.name.value!==s.spaceName)throw Error("Type the exact team name to confirm.");
 await api("team_delete",{spaceId:s.spaceId,name:form.elements.name.value});
 if(!await app().switchSpace(fallback)){
  try{sessionStorage.setItem("todo-space",fallback)}catch{}
  location.reload();
 }
});
async function admins(){open("#adminDialog");await adminList()}
async function adminList(){const r=await api("admin_list",{},"GET"),root=$("#adminList");root.replaceChildren();for(const a of r.accounts)line(root,a.username+(a.admin?" · admin":a.disabled?" · disabled":a.active?"":" · pending"),...(a.admin?[]:[button(a.disabled?"Enable":"Disable",run("#adminDialog",async()=>{if(confirm((a.disabled?"Enable ":"Disable ")+a.username+"?")){await api("admin_disable",{accountId:a.id,disabled:!a.disabled});await adminList()}}))]))}
$("#adminUsers").onclick=run("#adminDialog",admins);
$("#adminCreateForm").onsubmit=run("#adminDialog",async e=>{const form=e.currentTarget,r=await api("admin_create",formData(form));form.reset();$("#activationLink").value=link("activate",r.activation,{username:r.username});hidden("#activationLinkBox",false);await adminList()});
$("#copyActivation").onclick=()=>copy("#activationLink");
const exportScope=()=>$("#exportScope input:checked")?.value||"personal";
function backup(accountOnly=false){
 const s=state();if(!s)return;open("#backupDialog");
 const p=$("#exportProject"),t=$("#exportTeam"),teams=(s.spaces||[]).filter(x=>!x.personal),projects=s.data.projects;
 p.replaceChildren(...projects.map(x=>new Option(x.name,x.id)));t.replaceChildren(...teams.map(x=>new Option(x.name,x.id)));
 if(!s.personal&&teams.some(x=>x.id===s.spaceId))t.value=s.spaceId;
 const view=app().getView();if(view.startsWith("p:"))p.value=view.slice(2);
 for(const [key,enabled] of [["Team",teams.length>0],["Project",projects.length>0]]){
  const label=$("#export"+key+"Scope");label.hidden=!enabled;label.querySelector("input").disabled=!enabled;
 }
 const initial=accountOnly===true?"account":view.startsWith("p:")&&p.value?"project":s.personal||!teams.length?"personal":"team";
 $("#exportScope input[value="+initial+"]").checked=true;updateExportScope();
 $("#importForm").reset();$("#importForm .secondary").disabled=s.role==="viewer";
 txt("#importDestination",s.role==="viewer"?"You can’t import into a read-only team.":"Destination: "+s.spaceName);
}
$("#accountBackup").onclick=()=>backup(true);
function updateExportScope(){const selection=exportScope();hidden("#exportTeamLabel",selection!=="team");hidden("#exportProjectLabel",selection!=="project")}
$("#exportScope").onchange=updateExportScope;
$("#downloadBackup").onclick=run("#backupDialog",async()=>{
 const selection=exportScope(),s=state();
 const spaceId=selection==="team"?$("#exportTeam").value:selection==="personal"?s.spaces.find(x=>x.personal)?.id:space();
 if(selection!=="account"&&!spaceId)throw Error("Choose a team or Personal first.");
 const kind=["personal","team"].includes(selection)?"workspace":selection;
 const r=await api("export",{kind,spaceId,projectId:selection==="project"?$("#exportProject").value:undefined});
 const u=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:"application/json"})),a=document.createElement("a");
 a.href=u;a.download="todo-"+selection+"-"+new Date().toISOString().slice(0,10)+".json";a.click();
 setTimeout(()=>URL.revokeObjectURL(u),1000);err("#backupDialog","Download started.");$("#backupDialog .dialog-error").classList.add("success-status");
});
$("#importForm").onsubmit=run("#backupDialog",async e=>{const form=e.currentTarget,file=form.elements.file.files[0];if(!file||file.size>1800000)throw Error("Choose a JSON backup under 1.8 MB.");let data;try{data=JSON.parse(await file.text())}catch{throw Error("Invalid JSON file")}if(!confirm("Import new copies from this backup? Existing tasks will be kept."))return;await api("import",{spaceId:space(),backup:data});await app().refresh();form.reset();err("#backupDialog","Import complete.");$("#backupDialog .dialog-error").classList.add("success-status")});
$("#welcomeTeams").onclick=()=>teams();$("#welcomePersonal").onclick=async()=>{const s=state();$("#welcomeDialog").close();if(s)await app().switchSpace(s.spaces.find(x=>x.personal).id)};
let handled=false;
function onState(s){if(!s)return;hidden("#currentTeamSettings",!!s.personal);const sel=$("#workspaceSelect");const items=s.spaces||[];sel.replaceChildren(...items.map(x=>new Option(x.name+(x.personal?"":" · "+x.role),x.id)));sel.value=s.spaceId;txt("#teamLabel",s.spaceName+(s.personal?"":" · "+s.role));if(!handled){handled=true;const pending=rec().pending;if(pending.invite){setTimeout(()=>previewInvite(pending.invite).catch(e=>{rec().clearPending("invite");teams().catch(()=>{});err("#teamDialog",e.message)}),0)}else{try{if(sessionStorage.getItem("todo-welcome")==="1"){sessionStorage.removeItem("todo-welcome");setTimeout(()=>open("#welcomeDialog"),0)}}catch{}}}presence(s)}
let lastPresence=0,lastSpace="",presenceBusy=false,lastSuccess=0,presenceSignature="";
function showPresence(s,names){
 const root=$("#presenceIndicator");if(!root)return;
 const enabled=!!s?.presenceEnabled&&!s?.personal&&names.length>0;
 const signature=enabled?JSON.stringify([s.spaceId,names,names.map(n=>s.data.avatars?.[n]||"")]):"";
 if(signature===presenceSignature&&root.classList.contains("hidden")===!enabled)return;
 presenceSignature=signature;root.replaceChildren();root.classList.toggle("hidden",!enabled);
 if(!enabled){root.setAttribute("aria-label","No active teammates");return}
 for(const n of names.slice(0,4)){const a=document.createElement("span");a.className="avatar";a.title=n+" active now";setPhoto(a,n,s.data.avatars?.[n]);root.append(a)}
 if(names.length>4){const x=document.createElement("span");x.textContent="+"+(names.length-4);root.append(x)}
 root.setAttribute("aria-label",names.length+" teammates active");
}
function presence(s=state()){
 const now=Date.now(),sid=s?.spaceId||"";
 if(sid!==lastSpace){lastSpace=sid;lastPresence=0;lastSuccess=0;showPresence(null,[])}
 if(!s?.presenceEnabled||s.personal||document.visibilityState!=="visible"){showPresence(null,[]);return}
 if(now-lastSuccess>=3000)showPresence(null,[]);
 if(presenceBusy||now-lastPresence<950)return;
 lastPresence=now;presenceBusy=true;
 api("presence",{spaceId:sid},"POST",2500).then(r=>{
 const current=state();if(current?.spaceId===sid&&current.presenceEnabled&&!current.personal&&document.visibilityState==="visible"){lastSuccess=Date.now();showPresence(current,r.active||[])}
 }).catch(()=>{if(state()?.spaceId===sid&&Date.now()-lastSuccess>=3000)showPresence(null,[])}).finally(()=>presenceBusy=false);
}
setInterval(()=>presence(),1000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible")showPresence(null,[]);else{lastPresence=0;presence()}});
window.todoAccount={setup,onState,backup};
})();