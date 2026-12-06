(()=>{"use strict";if(window.todoInviteRedirecting)return;
const $=s=>document.querySelector(s),app=()=>window.todoApp,state=()=>app()?.getState(),rec=()=>window.todoRecovery;
async function api(op,p,method="POST",timeout=25000){if(state()?.guest)throw Error("Sign in to use account and team features.");const url=new URL("/api/"+op,location.origin);if(method==="GET"&&p)for(const [k,v] of Object.entries(p))url.searchParams.set(k,v);const r=await fetch(url,{method,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:method==="GET"?undefined:JSON.stringify(p||{}),signal:AbortSignal.timeout(timeout)});let out;try{out=await r.json()}catch{throw Error("Service unavailable")}if(!r.ok){const e=Error(out.error||"Request failed");e.status=r.status;throw e}return out}
const txt=(id,value)=>$(id).textContent=value,hidden=(id,on)=>$(id).classList.toggle("hidden",on);
const ask=(title,message,confirmLabel,danger=false)=>window.todoConfirm({title,message,confirmLabel,danger});
function err(id,value=""){const el=$(id+" .dialog-error");if(el){el.classList.remove("success-status");el.textContent=value}}
function open(id){for(const d of document.querySelectorAll("dialog[open]"))if("#"+d.id!==id)d.close();err(id);if(!$(id).open)$(id).showModal()}
function run(id,fn){return async e=>{e?.preventDefault();const b=e?.submitter||e?.currentTarget;if(b?.dataset?.pending)return;if(b){b.dataset.pending="1";if(b.tagName==="BUTTON")b.disabled=true}err(id);try{await fn(e)}catch(e){err(id,e.message)}finally{if(b){delete b.dataset.pending;if(b.tagName==="BUTTON")b.disabled=false}}}}
const formData=f=>Object.fromEntries(new FormData(f)),space=()=>state()?.spaceId,role=()=>state()?.role,canManage=()=>["owner","admin"].includes(role())&&!state()?.personal;
const link=(key,value,extra={})=>location.origin+(key==="invite"?"/invite/?card=3#":"/#")+new URLSearchParams({[key]:value,...extra});
function button(label,fn,klass="secondary"){const b=document.createElement("button");b.type="button";b.textContent=label;b.className=klass;b.onclick=fn;return b}
function line(root,text,...buttons){const d=document.createElement("div"),s=document.createElement("span");s.textContent=text;d.append(s,...buttons);root.append(d);return d}
function listEmpty(root,text){if(!root.children.length){const p=document.createElement("p");p.className="muted small-copy";p.textContent=text;root.append(p)}}
async function copy(id){const i=$(id);try{await navigator.clipboard.writeText(i.value)}catch{i.select()}}
function setup(required=false){open("#setupDialog");const d=$("#setupDialog"),f=$("#setupForm");f.reset();rec().initQuestions(f);rec().stepForm(f,{setup:true});d.querySelector("[data-close]").classList.toggle("hidden",required);d.dataset.required=String(required)}
$("#setupDialog").addEventListener("cancel",e=>{if(e.currentTarget.dataset.required==="true")e.preventDefault()});
$("#setupLogout").onclick=async()=>{try{await api("logout",{})}finally{location.reload()}};
$("#setupForm").onsubmit=run("#setupDialog",async e=>{const f=e.currentTarget,p=formData(f);p.questions=rec().questions(f);const out=await api("setup",p);f.reset();$("#setupDialog").close();rec().showCode(out.recoveryCode,()=>location.reload())});
function setPhoto(el,n,src){el.replaceChildren(document.createTextNode(n.slice(0,2).toUpperCase()));if(typeof src==="string"&&src.startsWith("/api/avatar?")){const img=document.createElement("img");img.className="avatar-photo";img.src=src;img.alt="";img.onerror=()=>img.remove();el.append(img)}}
function account(){const s=state();if(!s)return;open("#accountDialog");paintTheme();txt("#accountName",s.user);txt("#accountRole",s.platformAdmin?"Platform administrator":"Your account");setPhoto($("#accountAvatar"),s.user,s.data.avatars?.[s.user]);hidden("#adminUsers",!s.platformAdmin);hidden("#accountBackup",!!s.guest);hidden("#changeRecovery",!!s.guest);$("#avatarForm").reset();$(".account-photo-editor").open=false}
$("#profile").onclick=$("#settings").onclick=$("#sidebarSettings").onclick=()=>{$("#sidebar").classList.remove("open");account()};
$("#changeRecovery").onclick=()=>setup(false);
async function encodeAvatar(file){if(!file||file.size>8*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Choose a JPEG, PNG or WebP image under 8 MB.");const bitmap=await createImageBitmap(file);try{if(bitmap.width*bitmap.height>40000000)throw Error("Image dimensions too large");const side=Math.min(bitmap.width,bitmap.height),canvas=document.createElement("canvas");canvas.width=canvas.height=256;canvas.getContext("2d").drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);for(const quality of [.8,.65,.45,.3]){const out=canvas.toDataURL("image/webp",quality);if(out.startsWith("data:image/webp;")&&out.length<87000)return out}throw Error("Could not optimize image")}finally{bitmap.close()}}
$("#avatarForm").onsubmit=run("#accountDialog",async e=>{const file=e.currentTarget.elements.image.files[0];await api("profile",{avatar:await encodeAvatar(file)});await app().refresh();account();err("#accountDialog","Picture saved.")});
$("#removeAvatar").onclick=run("#accountDialog",async()=>{await api("profile",{avatar:null});await app().refresh();account()});
$("#switchWorkspace").onclick=()=>{
 const s=state();if(!s||s.guest)return;
 open("#workspacePicker");
 const root=$("#workspaceChoices");root.replaceChildren();
 for(const item of s.spaces||[]){
  const control=button("",async()=>{if(item.id===s.spaceId){$("#workspacePicker").close();return}if(await app().switchSpace(item.id))$("#sidebar").classList.remove("open")});
  const name=document.createElement("strong"),roleLabel=document.createElement("small");
  name.textContent=item.name;roleLabel.textContent=item.id===s.spaceId?"Current":item.personal?"Personal":item.role;
  control.append(name,roleLabel);root.append(control);
 }
};
const themeButtons=[...document.querySelectorAll("[data-theme-choice]")],themePicker=$("#accountThemePicker");
function paintTheme(){for(const b of themeButtons)b.setAttribute("aria-pressed",String(b.dataset.themeChoice===themePicker.value))}
themeButtons.forEach(b=>b.onclick=()=>{themePicker.value=b.dataset.themeChoice;themePicker.dispatchEvent(new Event("change"));paintTheme()});
document.addEventListener("DOMContentLoaded",()=>queueMicrotask(paintTheme));
window.addEventListener("storage",e=>{if(e.key==="overspill-todo-theme")queueMicrotask(paintTheme)});
function parseInvite(value){
 let v=String(value||"").trim();if(/^[a-f0-9]{48}$/.test(v))return v;
 try{const u=new URL(v);if(u.origin===location.origin){v=new URLSearchParams(u.hash.slice(1)).get("invite")||"";if(/^[a-f0-9]{48}$/.test(v))return v}}catch{}
 throw Error("Paste a valid invitation link or code.");
}
function returnToInvite(token){location.replace(link("invite",token))}
function offerInvitation(){
 const token=rec()?.pending.invite;if(!token)return;
 let mode="";try{mode=sessionStorage.getItem("todo-invite-auth")||""}catch{}
 if(mode==="signup"){
  try{sessionStorage.setItem("todo-invite-auth","signin")}catch{}
  if(!$("#authDialog").open)rec().openAuth("register");
  return;
 }
 if(mode==="signin")return;
 returnToInvite(token);
}
$("#joinTeamForm").onsubmit=run("#teamDialog",e=>{location.assign(link("invite",parseInvite(formData(e.currentTarget).invite)))});
const TEAM_SETTINGS="#teamSettingsDialog";
const teamPanelButtons=[...document.querySelectorAll("[data-team-panel]")];
let discoveryRun=0;
function paintPublicTeams(results=null){
 const root=$("#discoverList"),s=state();root.replaceChildren();
 const ours=(s?.spaces||[]).filter(t=>!t.personal&&t.discoverable);
 const oursById=new Set(ours.map(t=>t.id));
 const entries=new Map((results===null?ours.map(t=>({...t,joined:true})):results).filter(t=>t?.id&&typeof t.name==="string").map(t=>[t.id,{...t,joined:t.joined===true||oursById.has(t.id)}]));
 for(const t of entries.values()){
  const role=t.joinRole==="editor"?"editor":"viewer";
  const item=document.createElement("div"),who=document.createElement("div"),logo=document.createElement("span"),labels=document.createElement("span"),name=document.createElement("strong"),detail=document.createElement("small");
  item.className="public-team-row";who.className="public-team-identity";logo.className="public-team-logo";logo.setAttribute("aria-hidden","true");
  const initials=t.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase()||"T";
  logo.textContent=initials;
  if(t.avatar==="/overspill-mark.svg"||/^[a-f0-9-]{36}$/i.test(t.id)&&t.avatar==="/api/public_team_avatar?spaceId="+t.id){
   const img=document.createElement("img");img.src=t.avatar;img.alt="";img.loading="lazy";img.decoding="async";
   img.onerror=()=>{logo.textContent=initials};logo.replaceChildren(img);
  }
  name.textContent=t.name;const count=Number.isSafeInteger(t.memberCount)&&t.memberCount>=0?new Intl.NumberFormat().format(t.memberCount)+(t.memberCount===1?" member":" members"):"";
  detail.textContent=[count,t.joined?"You’re in":role==="editor"?"Can look and edit":"Can look"].filter(Boolean).join(" · ");
  labels.append(name,detail);who.append(logo,labels);item.append(who);root.append(item);
  if(t.joined)item.append(button(t.id===s?.spaceId?"Current team":"Open",async()=>{
   if(t.id===space())$("#teamDialog").close();else await app().switchSpace(t.id);
  }));
  else item.append(button("Join",run("#teamDialog",async()=>{
   if(!await ask("Join "+t.name+"?",role==="editor"?"You’ll be able to see and change tasks.":"You’ll be able to look at tasks, but not change them.","Join team"))return;
   try{
    const v=await api("discover_join",{spaceId:t.id,expectedRole:role});await app().switchSpace(v.spaceId);
   }catch(e){if(e.status===409){await discover();throw Error("Who can join has changed. Check the team and try again.")}throw e}
  })));
 }
}
async function discover(){
 const root=$("#discoverList"),runId=++discoveryRun;
 paintPublicTeams();listEmpty(root,"Looking for public teams…");
 try{
  const r=await api("discover",{},"GET");
  if(runId!==discoveryRun)return;
  paintPublicTeams(r.teams||[]);
  listEmpty(root,"No public teams yet. If you have an invite, use Join by link.");
 }catch{
  if(runId!==discoveryRun)return;
  paintPublicTeams();line(root,"Couldn’t load more teams.",button("Try again",discover));
 }
}
function showTeamPanel(name){
 err("#teamDialog");
 for(const b of teamPanelButtons)b.setAttribute("aria-pressed",String(b.dataset.teamPanel===name));
 for(const section of document.querySelectorAll("[data-team-content]"))section.hidden=section.dataset.teamContent!==name;
 if(name==="discover")return discover();
 if(name==="create"&&!$("#createTeamForm [data-pending]"))setToggle(createPublic,false);
}
teamPanelButtons.forEach(b=>b.onclick=()=>showTeamPanel(b.dataset.teamPanel));
function teams(panel="discover"){open("#teamDialog");return showTeamPanel(panel)}
let invitesRun=0, recentInvite=null;
const inviteNotice=message=>txt("#copyInviteStatus",message);
async function copyTeamInvite(row,token){
 const url=link("invite",token);
 try{await navigator.clipboard.writeText(url);row.querySelector(".invite-copy-fallback")?.remove();inviteNotice("Link copied.")}
 catch{
  let input=row.querySelector(".invite-copy-fallback");
  if(!input){input=document.createElement("input");input.className="invite-copy-fallback";input.readOnly=true;input.setAttribute("aria-label","Invitation link");row.append(input)}
  input.value=url;input.focus();input.select();inviteNotice("Copy the selected link.");
 }
}
function renderInviteRows(rows,sid){
 const root=$("#inviteList");root.replaceChildren();
 const now=Date.now(),format=new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",year:"numeric"});
 for(const i of rows){
  if(i.revoked)continue;
  const expiry=new Date(i.expires_at),expired=expiry.getTime()<=now,usedUp=i.uses>=i.max_uses,inactive=expired||usedUp;
  const row=document.createElement("li"),details=document.createElement("div"),top=document.createElement("div"),label=document.createElement("strong"),status=document.createElement("span"),meta=document.createElement("small"),actions=document.createElement("div");
  row.className="invite-row";details.className="invite-row-details";top.className="invite-row-top";status.className="invite-row-status";actions.className="invite-row-actions";
  label.textContent=String(i.role||"member").replace(/^./,c=>c.toUpperCase());status.textContent=expired?"Expired":usedUp?"Used up":"Active";status.dataset.active=String(!inactive);
  const date=Number.isFinite(expiry.getTime())?format.format(expiry):"";
  meta.textContent=i.uses+"/"+i.max_uses+" used"+(date?" · "+(expired?"Expired ":"Expires ")+date:"");
  const token=i.token||(recentInvite?.id===i.id?recentInvite.token:null);
  if(!inactive&&typeof token==="string"&&/^[a-f0-9]{48}$/.test(token))actions.append(button("Copy link",()=>copyTeamInvite(row,token)));
  if(role()==="owner"||i.role!=="admin")actions.append(button("Revoke",run(TEAM_SETTINGS,async()=>{
   if(!await ask("Turn off this invite?","People with this link can no longer use it to join.","Turn off link",true))return;
   await api("invite_revoke",{spaceId:sid,inviteId:i.id});
   if(recentInvite?.id===i.id)recentInvite=null;
   row.remove();inviteNotice("Invite revoked.");await invites();
  }),"invite-revoke"));
  top.append(label,status);details.append(top,meta);row.append(details);if(actions.childElementCount)row.append(actions);root.append(row);
 }
}
async function invites(){
 const sid=space(),runId=++invitesRun,root=$("#inviteList");root.setAttribute("aria-busy","true");
 const appendMessage=(message,retry=false)=>{const li=document.createElement("li");li.className="invite-list-message";li.textContent=message;if(retry)li.append(button("Try again",invites));root.append(li)};
 if(!root.children.length)appendMessage("Loading invitations…");
 try{
  const r=await api("invite_list",{spaceId:sid},"GET");if(space()!==sid||runId!==invitesRun)return;
  renderInviteRows(r.invites||[],sid);
  if(!root.children.length)appendMessage("No invitations yet.");
 }catch{
  if(space()!==sid||runId!==invitesRun)return;
  if(recentInvite?.space_id===sid)renderInviteRows([recentInvite],sid);else root.replaceChildren();
  appendMessage("Could not load the invite list.",true);
 }finally{if(runId===invitesRun)root.setAttribute("aria-busy","false")}
}
async function bans(){
 if(!canManage())return;
 const sid=space(),root=$("#banList");root.replaceChildren();listEmpty(root,"Loading banned members…");
 try{
  const r=await api("ban_list",{spaceId:sid},"GET");if(space()!==sid)return;
  root.replaceChildren();
  for(const b of r.bans||[])line(root,b.username,...(role()!=="owner"&&b.previousRole==="admin"?[]:[button("Unban",run(TEAM_SETTINGS,async()=>{
   if(!await ask("Let "+b.username+" join again?","This removes their ban. It doesn’t add them back to the team.","Remove ban"))return;
   await api("member_unban",{spaceId:sid,accountId:b.id});await bans();
  }))]));
  listEmpty(root,"No banned members.");
 }catch{if(space()===sid){root.replaceChildren();line(root,"Could not load banned members.",button("Try again",bans))}}
}
function renderMembers(){
 const root=$("#memberManage"),s=state();
 root.replaceChildren();if(!s||!canManage())return;
 for(const m of s.memberDetails||[]){
  const editable=m.username!==s.user&&m.role!=="owner"&&(m.role!=="admin"||s.canManageAdmin===true),moderatable=editable;
  const row=document.createElement("div"),identity=document.createElement("div"),profile=document.createElement("span"),label=document.createElement("div"),name=document.createElement("strong"),roleLabel=document.createElement("small");
  row.className="member-row";identity.className="member-identity";profile.className="avatar";
  setPhoto(profile,m.username,s.data.avatars?.[m.username]);name.textContent=m.username+(m.username===s.user?" (you)":"");roleLabel.textContent=m.role[0].toUpperCase()+m.role.slice(1);label.append(name,roleLabel);identity.append(profile,label);
  row.append(identity);root.append(row);
  if(!editable)continue;
  const controls=document.createElement("div");controls.className="member-role-controls";
  const select=document.createElement("select");select.setAttribute("aria-label","Role for "+m.username);
  for(const r of(s.role==="owner"?["owner","admin","editor","viewer"]:["admin","editor","viewer"]))select.add(new Option(r[0].toUpperCase()+r.slice(1),r));
  select.value=m.role;
  const save=button("Save role",async()=>{
   const next=select.value;if(next===m.role||save.disabled||space()!==s.spaceId||!canManage())return;
   save.disabled=true;select.disabled=true;save.textContent="Saving…";
   err(TEAM_SETTINGS);
   try{
    await api("member_role",{spaceId:s.spaceId,accountId:m.id,role:next});
    await app().refresh();
    if(space()===s.spaceId){
     renderMembers();
     const updated=[...root.querySelectorAll("select")].find(el=>el.getAttribute("aria-label")==="Role for "+m.username);
     if(updated)updated.focus();else $("[data-settings-panel=members]").focus();
     err(TEAM_SETTINGS,m.username+" is now "+next+".");$(TEAM_SETTINGS+" .dialog-error").classList.add("success-status");
    }
   }catch(e){
    if(space()===s.spaceId){
     select.value=m.role;select.disabled=false;save.textContent="Save role";save.hidden=true;save.disabled=false;
     select.focus();err(TEAM_SETTINGS,e.message||"Could not change this role. Try again.");
    }
   }
  });
  save.hidden=true;save.setAttribute("aria-label","Save role for "+m.username);
  select.onchange=()=>{err(TEAM_SETTINGS);save.hidden=select.value===m.role};
  controls.append(select,save);
  const actions=document.createElement("div");actions.className="member-actions";
  if(moderatable)for(const [label,operation,description] of [["Kick","member_remove","They can rejoin with an eligible invite or through discovery."],["Ban","member_ban","They will be removed and cannot rejoin unless unbanned."]]){
   const b=button(label,run(TEAM_SETTINGS,async()=>{
    if(!await ask(label+" "+m.username+"?",description,label,true))return;
    await api(operation,{spaceId:s.spaceId,accountId:m.id});await app().refresh();renderMembers();
    if(operation==="member_ban"&&$(".team-bans").open)await bans()
   }),label==="Ban"?"danger":"secondary");b.setAttribute("aria-label",label+" "+m.username);actions.append(b);
  }
  row.append(controls);if(actions.childElementCount)row.append(actions);
 }
}
const teamPhotoForm=$("#teamPhotoForm"),teamPhotoInput=teamPhotoForm.elements.image;
const teamPhotoSave=teamPhotoForm.querySelector("[type=submit]"),teamPhotoRemove=$("#removeTeamPhoto");
let teamPhotoSaved=null,teamPhotoDraft=null,teamPhotoRun=0,teamPhotoBusy=false;
function safeTeamPhoto(value){
 if(value==="/overspill-mark.svg")return value;
 return typeof value==="string"&&value.length<=90000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:null;
}
function renderTeamPhoto(){
 const s=state(),preview=$("#teamPhotoPreview"),photo=teamPhotoDraft||teamPhotoSaved;
 const initial=Array.from(s?.spaceName||"Team")[0].toUpperCase();
 preview.replaceChildren(document.createTextNode(initial));
 if(photo){preview.textContent="";const img=document.createElement("img");img.src=photo;img.alt="";img.onerror=()=>{preview.textContent=initial};preview.append(img)}
 teamPhotoInput.disabled=teamPhotoBusy;
 teamPhotoSave.disabled=teamPhotoBusy||!teamPhotoDraft;
 teamPhotoRemove.disabled=teamPhotoBusy;
 hidden("#removeTeamPhoto",!teamPhotoSaved||teamPhotoSaved==="/overspill-mark.svg");
}
function resetTeamPhoto(s){
 teamPhotoRun++;teamPhotoBusy=false;teamPhotoSaved=safeTeamPhoto(s.teamAvatar);teamPhotoDraft=null;
 teamPhotoForm.reset();txt("#teamPhotoStatus","");renderTeamPhoto();
}
teamPhotoInput.onchange=async()=>{
 const gen=++teamPhotoRun,sid=space(),file=teamPhotoInput.files[0];
 teamPhotoDraft=null;txt("#teamPhotoStatus",file?"Preparing preview…":"");renderTeamPhoto();
 if(!file)return;
 try{
  const value=await encodeAvatar(file);
  if(gen!==teamPhotoRun||sid!==space()||!$(TEAM_SETTINGS).open)return;
  teamPhotoDraft=safeTeamPhoto(value);
  if(!teamPhotoDraft)throw Error("Could not prepare this picture.");
  txt("#teamPhotoStatus","Preview ready. Save photo to apply it.");
 }catch(error){
  if(gen!==teamPhotoRun||sid!==space())return;
  teamPhotoForm.reset();txt("#teamPhotoStatus",error.message||"Could not open that photo.");
 }finally{if(gen===teamPhotoRun&&sid===space())renderTeamPhoto()}
};
async function saveTeamPhoto(value){
 const sid=space();if(!canManage()||teamPhotoBusy)return;
 teamPhotoBusy=true;const gen=++teamPhotoRun;renderTeamPhoto();
 txt("#teamPhotoStatus",value?"Saving photo…":"Removing photo…");
 try{
  const out=await api("team_settings",{spaceId:sid,avatar:value});
  if(gen!==teamPhotoRun||sid!==space())return;
  teamPhotoSaved=safeTeamPhoto(out.teamAvatar);teamPhotoDraft=null;teamPhotoForm.reset();
  txt("#teamPhotoStatus",value?"Team photo saved.":"Team photo removed.");
  await app().refresh();
 }catch(error){
  if(gen===teamPhotoRun&&sid===space())txt("#teamPhotoStatus",error.message||"Could not update the team photo. Try again.");
 }finally{if(gen===teamPhotoRun&&sid===space()){teamPhotoBusy=false;renderTeamPhoto()}}
}
teamPhotoForm.onsubmit=e=>{e.preventDefault();if(teamPhotoDraft)void saveTeamPhoto(teamPhotoDraft)};
teamPhotoRemove.onclick=async()=>{if(teamPhotoSaved&&teamPhotoSaved!=="/overspill-mark.svg"&&await ask("Remove team photo?","It will no longer show on team invites.","Remove photo",true))await saveTeamPhoto(null)};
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
 hidden("#teamDanger",!manager);$("#inviteList").replaceChildren();recentInvite=null;
 $("#teamDanger").open=false;$(".team-bans").open=false;inviteNotice("");
 if(manager){
  const f=$("#teamSettingsForm");f.elements.name.value=s.spaceName;paintPublicSettings(s);paintPresence(s);
  const invite=$("#inviteForm");invite.reset();invite.elements.role.querySelector('[value="admin"]').disabled=s.role!=="owner";
  const del=$("#deleteTeamForm");del.reset();del.querySelector("button").disabled=true;txt("#deleteTeamName",s.spaceName);
  resetTeamPhoto(s);renderMembers();showSettingsPanel("general");
 }
}
$(".team-bans").addEventListener("toggle",e=>{if(e.currentTarget.open&&$(TEAM_SETTINGS).open)void bans()});
$("#manageTeams").onclick=()=>teams();
$("#currentTeamSettings").onclick=teamSettings;
const createPublic=$("#createPublicSwitch"),publicToggle=$("#publicTeamSwitch"),presenceToggle=$("#presenceSwitch");
const toggleOn=b=>b.getAttribute("aria-checked")==="true";
const setToggle=(b,on)=>b.setAttribute("aria-checked",String(!!on));
createPublic.onclick=()=>setToggle(createPublic,!toggleOn(createPublic));
$("#createTeamForm").onsubmit=run("#teamDialog",async e=>{
 const form=e.currentTarget,p=formData(form);p.discoverable=toggleOn(createPublic);
 createPublic.disabled=true;
 try{const r=await api("team_create",p);form.reset();setToggle(createPublic,false);await app().switchSpace(r.spaceId)}
 finally{createPublic.disabled=false}
});
const publicTeamText=on=>on?"Your team is listed under Public teams.":"Your team is hidden from Public teams.";
const publicControls=$("#teamSettingsForm").elements,publicRole=value=>value==="editor"?"editor":"viewer";
function paintPublicSettings(s){
 setToggle(publicToggle,s.discoverable);
 publicControls.publicJoinRole.value=publicRole(s.publicJoinRole);
 $("#publicJoinSettings").hidden=!s.discoverable;
 txt("#publicTeamStatus",publicTeamText(!!s.discoverable));
}
let publicSettingsBusy=false;
async function savePublicSettings(changed){
 if(publicSettingsBusy)return;
 const s=state(),sid=s?.spaceId,wasPublic=!!s?.discoverable,wasRole=publicRole(s?.publicJoinRole),
       nextPublic=changed==="visibility"?toggleOn(publicToggle):wasPublic,
       nextRole=changed==="role"?publicRole(publicControls.publicJoinRole.value):wasRole;
 if(!canManage()||!sid){if(s)paintPublicSettings(s);return}
 publicSettingsBusy=true;
 try{
  if(nextPublic&&nextRole==="editor"&&(!wasPublic||wasRole!=="editor")){
   if(!await ask("Let anyone who joins edit?","People who find this team can join and change its tasks. This only affects new people.","Allow editing",true)){paintPublicSettings(s);return}
  }
  publicToggle.disabled=publicControls.publicJoinRole.disabled=true;
  txt("#publicTeamStatus","Saving…");
  const r=await api("team_settings",{spaceId:sid,...(changed==="role"?{publicJoinRole:nextRole}:{discoverable:nextPublic})});
  if(space()===sid){
   const current=state();current.discoverable=typeof r.discoverable==="boolean"?r.discoverable:nextPublic;
   current.publicJoinRole=publicRole(r.publicJoinRole||nextRole);
   const memberSpace=current.spaces?.find(t=>t.id===sid);if(memberSpace)memberSpace.discoverable=current.discoverable;
   paintPublicSettings(current);
   if(changed==="role")txt("#publicTeamStatus",current.publicJoinRole==="editor"?"New people can edit tasks.":"New people can look, but can’t edit tasks.");
   await app().refresh();
  }
 }catch{if(space()===sid){paintPublicSettings(s);txt("#publicTeamStatus","Didn’t save. Try again.")}}
 finally{publicSettingsBusy=false;publicToggle.disabled=publicControls.publicJoinRole.disabled=false}
}
publicToggle.onclick=()=>{if(!publicSettingsBusy){setToggle(publicToggle,!toggleOn(publicToggle));void savePublicSettings("visibility")}};
publicControls.publicJoinRole.onchange=()=>void savePublicSettings("role");
function paintPresence(s){
 setToggle(presenceToggle,s.presenceEnabled);
 txt("#presenceTeamStatus",s.presenceEnabled?"Teammates can see who’s here.":"Who’s here is hidden.");
}
presenceToggle.onclick=async()=>{
 const s=state(),sid=s?.spaceId;if(!sid||!canManage()||presenceToggle.disabled)return;
 const next=!toggleOn(presenceToggle);setToggle(presenceToggle,next);presenceToggle.disabled=true;txt("#presenceTeamStatus","Saving…");
 try{
  await api("team_settings",{spaceId:sid,presence:next});
  if(space()===sid){state().presenceEnabled=next;paintPresence(state());await app().refresh()}
 }catch{if(space()===sid){paintPresence(s);txt("#presenceTeamStatus","Didn’t save. Try again.")}}
 finally{presenceToggle.disabled=false}
};
$("#teamSettingsForm").onsubmit=run(TEAM_SETTINGS,async e=>{
 const f=e.currentTarget;if(!canManage())return;
 await api("team_settings",{spaceId:space(),name:f.elements.name.value});
 await app().refresh();const s=state();if(s){
  txt("#currentTeamName",s.spaceName+" settings");txt("#deleteTeamName",s.spaceName);$("#deleteTeamForm").reset();$("#deleteTeamForm button").disabled=true;
 }
 err(TEAM_SETTINGS,"Team settings saved.");$(TEAM_SETTINGS+" .dialog-error").classList.add("success-status");
});
$("#inviteForm").onsubmit=run(TEAM_SETTINGS,async e=>{
 if(!canManage())return;
 const p=formData(e.currentTarget);p.spaceId=space();inviteNotice("");
 const r=await api("invite_create",p);
 if(p.spaceId!==space())return;
 recentInvite={id:r.inviteId??r.id,token:r.token,expires_at:r.expiresAt,role:p.role,space_id:p.spaceId,uses:0,max_uses:Number(p.maxUses)};
 inviteNotice("Invite created.");await invites();
});
function personalSpace(s){return s?.spaces?.find(x=>x.personal)?.id}
$("#leaveTeam").onclick=run(TEAM_SETTINGS,async()=>{
 const s=state(),fallback=personalSpace(s);if(!s||s.personal||canManage()||!fallback)return;
 if(!await ask("Leave "+s.spaceName+"?","This team will disappear from your list.","Leave team",true))return;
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
async function adminList(){const r=await api("admin_list",{},"GET"),root=$("#adminList");root.replaceChildren();for(const a of r.accounts)line(root,a.username+(a.admin?" · admin":a.disabled?" · disabled":a.active?"":" · pending"),...(a.admin?[]:[button(a.disabled?"Enable":"Disable",run("#adminDialog",async()=>{if(await ask((a.disabled?"Enable ":"Disable ")+a.username+"?",a.disabled?"They can sign in again.":"They won’t be able to sign in.",a.disabled?"Enable account":"Disable account",!a.disabled)){await api("admin_disable",{accountId:a.id,disabled:!a.disabled});await adminList()}}))]))}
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
 resetImport(s);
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
const importForm=$("#importForm"),importScope=$("#importScope"),importSpace=$("#importSpace"),importProject=$("#importProject"),importFile=importForm.elements.file,importButton=$("#importCopies");
let importTarget=null,importOptions=[],importBackup=null,importRequest=0,importRead=0,importBusy=false;
const editableSpace=x=>!!x&&["owner","admin","editor"].includes(x.role);
function importControls(){
 const account=importBackup?.kind==="account"&&importBackup.format==="overspill-todo";
 $("#importTarget").hidden=account;
 importButton.disabled=importBusy||!importBackup||(!account&&(!importTarget||(importScope.value==="project"&&!importProject.value)));
 importButton.textContent=importBusy?"Importing…":account?"Restore private copies":"Import copies";
 for(const el of [importFile,importScope,importSpace,importProject,$("#backupDialog [data-close]")])el.disabled=importBusy;
}
$("#backupDialog").addEventListener("cancel",e=>{if(importBusy)e.preventDefault()});
function importDestinationStatus(){
 if(!importTarget)return;
 const project=importScope.value==="project",option=importProject.selectedOptions[0];
 txt("#importDestination",project?(option?.value?"Selected project: "+option.textContent+". All tasks go into this project.":"No editable projects here. Choose another workspace."):
  "Selected workspace: "+(importTarget.personal?"Personal":importTarget.spaceName)+". Projects and tasks are added as copies.");
}
async function chooseImportSpace(sid,selectProject=""){
 const gen=++importRequest;importTarget=null;importProject.replaceChildren();$("#retryImportTargets").hidden=true;
 txt("#importDestination",sid?"Checking the destination…":"No editable destination is available.");
 importControls();if(!sid)return;
 try{
  const destination=await api("state",{spaceId:sid},"GET");
  if(gen!==importRequest)return;
  if(destination.spaceId!==sid||!editableSpace(destination)||!Number.isSafeInteger(destination.revision))throw Error("You no longer have edit access here.");
  importTarget=destination;
  if(importScope.value==="project"){
   const projects=destination.data?.projects||[];
   importProject.replaceChildren(new Option(projects.length?"Choose a project":"No projects", ""),...projects.map(x=>new Option(x.name,x.id)));
   if(projects.some(x=>x.id===selectProject))importProject.value=selectProject;
  }
  importDestinationStatus();
 }catch(e){
  if(gen===importRequest){txt("#importDestination",e.message||"Couldn’t load the destination.");$("#retryImportTargets").hidden=false}
 }finally{if(gen===importRequest)importControls()}
}
function chosenImportSpace(){
 return importScope.value==="personal"?importOptions.find(x=>x.personal)?.id:importSpace.value;
}
function paintImportScope(){
 const kind=importScope.value,ex=importSpace.value;
 const choices=kind==="team"?importOptions.filter(x=>!x.personal):importOptions;
 importSpace.replaceChildren(...choices.map(x=>new Option(x.personal?"Personal":x.name,x.id)));
 if(choices.some(x=>x.id===ex))importSpace.value=ex;
 else if(choices.some(x=>x.id===space())&&kind==="team")importSpace.value=space();
 $("#importSpaceLabel").hidden=kind==="personal";$("#importSpaceTitle").textContent=kind==="team"?"Team":"Project workspace";
 $("#importProjectLabel").hidden=kind!=="project";
 void chooseImportSpace(chosenImportSpace());
}
function resetImport(s){
 importRequest++;importRead++;importForm.reset();importBackup=null;importBusy=false;importTarget=null;txt("#importFileStatus","");
 importOptions=(s.spaces||[]).filter(editableSpace);importScope.querySelector('[value="personal"]').disabled=!importOptions.some(x=>x.personal);
 importScope.querySelector('[value="team"]').disabled=!importOptions.some(x=>!x.personal);
 importScope.value=importOptions.some(x=>x.personal)?"personal":"team";paintImportScope();
}
importScope.onchange=paintImportScope;
importSpace.onchange=()=>void chooseImportSpace(chosenImportSpace());
importProject.onchange=()=>{importDestinationStatus();importControls()};
$("#retryImportTargets").onclick=()=>void chooseImportSpace(chosenImportSpace());
importFile.onchange=async()=>{
 const gen=++importRead,file=importFile.files[0];importBackup=null;txt("#importFileStatus","");err("#backupDialog");importControls();
 if(!file)return;
 if(file.size>1800000){txt("#importFileStatus","Choose a JSON backup smaller than 1.8 MB.");return}
 try{
  const data=JSON.parse(await file.text());if(gen!==importRead)return;
  if(!data||typeof data!=="object"||Array.isArray(data)||(data.format==="overspill-todo"&&String(data.version)!=="2"))throw Error("Not a supported Todo backup.");
  if(data.kind==="account"&&data.format==="overspill-todo"&&Array.isArray(data.spaces)){
   importBackup=data;txt("#importFileStatus","Full account backup. This restores Personal and creates separate private copies of its teams.");
  }else{
   const payload=data.format==="overspill-todo"?data.data:data;
   if(!Array.isArray(payload?.tasks)||!Array.isArray(payload?.projects))throw Error("No tasks or projects were found in this Todo backup.");
   importBackup=data;txt("#importFileStatus",payload.tasks.length+" tasks and "+payload.projects.length+" projects in this file.");
  }
 }catch(e){if(gen===importRead)txt("#importFileStatus",e instanceof SyntaxError?"This file isn’t valid JSON.":e.message)}
 finally{if(gen===importRead)importControls()}
};
importForm.onsubmit=async e=>{
 e.preventDefault();if(importButton.disabled||!importBackup||importBusy)return;
 const backup=importBackup,target=importTarget,account=backup.kind==="account"&&backup.format==="overspill-todo";
 const projectId=importScope.value==="project"?importProject.value:undefined;
 const projectName=importProject.selectedOptions[0]?.textContent||"",label=account?"private workspaces":projectId?projectName+" in "+(target.personal?"Personal":target.spaceName):target.personal?"Personal":target.spaceName;
 if(!await ask("Import into "+label+"?","This makes copies. Your existing tasks stay as they are.","Import copies"))return;
 importBusy=true;importControls();err("#backupDialog");
 try{
  const body=account?{backup}:{backup,spaceId:target.spaceId,revision:target.revision,...(projectId?{projectId}:{})};
  const r=await api("import",body);
  if(r?.spaceId===target?.spaceId&&Number.isSafeInteger(r.revision))importTarget=r;
  importRead++;importFile.value="";importBackup=null;txt("#importFileStatus","");
  const msg="Imported copies into "+label+".";
  err("#backupDialog",msg);$("#backupDialog .dialog-error").classList.add("success-status");
  if(account||target?.spaceId===space())await app().refresh();
 }catch(e){
  err("#backupDialog",e.status===409?"The destination changed. Review it and try again.":e.message);
  if(!account&&[403,404,409].includes(e.status))await chooseImportSpace(target.spaceId,projectId);
 }finally{importBusy=false;importControls()}
};
$("#welcomeTeams").onclick=()=>teams();$("#welcomePersonal").onclick=async()=>{const s=state();$("#welcomeDialog").close();if(s)await app().switchSpace(s.spaces.find(x=>x.personal).id)};
let handled=false;
function onState(s){if(!s)return;hidden("#currentTeamSettings",!!s.personal);txt("#pickedSpaceName",s.spaceName);txt("#pickedSpaceLabel",s.personal?"Workspace":"Team");txt("#teamLabel",s.personal?"":s.spaceName+" Members");if(!handled){handled=true;const pending=rec().pending;if(pending.invite){rec().markInviteAuthenticated(pending.invite);setTimeout(()=>returnToInvite(pending.invite),0)}else{try{if(sessionStorage.getItem("todo-welcome")==="1"){sessionStorage.removeItem("todo-welcome");setTimeout(()=>open("#welcomeDialog"),0)}}catch{}}}presence(s)}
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
window.todoAccount={setup,onState,backup,offerInvitation};
})();