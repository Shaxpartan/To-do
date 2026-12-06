(()=>{"use strict";
const $=s=>document.querySelector(s),app=()=>window.todoApp,state=()=>app()?.getState(),rec=()=>window.todoRecovery;
async function api(op,p,method="POST",timeout=25000){const url=new URL("/api/"+op,location.origin);if(method==="GET"&&p)for(const [k,v] of Object.entries(p))url.searchParams.set(k,v);const r=await fetch(url,{method,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:method==="GET"?undefined:JSON.stringify(p||{}),signal:AbortSignal.timeout(timeout)});let out;try{out=await r.json()}catch{throw Error("Service unavailable")}if(!r.ok)throw Error(out.error||"Request failed");return out}
const txt=(id,value)=>$(id).textContent=value,hidden=(id,on)=>$(id).classList.toggle("hidden",on);
function err(id,value=""){const el=$(id+" .dialog-error");if(el)el.textContent=value}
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
async function discover(){const r=await api("discover",{},"GET"),root=$("#discoverList");root.replaceChildren();for(const t of r.teams)line(root,t.name,button("Join",run("#teamDialog",async()=>{if(!confirm("Join "+t.name+" as a viewer?"))return;const v=await api("discover_join",{spaceId:t.id});await app().switchSpace(v.spaceId)})));listEmpty(root,"No discoverable teams. Use an invitation link instead.")}
async function invites(){const root=$("#inviteList");root.replaceChildren();const r=await api("invite_list",{spaceId:space()},"GET");for(const i of r.invites){const inactive=i.revoked||new Date(i.expires_at)<=new Date()||i.uses>=i.max_uses;line(root,i.role+" · "+i.uses+"/"+i.max_uses+" uses"+(inactive?" · inactive":" · expires "+new Date(i.expires_at).toLocaleDateString()),...(inactive?[]:[button("Revoke",run("#teamDialog",async()=>{await api("invite_revoke",{spaceId:space(),inviteId:i.id});await invites()}))]))}listEmpty(root,"No invitations yet.")}
function renderMembers(){const root=$("#memberManage"),s=state();root.replaceChildren();for(const m of s.memberDetails||[]){const editable=m.username!==s.user&&m.role!=="owner"&&(s.role==="owner"||m.role!=="admin");if(!editable){line(root,m.username+" · "+m.role);continue}const select=document.createElement("select");select.setAttribute("aria-label","Role for "+m.username);for(const r of (s.role==="owner"?["owner","admin","editor","viewer"]:["editor","viewer"]))select.add(new Option(r,r));select.value=m.role;select.onchange=run("#teamDialog",async()=>{if(!confirm("Change "+m.username+"'s role to "+select.value+"?")){select.value=m.role;return}await api("member_role",{spaceId:space(),accountId:m.id,role:select.value});await app().refresh();renderMembers()});line(root,m.username,select,button("Remove",run("#teamDialog",async()=>{if(confirm("Remove "+m.username+" from this team?")){await api("member_remove",{spaceId:space(),accountId:m.id});await app().refresh();renderMembers()}}),"danger"))}}
async function teams(){open("#teamDialog");const s=state();hidden("#currentTeamControls",!canManage());hidden("#leaveTeam",!s||s.personal);hidden("#inviteLinkBox",true);if(canManage()){txt("#currentTeamName",s.spaceName+" settings");const f=$("#teamSettingsForm");f.elements.name.value=s.spaceName;f.elements.discoverable.checked=!!s.discoverable;if(f.elements.presence)f.elements.presence.checked=!!s.presenceEnabled;$("#inviteForm").elements.role.querySelector('[value="admin"]').disabled=s.role!=="owner";renderMembers();await invites()}await discover()}
$("#manageTeams").onclick=run("#teamDialog",teams);$("#refreshDiscover").onclick=run("#teamDialog",discover);
$("#createTeamForm").onsubmit=run("#teamDialog",async e=>{const form=e.currentTarget,p=formData(form);p.discoverable=form.elements.discoverable.checked;const r=await api("team_create",p);form.reset();await app().switchSpace(r.spaceId)});
$("#teamSettingsForm").onsubmit=run("#teamDialog",async e=>{const f=e.currentTarget;await api("team_settings",{spaceId:space(),name:f.elements.name.value,discoverable:f.elements.discoverable.checked,presence:f.elements.presence?.checked||false});await app().refresh();err("#teamDialog","Team settings saved.")});
$("#inviteForm").onsubmit=run("#teamDialog",async e=>{const p=formData(e.currentTarget);p.spaceId=space();const r=await api("invite_create",p);$("#inviteLink").value=link("invite",r.token);hidden("#inviteLinkBox",false);await invites()});
$("#copyInvite").onclick=()=>copy("#inviteLink");
$("#leaveTeam").onclick=run("#teamDialog",async()=>{const s=state();if(!confirm("Leave "+s.spaceName+"?"))return;await api("team_leave",{spaceId:s.spaceId});await app().switchSpace(s.spaces.find(x=>x.personal).id)});
async function admins(){open("#adminDialog");await adminList()}
async function adminList(){const r=await api("admin_list",{},"GET"),root=$("#adminList");root.replaceChildren();for(const a of r.accounts)line(root,a.username+(a.admin?" · admin":a.disabled?" · disabled":a.active?"":" · pending"),...(a.admin?[]:[button(a.disabled?"Enable":"Disable",run("#adminDialog",async()=>{if(confirm((a.disabled?"Enable ":"Disable ")+a.username+"?")){await api("admin_disable",{accountId:a.id,disabled:!a.disabled});await adminList()}}))]))}
$("#adminUsers").onclick=run("#adminDialog",admins);
$("#adminCreateForm").onsubmit=run("#adminDialog",async e=>{const form=e.currentTarget,r=await api("admin_create",formData(form));form.reset();$("#activationLink").value=link("activate",r.activation,{username:r.username});hidden("#activationLinkBox",false);await adminList()});
$("#copyActivation").onclick=()=>copy("#activationLink");
function backup(accountOnly=false){const s=state();if(!s)return;open("#backupDialog");const p=$("#exportProject");p.replaceChildren(...s.data.projects.map(x=>new Option(x.name,x.id)));$("#exportScope").value=accountOnly===true?"account":app().getView().startsWith("p:")?"project":"workspace";if(app().getView().startsWith("p:"))p.value=app().getView().slice(2);$("#exportScope").onchange();$("#importForm").reset();$("#importForm .secondary").disabled=s.role==="viewer";if(s.role==="viewer")err("#backupDialog","Viewer access is read-only. Switch to a writable workspace to import.")}
$("#accountBackup").onclick=()=>backup(true);
$("#exportScope").onchange=()=>hidden("#exportProjectLabel",$("#exportScope").value!=="project");
$("#downloadBackup").onclick=run("#backupDialog",async()=>{const kind=$("#exportScope").value;const r=await api("export",{kind,spaceId:space(),projectId:$("#exportProject").value});const u=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="todo-"+kind+"-"+new Date().toISOString().slice(0,10)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);err("#backupDialog","Export ready.")});
$("#importForm").onsubmit=run("#backupDialog",async e=>{const form=e.currentTarget,file=form.elements.file.files[0];if(!file||file.size>1800000)throw Error("Choose a JSON backup under 1.8 MB.");let data;try{data=JSON.parse(await file.text())}catch{throw Error("Invalid JSON file")}if(!confirm("Import new copies from this backup? Existing tasks will be kept."))return;await api("import",{spaceId:space(),backup:data});await app().refresh();form.reset();err("#backupDialog","Import complete.")});
$("#welcomeTeams").onclick=run("#teamDialog",teams);$("#welcomePersonal").onclick=async()=>{const s=state();$("#welcomeDialog").close();if(s)await app().switchSpace(s.spaces.find(x=>x.personal).id)};
let handled=false;
function onState(s){if(!s)return;const sel=$("#workspaceSelect");const items=s.spaces||[];sel.replaceChildren(...items.map(x=>new Option(x.name+(x.personal?"":" · "+x.role),x.id)));sel.value=s.spaceId;txt("#teamLabel",s.spaceName+(s.personal?"":" · "+s.role));if(!handled){handled=true;const pending=rec().pending;if(pending.invite){setTimeout(()=>previewInvite(pending.invite).catch(e=>{rec().clearPending("invite");teams().catch(()=>{});err("#teamDialog",e.message)}),0)}else{try{if(sessionStorage.getItem("todo-welcome")==="1"){sessionStorage.removeItem("todo-welcome");setTimeout(()=>open("#welcomeDialog"),0)}}catch{}}}presence(s)}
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