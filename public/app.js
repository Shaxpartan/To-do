(()=>{"use strict";if(window.__overspillAppInitialized)return;window.__overspillAppInitialized=true;

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const color=c=>/^#[0-9a-f]{6}$/i.test(c||"")?c:"#7976ed";
const id=()=>crypto.randomUUID(), dateKey=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"), today=()=>dateKey(new Date());
const initials=n=>String(n||"?").slice(0,2).toUpperCase(), done=t=>t.status==="Done";
let state=null,user="",members=[],view="all",editing=null,projectEditing=null,busy=false,loading=false,drag=null;
const tasks=()=>state?.data.tasks||[],projects=()=>state?.data.projects||[];
const projectFor=t=>projects().find(p=>p.id===t.project);
const childrenOf=(parentId,list=tasks())=>list.filter(t=>t.parentId===parentId);
function descendants(parentId,list=tasks()){const seen=new Set([parentId]),out=[];function walk(id){for(const t of childrenOf(id,list))if(!seen.has(t.id)){seen.add(t.id);out.push(t);walk(t.id)}}walk(parentId);return out}
let subtaskParent=null;
function taskTree(list){const ids=new Set(list.map(t=>t.id)),seen=new Set();function branch(t,level=0){if(seen.has(t.id))return "";seen.add(t.id);const kids=list.filter(x=>x.parentId===t.id&&!seen.has(x.id));return '<div class="task-thread">'+row(t)+(kids.length?'<div class="thread-children">'+kids.map(c=>branch(c,level+1)).join("")+'</div>':"")+'</div>'}let html=list.filter(t=>!t.parentId||!ids.has(t.parentId)).map(t=>branch(t)).join("");for(const t of list)if(!seen.has(t.id))html+=branch(t);return html}

function avatarContent(n){const src=state?.data?.avatars?.[n];return esc(initials(n))+(typeof src==="string"&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)?'<img class="avatar-photo" src="'+esc(src)+'" alt="" decoding="async">':"")}
const avatar=n=>'<span class="avatar" title="'+esc(n)+'">'+avatarContent(n)+'</span>';
document.addEventListener("error",e=>{if(e.target?.classList?.contains("avatar-photo"))e.target.remove()},true);
function options(items,value,placeholder){return '<option value="">'+esc(placeholder)+'</option>'+items.map(i=>{const k=typeof i==="string"?i:i.id,label=typeof i==="string"?i:i.name;return '<option value="'+esc(k)+'" '+(k===value?"selected":"")+'>'+esc(label)+'</option>'}).join("")}
async function api(path,method="GET",data){const r=await fetch("/api/"+path,{method,credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(15000),headers:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data)});let out;try{out=await r.json()}catch{throw Error("Server response unavailable. Try again.")}if(!r.ok){const e=Error(out.error||"Request failed");e.status=r.status;throw e}return out}
function setSync(label){const el=$("#sync");el.dataset.status=label==="Synced"||label==="Saved"?"synced":label==="Syncing"||label==="Saving…"?"syncing":"error";el.setAttribute("aria-label",label);el.title=label}
function message(text=""){ $("#notice").textContent=text;const d=$("dialog[open] .dialog-error");if(d)d.textContent=text }
async function load(silent=false){if(busy||loading||drag)return;loading=true;setSync("Syncing");try{const s=await api("state");if(busy||drag||state&&s.revision<state.revision){if(!busy)setSync("Synced");return;}state=s;user=s.user;members=s.members||[];$("#login").classList.add("hidden");$("#app").classList.remove("hidden");$("#loginError").textContent="";setSync("Synced");render()}catch(e){if(e.status===401){state=null;$("#login").classList.remove("hidden");$("#app").classList.add("hidden");window.startVerification?.()}else{if(!silent){$("#loginError").textContent=e.message;message(e.message)}setSync("Connection unavailable")}}finally{loading=false}}
// Rebase non-overlapping edits on the newest shared revision, rather than replacing it.
function equalData(a,b){if(a===b)return true;if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;const ka=Object.keys(a),kb=Object.keys(b);return ka.length===kb.length&&ka.every(k=>Object.hasOwn(b,k)&&equalData(a[k],b[k]))}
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
  if(orderIntent){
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
  if(!state||busy)return false;
  busy=true;message();setSync("Saving…");
  try{
    const original=state,base=structuredClone(original.data),local=structuredClone(base);
    fn(local);
    const activity={id:id(),user,message:description,time:new Date().toISOString(),workspace:local.workspaces[0]?.id||"w1"};
    local.activity=[activity,...local.activity].slice(0,300);
    let data=local,revision=original.revision;
    for(let attempt=0;attempt<4;attempt++){
      try{const result=await api("state","PUT",{revision,data});state={...state,...result};setSync("Saved");render();return true}
      catch(e){if(e.status!==409||attempt===3)throw e;const newest=await api("state");data=mergeWorkspace(base,local,newest.data,activity,orderIntent);revision=newest.revision;state=newest;}
    }
  }catch(e){message(e.status===409?"The workspace is busy. Please try again.":e.message);setSync("Not saved");render();return false}finally{busy=false}
}
function currentTasks(){return tasks().filter(t=>view==="all"||view==="inbox"&&!t.project||view==="upcoming"&&!!t.due&&t.due>today()||view==="today"&&!!t.due&&t.due<=today()||view.startsWith("p:")&&t.project===view.slice(2))}
function filtered(list){const q=$("#search").value.trim().toLowerCase(),assignee=$("#personFilter").value;return list.filter(t=>(!assignee||t.assignee===assignee)&&(!q||[t.title,t.description,t.labels,projectFor(t)?.name,t.assignee].join(" ").toLowerCase().includes(q)))}
function row(t){const p=projectFor(t),ck=t.checklist||[],overdue=t.due&&t.due<today()&&!done(t);let meta=[];if(p&&["today","upcoming"].includes(view))meta.push('<span><i class="project-dot" style="background:'+color(p.color)+'"></i>'+esc(p.name)+'</span>');if(t.due)meta.push('<span class="'+(overdue?"late":"")+'">'+esc(t.due===today()?"Today":t.due)+'</span>');if(t.status==="In progress")meta.push('<span>In progress</span>');const kids=childrenOf(t.id);if(kids.length)meta.push('<span>'+kids.filter(done).length+'/'+kids.length+' subtasks</span>');if(ck.length)meta.push('<span>'+ck.filter(x=>x.done).length+'/'+ck.length+' checklist</span>');return '<article data-task-id="'+esc(t.id)+'" class="task '+(done(t)?"completed":"")+'">'+((["all","inbox"].includes(view)||view.startsWith("p:"))?'<button type="button" class="drag-handle" data-drag-task="'+esc(t.id)+'" aria-label="Drag to move '+esc(t.title)+'" title="Drag to reorder; arrow keys to move"><svg width="15" height="20" viewBox="0 0 15 20" fill="currentColor" aria-hidden="true"><circle cx="5" cy="5" r="1.4"/><circle cx="10" cy="5" r="1.4"/><circle cx="5" cy="10" r="1.4"/><circle cx="10" cy="10" r="1.4"/><circle cx="5" cy="15" r="1.4"/><circle cx="10" cy="15" r="1.4"/></svg></button>':"")+'<button class="check '+(done(t)?"checked":"")+(t.priority==="High"?" high":t.priority==="Low"?" low":"")+'" data-toggle="'+esc(t.id)+'" aria-label="'+(done(t)?"Reopen":"Complete")+' task">'+(done(t)?"✓":"")+'</button><div class="task-main"><button class="task-title" data-edit="'+esc(t.id)+'">'+esc(t.title)+'</button>'+(meta.length?'<div class="task-meta">'+meta.join("")+'</div>':"")+'</div>'+(t.assignee?avatar(t.assignee):"")+'<button class="icon-button subtask-add" data-subtask="'+esc(t.id)+'" title="Add subtask" aria-label="Add subtask to '+esc(t.title)+'">+</button><button class="icon-button row-action" data-edit="'+esc(t.id)+'" aria-label="Edit or delete '+esc(t.title)+'" title="Edit or delete">⋯</button></article>'}
function render(){if(!state)return;if(view.startsWith("p:")&&!projects().some(p=>"p:"+p.id===view))view="all";const project=projects().find(p=>"p:"+p.id===view),title=project?.name||({today:"Today",inbox:"Inbox",upcoming:"Upcoming",all:"All tasks"}[view]||"All tasks");$("#title").textContent=title;$("#title").classList.toggle("project-title",!!project);if(project)$("#title").style.setProperty("--project-color",color(project.color));else $("#title").style.removeProperty("--project-color");$("#crumb").textContent=title;$("#subtitle").textContent=project?.description||(view==="today"?new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}):view==="inbox"?"Tasks without a project":view==="upcoming"?"Scheduled tasks":"");$("#editProject").classList.toggle("hidden",!project);$("#allCount").textContent=tasks().filter(t=>!done(t)).length;$("#todayCount").textContent=tasks().filter(t=>!done(t)&&t.due&&t.due<=today()).length;$("#inboxCount").textContent=tasks().filter(t=>!done(t)&&!t.project).length;$("#upcomingCount").textContent=tasks().filter(t=>!done(t)&&t.due&&t.due>today()).length;$("#projects").innerHTML=projects().map(p=>'<button data-view="p:'+esc(p.id)+'"><i class="project-circle" style="--project-color:'+color(p.color)+'"></i><span class="project-name project-tint" style="--project-color:'+color(p.color)+'">'+esc(p.name)+'</span><small>'+tasks().filter(t=>t.project===p.id&&!done(t)).length+'</small></button>').join("");$$("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view));$("#members").innerHTML=members.map(n=>'<div>'+avatar(n)+'<span>'+esc(n)+(n===user?' <small>(you)</small>':"")+'</span></div>').join("");$("#profile").innerHTML=avatarContent(user);$("#profile").title=user+" · Account settings";const selected=$("#personFilter").value;$("#personFilter").innerHTML=options(members,selected,"Everyone");const all=currentTasks(),completed=all.filter(done).length,percent=all.length?Math.round(completed/all.length*100):0;$("#progressText").textContent=completed+" of "+all.length+" tasks completed";$("#progressValue").textContent=percent+"%";$("#progressFill").style.width=percent+"%";$(".track").setAttribute("aria-valuenow",String(percent));const list=filtered(all);const section=(name,a,p=null,drop=null)=>'<div class="task-section'+(!a.length&&view==="all"?' empty-drop-group':"")+'"'+(drop!==null?' data-drop-project="'+esc(drop)+'"':"")+' >'+(name?'<h2'+(p?' class="project-section-title" style="--project-color:'+color(p.color)+'"':"")+'>'+(p?'<i class="project-circle" aria-hidden="true"></i>':"")+esc(name)+'</h2>':"")+taskTree(a)+'</div>';let rows;if(view==="upcoming"){const dates=[...new Set(list.map(t=>t.due))].sort();rows=dates.map(d=>section(new Date(d+"T12:00:00").toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"}),list.filter(t=>t.due===d))).join("")}else if(view==="all"){const known=new Set(projects().map(p=>p.id));rows=projects().map(p=>{const items=list.filter(t=>t.project===p.id);return section(p.name,items,p,p.id)}).join("");const unassigned=list.filter(t=>!known.has(t.project));rows+=section("Inbox",unassigned,null,"")}else rows=section("",list,null,view==="inbox"?"":view.startsWith("p:")?view.slice(2):null);$("#content").innerHTML=list.length?rows:'<div class="empty"><span class="empty-mark">✓</span><h2>'+((($("#search").value||$("#personFilter").value))?"No matching tasks":"You’re all caught up")+'</h2><p>'+((($("#search").value||$("#personFilter").value))?"Try another search or assignee.":"Add a task to get started.")+'</p></div>'}
function openTask(t){if(!t)return;editing=t.id;const f=$("#taskForm");f.reset();f.querySelector("details").open=false;f.elements.project.innerHTML=options(projects(),t.project||"","No project");f.elements.project.disabled=!!t.parentId;f.elements.assignee.innerHTML=options(members,t.assignee||"","Unassigned");for(const key of ["title","description","due","labels"])f.elements[key].value=t[key]||"";f.elements.status.value=t.status||"To do";f.elements.priority.value=t.priority||"Medium";f.elements.checklist.value=(t.checklist||[]).map(x=>x.title).join("\n");$("#checklistItems").innerHTML=(t.checklist||[]).map((x,i)=>'<label class="checkitem"><input type="checkbox" data-checklist="'+i+'" '+(x.done?"checked":"")+'>'+esc(x.title)+'</label>').join("");$("#comments").innerHTML=(t.comments||[]).map(c=>'<div class="comment"><strong>'+esc(c.user)+'</strong><p>'+esc(c.text)+'</p></div>').join("");f.querySelector(".dialog-error").textContent="";$("#taskDialog").showModal();f.elements.title.focus()}
function openProject(p){projectEditing=p?.id||null;const f=$("#projectForm");f.reset();f.querySelector(".dialog-error").textContent="";$("#projectHeading").textContent=p?"Edit project":"New project";$("#saveProject").textContent=p?"Save changes":"Create project";$("#deleteProject").classList.toggle("hidden",!p);if(p){f.elements.name.value=p.name;f.elements.description.value=p.description||"";f.elements.color.value=color(p.color)}syncProjectColors();$("#projectDialog").showModal();f.elements.name.focus()}
$("#logout").onclick=async()=>{try{await api("logout","POST");location.reload()}catch(e){message(e.message)}};
function openSettings(){if(!state)return;$("#sidebar").classList.remove("open");$("#settingsAvatar").innerHTML=avatarContent(user);$("#settingsName").textContent=user;$("#adminNotice").classList.toggle("hidden",user.toLowerCase()!=="shaxpartan");$("#profileForm").reset();$("#profileForm .dialog-error").textContent="";$("#settingsDialog").showModal()}
$("#settings").onclick=$("#sidebarSettings").onclick=$("#profile").onclick=openSettings;
$("#navBackdrop").onclick=()=>$("#sidebar").classList.remove("open");
document.addEventListener("keydown",e=>{if(e.key==="Escape")$("#sidebar").classList.remove("open")});
async function encodeProfile(file){if(!file||file.size>8388608||!["image/png","image/jpeg","image/webp"].includes(file.type))throw Error("Choose a PNG, JPEG or WebP image under 8 MB.");const b=await createImageBitmap(file);try{if(b.width*b.height>40000000)throw Error("Image dimensions too large.");const c=document.createElement("canvas");c.width=c.height=256;const side=Math.min(b.width,b.height);c.getContext("2d").drawImage(b,(b.width-side)/2,(b.height-side)/2,side,side,0,0,256,256);for(const q of [.8,.65,.45,.3]){const src=c.toDataURL("image/webp",q);if(src.startsWith("data:image/webp;")&&src.length<87000)return src}throw Error("Could not optimize the picture.")}finally{b.close()}}
async function saveProfile(src){if(busy||loading)throw Error("Workspace is busy. Try again.");busy=true;setSync("Saving…");try{const result=await api("profile","POST",{avatar:src});state={...state,...result};render();$("#settingsAvatar").innerHTML=avatarContent(user);setSync("Saved");$("#profileForm .dialog-error").textContent="Profile picture saved."}catch(e){setSync("Not saved");throw e}finally{busy=false}}
$("#profileForm").onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type="submit"]');b.disabled=true;try{await saveProfile(await encodeProfile(f.elements.image.files[0]));f.reset()}catch(e){f.querySelector(".dialog-error").textContent=e.message}finally{b.disabled=false}};
$("#removeProfile").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{await saveProfile(null)}catch(e){$("#profileForm .dialog-error").textContent=e.message}finally{b.disabled=false}};
function showComposer(parent=null){if(!parent?.id)parent=null;subtaskParent=parent?.id||null;const f=$("#quickAdd");$("#composerParent").textContent=parent?"Subtask of "+parent.title:"";$("#composerParent").classList.toggle("hidden",!parent);f.classList.remove("hidden");$("#openComposer").classList.add("hidden");f.elements.project.innerHTML=options(projects(),parent?parent.project||"":view.startsWith("p:")?view.slice(2):"",view==="all"?"Choose project / Inbox":"Inbox");f.elements.project.disabled=!!parent;f.elements.assignee.innerHTML=options(members,"","Unassigned");f.elements.due.value=view==="today"?today():view==="upcoming"?dateKey(new Date(Date.now()+86400000)):"";f.elements.title.focus()}function hideComposer(){subtaskParent=null;const f=$("#quickAdd");f.elements.project.disabled=false;$("#composerParent").classList.add("hidden");f.reset();f.classList.add("hidden");$("#openComposer").classList.remove("hidden")}function showSearch(){$("#searchPanel").classList.remove("hidden");$("#search").focus()}$("#sidebarAdd").onclick=()=>{$("#sidebar").classList.remove("open");showComposer()};$("#openComposer").onclick=()=>showComposer();$("#cancelAdd").onclick=hideComposer;$("#sidebarSearch").onclick=()=>{$("#sidebar").classList.remove("open");showSearch()};$("#closeSearch").onclick=()=>{$("#search").value="";$("#searchPanel").classList.add("hidden");render()};$("#collapseSidebar").onclick=()=>{if(innerWidth<=700)$("#sidebar").classList.remove("open");else $("#app").classList.add("sidebar-collapsed")};$("#newProject").onclick=()=>openProject();$("#editProject").onclick=()=>openProject(projects().find(p=>"p:"+p.id===view));$("#refresh").onclick=()=>load();$("#menu").onclick=()=>{if(innerWidth<=700)$("#sidebar").classList.toggle("open");else $("#app").classList.toggle("sidebar-collapsed")};$("#search").oninput=render;$("#personFilter").onchange=render;
$("#export").onclick=()=>{if(!state)return;const u=URL.createObjectURL(new Blob([JSON.stringify(state.data,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="overspill-todo.json";a.click();URL.revokeObjectURL(u)};
$("#quickAdd").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,title=f.elements.title.value.trim();if(!title||busy)return;const b=f.querySelector("button");b.disabled=true;try{const parent=subtaskParent?tasks().find(t=>t.id===subtaskParent):null;if(subtaskParent&&!parent){message("Parent task no longer exists.");return}const t={id:id(),title,parentId:parent?.id||null,description:f.elements.description.value.trim(),project:parent?parent.project||"":f.elements.project.value,assignee:f.elements.assignee.value,status:"To do",priority:"Medium",due:f.elements.due.value,labels:"",checklist:[],comments:[],created:new Date().toISOString()};if(await change(d=>{if(t.parentId)d.tasks.push(t);else d.tasks.unshift(t)},"created "+title)){hideComposer()}}finally{b.disabled=false}});
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;if(d.close)$("#"+d.close).close();if(d.view){view=d.view;window.scrollTo(0,0);hideComposer();$("#searchPanel").classList.add("hidden");$("#search").value="";$("#personFilter").value="";$("#sidebar").classList.remove("open");render()}if(d.subtask){showComposer(tasks().find(t=>t.id===d.subtask));$("#quickAdd").scrollIntoView({block:"nearest",behavior:"smooth"})}if(d.edit)openTask(tasks().find(t=>t.id===d.edit));if(d.toggle){const t=tasks().find(t=>t.id===d.toggle);if(t)change(data=>{const target=data.tasks.find(x=>x.id===t.id);target.status=done(t)?"To do":"Done"},(done(t)?"reopened ":"completed ")+t.title)}});
$("#taskForm").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,a=Object.fromEntries(new FormData(f)),old=tasks().find(t=>t.id===editing),checks=$$("[data-checklist]");if(!old||!a.title.trim())return;const t={...old,title:a.title.trim(),description:a.description,project:a.project,assignee:a.assignee,due:a.due,status:a.status,priority:a.priority,labels:a.labels,checklist:a.checklist.split("\n").map(x=>x.trim()).filter(Boolean).map(title=>{const i=(old.checklist||[]).findIndex(x=>x.title===title);return {title,done:i>=0&&!!checks[i]?.checked}}),comments:[...(old.comments||[])]};if(a.comment.trim())t.comments.push({user,text:a.comment.trim(),time:new Date().toISOString()});const b=f.querySelector(".primary");b.disabled=true;try{if(await change(data=>{const nextProject=t.parentId?(data.tasks.find(x=>x.id===t.parentId)?.project||""):t.project;t.project=nextProject;const ids=new Set(descendants(t.id,data.tasks).map(x=>x.id));data.tasks=data.tasks.map(x=>x.id===t.id?t:ids.has(x.id)?{...x,project:nextProject}:x)},"updated "+t.title))$("#taskDialog").close()}finally{b.disabled=false}});
$("#deleteTask").onclick=async()=>{const t=tasks().find(x=>x.id===editing);if(!t||!confirm(childrenOf(t.id).length?"Delete this task? Its subtasks will be kept.":"Delete this task?"))return;if(await change(d=>{d.tasks=d.tasks.filter(x=>x.id!==t.id).map(x=>x.parentId===t.id?{...x,parentId:t.parentId||null}:x)},"deleted "+t.title))$("#taskDialog").close()};
$("#projectForm").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,a=Object.fromEntries(new FormData(f)),name=a.name.trim(),key=projectEditing||id(),existing=!!projectEditing;if(!name)return;const b=$("#saveProject");b.disabled=true;try{if(await change(d=>{const fields={name,description:a.description,color:color(a.color)};if(existing){const p=d.projects.find(x=>x.id===key);if(!p)throw Error("Project no longer exists");Object.assign(p,fields)}else d.projects.push({id:key,workspace:d.workspaces[0]?.id||"w1",...fields})},(existing?"updated project ":"created project ")+name)){view="p:"+key;$("#projectDialog").close();render()}}finally{b.disabled=false}});
$("#deleteProject").onclick=async()=>{const p=projects().find(x=>x.id===projectEditing);if(!p||!confirm("Delete this project? Its tasks will stay in All tasks."))return;if(await change(d=>{d.projects=d.projects.filter(x=>x.id!==p.id);d.tasks=d.tasks.map(t=>t.project===p.id?{...t,project:""}:t)},"deleted project "+p.name)){$("#projectDialog").close();view="all";render()}};
document.addEventListener("keydown",e=>{if(!state||$("dialog[open]")||e.ctrlKey||e.metaKey||e.altKey||["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName))return;if(e.key==="n"){e.preventDefault();showComposer()}if(e.key==="/"){e.preventDefault();showSearch()}});
setInterval(()=>{if(state&&!busy&&!loading&&!drag&&!$("dialog[open]")&&document.visibilityState==="visible")load(true)},10000);load().finally(()=>{if(!state)window.startVerification?.()});

function syncProjectColors(){const selected=$("#projectForm").elements.color.value.toLowerCase();$$("[data-project-color]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.projectColor===selected)))}
$("#projectSwatches").addEventListener("click",e=>{const b=e.target.closest("[data-project-color]");if(!b)return;$("#projectForm").elements.color.value=b.dataset.projectColor;syncProjectColors()});$("#projectForm").elements.color.addEventListener("input",syncProjectColors);

async function moveTask(taskId,projectId,anchorId=null,after=false){
  if(!state||busy)return false;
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
  const sidebar=el.closest('#projects [data-view],#navigation [data-view="inbox"],.primary-nav [data-view="inbox"]');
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
