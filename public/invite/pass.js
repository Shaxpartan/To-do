(()=>{"use strict";
const $=id=>document.getElementById(id),pass=$("teamPass"),join=$("joinTeam"),retry=$("retryPass"),choices=$("joinOptions");
const token=new URLSearchParams(location.hash.slice(1)).get("invite")||"";
const valid=/^[a-f0-9]{48}$/.test(token), intentKey="todo-invite-join-intent", intentDuration=30*60*1000;
const err=message=>{$("passError").textContent=message};
let stage="loading",generation=0;
function clearHandoff(){try{sessionStorage.removeItem("todo-pending-invite");sessionStorage.removeItem("todo-invite-auth");sessionStorage.removeItem(intentKey)}catch{}}
document.querySelectorAll("[data-exit]").forEach(a=>a.addEventListener("click",clearHandoff));
function photo(value,initials){
 const out=$("teamPhoto");out.replaceChildren(document.createTextNode(initials));
 if(typeof value!=="string"||!(value==="/overspill-mark.svg"||value.length<=90000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)))return;
 const img=document.createElement("img");img.src=value;img.alt="";img.width=66;img.height=66;
 img.addEventListener("error",()=>{if(out.contains(img))out.textContent=initials});
 out.replaceChildren(img);
}
function paint(next,data={}){
 stage=next;pass.dataset.state=next;pass.setAttribute("aria-busy",String(next==="loading"));
 const active=next==="active",joining=next==="joining";
 join.hidden=!(active||joining);join.disabled=joining;join.textContent=joining?"Joining…":"Join team";
 choices.hidden=next!=="auth";retry.hidden=next!=="error";$("memberLabel").hidden=!(active||joining||next==="auth");err("");
 const photoVisible=next!=="loading";
 if(active){
  $("teamName").textContent=data.name;
  $("passCaption").textContent="You’re invited to";
  $("teamCount").textContent=new Intl.NumberFormat().format(data.memberCount)+(data.memberCount===1?" member":" members");
  $("passDetail").textContent="Join this workspace to plan projects and check off tasks together.";
  photo(data.avatar,data.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase()||"T");
 }else if(next==="auth"){
  $("passDetail").textContent="Sign in or create an account to join this team automatically.";
 }else if(!joining){
  $("passCaption").textContent="Overspill Todo";
  $("teamName").textContent=next==="loading"?"Checking your invite…":next==="expired"?"Link expired":"Couldn’t load this invite";
  $("passDetail").textContent=next==="loading"?"Just a moment.":next==="expired"?"Ask a team admin for a new invitation. This link can no longer be used.":"Check your connection and try again.";
  if(photoVisible)photo("/overspill-mark.svg","O");
 }
}
async function post(op){
 const res=await fetch("/api/"+op,{method:"POST",cache:"no-store",credentials:"same-origin",referrerPolicy:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),signal:AbortSignal.timeout(12000)});
 let body;try{body=await res.json()}catch{throw Error("The service is unavailable. Try again.")}
 return {ok:res.ok,status:res.status,body};
}
let current;
async function preview(){
 const g=++generation;
 if(!valid){paint("expired");return}
 paint("loading");
 try{
  const r=await post("invite_public_preview");if(g!==generation)return;
  if(!r.ok)throw Error();
  if(r.body?.status!=="active"||typeof r.body.name!=="string"||!Number.isSafeInteger(r.body.memberCount)){clearHandoff();paint("expired");return}
  current=r.body;paint("active",current);
  const intent=readIntent();
  if(intent?.token===token&&intent.expiresAt<=Date.now()){
   clearHandoff();err("Your sign-in step expired. Select Join team to continue.");
  }else if(intent?.token===token&&intent.authenticated===true){
   // Consume before sending so reloads and retries never trigger another automatic join.
   clearHandoff();await joinTeam(true);
  }else if(intent&&intent.token!==token)clearHandoff();

 }catch{if(g===generation)paint("error")}
}
function readIntent(){
 try{return JSON.parse(sessionStorage.getItem(intentKey)||"null")}catch{return null}
}
function account(mode){
 try{
  sessionStorage.setItem("todo-pending-invite",token);
  sessionStorage.setItem("todo-invite-auth",mode);
  sessionStorage.setItem(intentKey,JSON.stringify({token,expiresAt:Date.now()+intentDuration,authenticated:false}));
 }catch{clearHandoff();err("Your browser blocked this sign-in step. Allow session storage and try again.");return}
 location.assign("/");
}
async function joinTeam(automatic=false){
 if(stage!=="active")return;
 paint("joining");
 try{
  const r=await post("invite_join");
  if(r.status===401){
   paint("auth");if(automatic)err("Your session expired before you could join. Sign in again to continue.");
   $("signIntoTeam").focus();return
  }
  if(r.status===428){
   if(automatic){paint("auth");err("Finish setting up your account, then continue joining.");$("signIntoTeam").focus()}
   else account("signin");
   return;
  }
  if(r.status===404||r.status===410){await preview();if(stage==="active")err("Couldn’t join this team. Try again.");return}
  if(!r.ok||!/^[a-f0-9-]{36}$/i.test(r.body?.spaceId||""))throw Error(r.body?.error||"Couldn’t join this team. Try again.");
  clearHandoff();
  try{sessionStorage.setItem("todo-space",r.body.spaceId);sessionStorage.removeItem("todo-welcome")}catch{}
  try{localStorage.removeItem("overspill-todo-guest-active")}catch{}
  location.replace("/");
 }catch(e){
  paint("active",current);
  err(automatic?"You’re signed in, but we couldn’t finish joining. "+(joinErrorDetail(e)):(e.message||"Couldn’t join this team. Try again."));
 }
}
function joinErrorDetail(e){
 return e.name==="TimeoutError"||e.name==="TypeError"?"Check your connection, then select Join team to retry.":(e.message||"Select Join team to retry.");
}
join.onclick=()=>joinTeam();
retry.onclick=preview;
$("signIntoTeam").onclick=()=>{if(stage==="auth")account("signin")};
$("createForTeam").onclick=()=>{if(stage==="auth")account("signup")};
window.addEventListener("hashchange",()=>location.reload());
void preview();
})();
