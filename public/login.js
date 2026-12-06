(()=>{"use strict";if(window.todoInviteRedirecting)return;
const $=s=>document.querySelector(s),f=$("#authForm"),dialog=$("#authDialog");
const templates=["What is a private phrase you invented as a child?","What is the nickname of a fictional character you created?","What is a memorable word from a book you read privately?","What was a private name for a favorite toy?","What is the name of a fictional place you invented?","What was a memorable phrase from a personal journal?","What is a private nickname for a place you remember?","What was the title of a story you wrote?","What is a made-up word you can remember?","What is the secret name of an imaginary pet?","What is a phrase associated with a private memory?","What is the title of an imaginary song you invented?"];
const pending={};
for(const key of ["invite","activate","username"]){try{pending[key]=sessionStorage.getItem("todo-pending-"+key)||""}catch{}}
function ingestLink(){
 const hash=new URLSearchParams(location.hash.slice(1));
 if(!hash.has("invite")&&!hash.has("activate"))return false;
 for(const key of ["invite","activate","username"])if(hash.has(key)){
  pending[key]=hash.get(key)||(key==="invite"?"invalid":"");
  try{sessionStorage.setItem("todo-pending-"+key,pending[key])}catch{}
 }
 history.replaceState(null,"",location.pathname+location.search);return hash.has("invite");
}
ingestLink();
window.addEventListener("hashchange",()=>{
 const hash=new URLSearchParams(location.hash.slice(1));
 if(hash.has("invite")){location.replace("/invite/#"+new URLSearchParams({invite:hash.get("invite")||""}));return}
 ingestLink();
});
function markInviteAuthenticated(token){
 if(!/^[a-f0-9]{48}$/.test(token))return false;
 const key="todo-invite-join-intent";
 try{
  const marker=JSON.parse(sessionStorage.getItem(key)||"null");
  if(marker?.token!==token||!Number.isFinite(marker.expiresAt)||marker.expiresAt<=Date.now())return false;
  sessionStorage.setItem(key,JSON.stringify({...marker,authenticated:true}));
  return true;
 }catch{return false}
}
function clearPending(k){delete pending[k];try{sessionStorage.removeItem("todo-pending-"+k)}catch{}}
function visibleAnswer(i){
  i.type="text";i.autocomplete="off";i.spellcheck=false;
  i.setAttribute("autocapitalize","none");i.setAttribute("autocorrect","off");
}
const activeWizards=new WeakMap();
function stopSteps(form){activeWizards.get(form)?.();activeWizards.delete(form)}
function stepForm(form,{setup=false,onReady=()=>{}}={}){
  stopSteps(form);
  const pick=sel=>form.querySelector(sel);
  const credentials=pick("[data-wizard-credentials]"),questionGroup=pick("[data-wizard-questions]"),
    rowRoot=pick(".question-fields"),finish=pick("[data-wizard-finish]"),add=pick(".add-question"), intro=pick("#authIntro");
  const box=form.closest("dialog"),error=box.querySelector(".dialog-error");
  const header=document.createElement("div");header.className="wizard-header";
  header.innerHTML='<div class="wizard-step"></div><h3 tabindex="-1" aria-describedby="wizard-help-'+form.id+'"></h3><p id="wizard-help-'+form.id+'"></p>';
  const [eyebrow,title,help]=header.children;form.prepend(header);
  const actions=document.createElement("div");actions.className="wizard-actions";
  const back=document.createElement("button"),next=document.createElement("button");
  back.type="button";back.className="secondary";back.textContent="Back";
  next.type="submit";next.className="primary";const submitButton=finish.querySelector(".primary");actions.append(back,next,submitButton);form.append(actions);
  form.classList.add("wizard");form.noValidate=true;if(intro)intro.hidden=true;
  let step=0,ready=false,queuedFocus=false;
  const rows=()=>Array.from(rowRoot.children);
  const last=()=>rows().length+1;
  function render(focus=true){
    const list=rows(),question=step>0&&step<last(),final=step===last();
    credentials.hidden=step!==0;questionGroup.hidden=!question;finish.hidden=!final;
    list.forEach((r,i)=>{r.hidden=!question||i!==step-1;const remove=r.querySelector(".remove-question");if(remove)remove.hidden=!question||i!==step-1});
    add.hidden=!question||step!==list.length||list.length>=5;
    const notes=questionGroup.querySelector(".small-copy");if(notes)notes.hidden=true;
    back.hidden=step===0;next.hidden=final;submitButton.hidden=!final;
    next.textContent=question&&step===list.length?(setup?"Review setup":"Verify account"):"Continue";
    const phase=step===0?0:question?1:2;
    eyebrow.textContent=question?`Recovery · Question ${step} of ${list.length}`:`Step ${phase+1} of 3 · ${["Sign-in details","Recovery","Confirm"][phase]}`;
    title.textContent=step===0?(setup?"Choose your new password":"Choose your sign-in details"):question?
      "Choose a security question":(setup?"Review and save":"Verify your account");
    help.textContent=step===0?(setup?"Confirm your current password before setting a new one.":"No email needed. Use at least 8 characters for your password."):
      question?(step>3?"Optional. Pick a different question and answer.":"Pick an answer only you know. Capitalization doesn’t matter."):
      (setup?"Your new password and recovery answers are ready. Save to get your recovery code.":"Complete the security check to create your account and get a recovery code.");
    if(final&&!ready){ready=true;onReady()}
    if(focus){box.scrollTop=0;title.focus({preventScroll:true})}
  }
  function validate(panel){
    for(const el of panel.querySelectorAll("input,select")){
      if(el.disabled)continue;
      let message="";
      const value=el.value.trim();
      if(el.dataset.recoveryAnswer!==undefined&&[...value].length<4)message="Enter an answer of at least 4 characters.";
      else if(el.dataset.customQuestion!==undefined&&[...value].length<5)message="Write a question of at least 5 characters.";
      else if(el.name==="username"&&el.dataset.newUsername==="true"&&!/^(?=(?:[^A-Za-z]*[A-Za-z]){3})[A-Za-z0-9][A-Za-z0-9 ]{1,13}[A-Za-z0-9]$/.test(el.value))message="Use at least 3 letters and no more than 15 letters, numbers, or spaces.";
      else if(el.name==="password"&&[...el.value].length<8)message="Use at least 8 characters.";
      el.setCustomValidity(message);
      if(!el.reportValidity())return false;
    }
    if(panel.matches(".question-row")){
      const at=rows().indexOf(panel),all=questions(questionGroup),current=all[at];
      const norm=v=>v.trim().normalize("NFKC").toLowerCase();
      const dup=all.slice(0,at).find(item=>norm(item.question)===norm(current.question)||norm(item.answer)===norm(current.answer));
      if(dup){error.textContent="Choose a question and answer you haven’t used in an earlier step.";return false}
    }
    return true;
  }
  function advance(event){
    error.textContent="";
    if(step<last()){
      event.preventDefault();event.stopImmediatePropagation();
      if(validate(step===0?credentials:rows()[step-1])){step++;render()}return;
    }
    // Revalidate all panels before submitting; show the first invalid one.
    const before=step,panels=[credentials,...rows()];
    for(let i=0;i<panels.length;i++){
      const panel=panels[i];panel.hidden=false;if(i>0)questionGroup.hidden=false;
      if(!validate(panel)){event.preventDefault();event.stopImmediatePropagation();step=i;render(false);return}
      panel.hidden=true;
    }
    step=before;render(false);
  }
  function onInput(e){e.target.setCustomValidity?.("");if(error.textContent)error.textContent=""}
  form.addEventListener("submit",advance,true);form.addEventListener("input",onInput);
  back.onclick=()=>{if(form.querySelector("[data-pending]"))return;error.textContent="";step=Math.max(0,step-1);render()};
  add.onclick=()=>{error.textContent="";if(!validate(rows()[step-1]))return;addQuestion(questionGroup);step=rows().length;render()};
  const onRemove=e=>{if(!e.target.closest(".remove-question")||queuedFocus)return;queuedFocus=true;queueMicrotask(()=>{queuedFocus=false;step=Math.min(step,rows().length);render()})};
  rowRoot.addEventListener("click",onRemove);
  activeWizards.set(form,()=>{
    form.removeEventListener("submit",advance,true);form.removeEventListener("input",onInput);
    rowRoot.removeEventListener("click",onRemove);form.classList.remove("wizard");form.noValidate=false;
    [credentials,questionGroup,finish,add,...rows()].forEach(el=>el.hidden=false);
    const notes=questionGroup.querySelector(".small-copy");if(notes)notes.hidden=false;
    if(intro)intro.hidden=false;submitButton.hidden=false;finish.append(submitButton);header.remove();actions.remove();
  });
  render(false);
}
function addQuestion(container){const root=container.querySelector(".question-fields");if(root.children.length>=5)return;const row=document.createElement("div");row.className="question-row";const l=document.createElement("label");l.textContent="Security question";const sel=document.createElement("select");sel.required=true;const labels=["Childhood phrase","Fictional character","Word from a book","Favorite toy","Fictional place","Journal phrase","Private nickname","Story title","Made-up word","Imaginary pet","Private memory","Imaginary song"];for(const [i,t] of ["",...templates,"custom"].entries())sel.add(new Option(t==="custom"?"Write my own question":labels[i-1]||"Choose a question",t));l.append(sel);const custom=document.createElement("input");custom.placeholder="Your custom question";custom.maxLength=160;custom.minLength=5;custom.className="hidden";custom.dataset.customQuestion="";custom.disabled=true;custom.setAttribute("aria-label","Custom question");const prompt=document.createElement("p");prompt.className="selected-question";prompt.hidden=true;sel.onchange=()=>{custom.disabled=sel.value!=="custom";custom.required=!custom.disabled;custom.classList.toggle("hidden",custom.disabled);prompt.hidden=!sel.value||!custom.disabled;prompt.textContent=prompt.hidden?"":sel.value};const a=document.createElement("label");a.textContent="Answer";const input=document.createElement("input");visibleAnswer(input);input.dataset.recoveryAnswer="";input.minLength=4;input.maxLength=128;input.required=true;a.append(input);row.append(l,prompt,custom,a);if(root.children.length>=3){const b=document.createElement("button");b.type="button";b.className="remove-question";b.textContent="Remove optional question";b.onclick=()=>{row.remove();container.querySelector(".add-question").disabled=false};row.append(b)}root.append(row);container.querySelector(".add-question").disabled=root.children.length>=5}
function initQuestions(c){c.querySelector(".question-fields").replaceChildren();for(let i=0;i<3;i++)addQuestion(c);c.querySelector(".add-question").onclick=()=>addQuestion(c)}
function questions(c){return [...c.querySelectorAll(".question-row")].map(r=>({question:r.querySelector("select").value==="custom"?r.querySelector("[data-custom-question]").value.trim():r.querySelector("select").value,answer:r.querySelector("[data-recovery-answer]").value}))}
let codeCallback;
const recoveryField=$("#savedRecoveryCode"),recoveryDialog=$("#recoverySavedDialog"),saveStatus=$("#recoverySaveStatus");
function recoveryStatus(message){saveStatus.hidden=!message;saveStatus.textContent=message}
function showCode(code,cb){recoveryDialog.querySelector(".guest-transfer")?.remove();recoveryField.textContent=code;recoveryStatus("");codeCallback=cb;recoveryDialog.showModal();$("#recoveryTitle").focus()}
recoveryDialog.addEventListener("cancel",e=>e.preventDefault());
$("#copyRecovery").onclick=async()=>{const code=recoveryField.textContent;if(!code)return;try{await navigator.clipboard.writeText(code);recoveryStatus("Copied to clipboard.")}catch{const selection=getSelection(),range=document.createRange();range.selectNodeContents(recoveryField);selection.removeAllRanges();selection.addRange(range);recoveryField.focus();recoveryStatus("Code selected. Use your device’s Copy command.")}};
$("#downloadRecovery").onclick=()=>{const code=recoveryField.textContent;if(!code)return;const url=URL.createObjectURL(new Blob([code,"\n"],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="overspill-todo-recovery-code.txt";recoveryDialog.append(a);try{a.click();recoveryStatus("Download started. Keep the file somewhere private.")}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}};
$("#recoveryDone").onclick=()=>{getSelection()?.removeAllRanges();recoveryField.textContent="";recoveryStatus("");recoveryDialog.close();const cb=codeCallback;codeCallback=null;cb?.()};
// Only the successful new-registration response calls this. Existing sign-in,
// activation and recovery never upload or discard the browser's guest data.
function showGuestTransfer(registration,requestedUser){
  const key="overspill-todo-guest-v1", dialog=$("#recoverySavedDialog"),done=$("#recoveryDone");
  let original,local;
  try{localStorage.removeItem("overspill-todo-guest-active");original=localStorage.getItem(key);local=JSON.parse(original)}catch{}
  showCode(registration.recoveryCode,()=>location.reload());
  dialog.querySelector(".guest-transfer")?.remove();
  if(!local?.data||!(local.data.tasks?.length||local.data.projects?.length))return;
  const transfer=document.createElement("div");transfer.className="guest-transfer";
  const msg=document.createElement("div");msg.setAttribute("role","status");
  const retry=document.createElement("button");retry.type="button";retry.className="secondary hidden";retry.textContent="Retry transfer";
  transfer.append(msg,retry);done.before(transfer);
  const username=String(requestedUser).trim().toLowerCase();
  const matches=s=>s?.personal===true&&s.role==="owner"&&String(s.user).trim().toLowerCase()===username&&/^[a-f0-9-]{36}$/i.test(s.spaceId);
  const rpc=async(method="GET",payload,sid)=>{
    const r=await fetch("/api/state"+(sid?"?spaceId="+encodeURIComponent(sid):""),{method,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(15000),body:payload?JSON.stringify(payload):undefined});
    if(!r.ok){const e=Error("Guest transfer could not finish");e.status=r.status;throw e}
    return r.json();
  };
  let destination=null;
  async function upload(){
    done.disabled=true;retry.classList.add("hidden");msg.textContent="Moving your guest tasks to your private workspace…";
    try{
      if(String(registration.user||"").trim().toLowerCase()!==username)throw Error();
      let current=await rpc();if(!matches(current)||destination&&current.spaceId!==destination)throw Error();
      destination=current.spaceId;
      const source=local.data;
      // Preserve IDs and only append missing items. Revision checks and stable
      // IDs make retries safe even if a previous response was lost.
      let conflicts=0,finished=false;
      for(let pass=0;pass<100;pass++){
        if(!matches(current)||current.spaceId!==destination||!current.data)throw Error();
        const data=structuredClone(current.data),projectIds=new Set(data.projects.map(p=>p.id)),taskIds=new Set(data.tasks.map(t=>t.id));
        const missingProjects=source.projects.filter(p=>!projectIds.has(p.id));
        const missingTasks=source.tasks.filter(t=>!taskIds.has(t.id));
        if(!missingProjects.length&&!missingTasks.length){finished=true;break}
        const projects=missingProjects.slice(0,20).map(p=>({...p,workspace:destination}));
        for(const p of projects)projectIds.add(p.id);
        const tasks=[];
        let candidates=missingTasks;
        while(candidates.length&&tasks.length<100){
          let advanced=false;const later=[];
          for(const t of candidates){
            if(tasks.length>=100||(t.project&&!projectIds.has(t.project))||(t.parentId&&!taskIds.has(t.parentId))){later.push(t);continue}
            tasks.push({...t,assignee:t.assignee==="Guest"?current.user:""});taskIds.add(t.id);advanced=true;
          }
          if(!advanced)break;candidates=later;
        }
        if(!projects.length&&!tasks.length)throw Error();
        data.projects.push(...projects);data.tasks.push(...tasks);
        try{current=await rpc("PUT",{revision:current.revision,data},destination);conflicts=0}
        catch(e){if(e.status!==409||++conflicts>3)throw e;current=await rpc("GET",undefined,destination)}
      }
      if(!finished)throw Error();
      if(localStorage.getItem(key)===original)localStorage.removeItem(key);
      msg.textContent="Guest tasks and projects are in your private workspace.";
    }catch{
      msg.textContent="Transfer didn’t finish. Your guest data is still saved in this browser.";
      retry.classList.remove("hidden");
    }finally{done.disabled=false}
  }
  retry.onclick=upload;upload();
}
window.todoRecovery={initQuestions,questions,showCode,clearPending,pending,stepForm,markInviteAuthenticated,openAuth:m=>openAuth(m)};
let promise;
async function config(){if(!promise)promise=(async()=>{const r=await fetch("/api/auth-config",{cache:"no-store",signal:AbortSignal.timeout(12000)}),c=await r.json();if(!r.ok||!c.sitekey)throw Error(c.error||"Security check unavailable");if(!window.turnstile)await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";s.async=true;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error("Security check unavailable"))};document.head.append(s)});return c.sitekey})().catch(e=>{promise=null;throw e});return promise}
function challenge(box,key,cb){return window.turnstile.render(box,{sitekey:key,action:"login",theme:document.documentElement.dataset.theme==="dark"?"dark":"light",size:"flexible",callback:token=>cb("Security check complete.",token),"expired-callback":()=>cb("Security check expired. Retry.",""),"error-callback":()=>{cb("Security check failed. Retry.","");return true},"timeout-callback":()=>cb("Security check timed out. Retry.","")})}
let loginWidget=null,loginToken="",starting=false;
function loginStatus(msg,token=""){loginToken=token;$("#verifyStatus").textContent=msg;$("#signIn").disabled=!token;$("#retryVerify").classList.toggle("hidden",!!token)}
async function startVerification(){if(starting||loginWidget!==null||$("#login").classList.contains("hidden"))return;starting=true;try{const k=await config();if(!$("#login").classList.contains("hidden"))loginWidget=challenge("#turnstileBox",k,loginStatus)}catch(e){loginStatus(e.message)}finally{starting=false}if(pending.activate&&!dialog.open&&!$("#login").classList.contains("hidden"))openAuth("activate")}
window.startVerification=startVerification;
$("#retryVerify").onclick=()=>{if(loginWidget!==null){loginStatus("Checking…");window.turnstile.reset(loginWidget)}else startVerification()};
$("#loginForm").addEventListener("submit",e=>{if(!loginToken){e.preventDefault();return}$("#signIn").disabled=true;$("#signIn").textContent="Signing in…"});
$("#showPassword").onclick=()=>{const p=$("#loginForm").elements.password;p.type=p.type==="password"?"text":"password";$("#showPassword").textContent=p.type==="password"?"Show":"Hide"};
const errors={rate:"Too many attempts. Try again later.",credentials:"Incorrect username or password.",origin:"Refresh and try again.",unavailable:"Service unavailable. Try again.",verification:"Complete the security check again."};
const err=new URLSearchParams(location.search).get("login_error");if(errors[err]){$("#loginError").textContent=errors[err];history.replaceState(null,"",location.pathname)}
let mode="register",widget=null,token="",generation=0,submitting=false;
const visible=(el,on)=>{el.classList.toggle("hidden",!on);for(const x of el.querySelectorAll("input,select,button"))x.disabled=!on};
function authStatus(msg,t=""){token=t;$("#authVerifyStatus").textContent=msg;$("#authSubmit").disabled=!t||submitting}
async function resetChallenge(){const gen=++generation;authStatus("Preparing security check…");try{const k=await config();if(gen!==generation||!dialog.open)return;if(widget!==null)window.turnstile.remove(widget);widget=challenge("#authChallenge",k,authStatus)}catch(e){authStatus(e.message);$("#authVerifyStatus").textContent+=" Close and reopen to retry."}}
function openAuth(m){mode=m;f.reset();dialog.querySelector(".dialog-error").textContent="";$("#authHeading").textContent=m==="activate"?"Activate account":m==="register"?"Create account":"Recover account";$("#authIntro").textContent=m==="activate"?"Choose your password and recovery questions.":m==="register"?"No email required. Choose a username and password.":"Enter your username and saved recovery code.";f.elements.username.value=m==="activate"?pending.username||"":"";f.elements.username.readOnly=m==="activate"&&!!pending.username;f.elements.username.dataset.newUsername=String(m==="register");f.elements.username.maxLength=m==="register"?15:32;f.elements.username.setCustomValidity("");$("#authUsernameHint").hidden=m!=="register";visible($("#recoveryCodeField"),m==="recover");f.elements.code.required=m==="recover";f.elements.code.readOnly=false;visible($("#authPasswordFields"),m!=="recover");f.elements.password.required=m!=="recover";visible($("#authQuestions"),m!=="recover");$("#recoveryAnswers").replaceChildren();visible($("#recoveryAnswers"),false);if(m!=="recover")initQuestions($("#authQuestions"));$("#authSubmit").textContent=m==="recover"?"Continue":m==="activate"?"Activate":"Create account";if(!dialog.open)dialog.showModal();if(m==="recover"){stopSteps(f);resetChallenge()}else stepForm(f,{onReady:resetChallenge})}
dialog.addEventListener("close",()=>{generation++;if(widget!==null&&window.turnstile){window.turnstile.remove(widget);widget=null}token="";stopSteps(f);f.reset()});
$("#registerOpen").onclick=$("#guestRegister").onclick=$("#guestSync").onclick=()=>openAuth("register");$("#recoverOpen").onclick=()=>openAuth("recover");
f.onsubmit=async e=>{e.preventDefault();if(submitting||!token)return;submitting=true;$("#authSubmit").disabled=true;dialog.querySelector(".dialog-error").textContent="";try{const p={username:f.elements.username.value,password:f.elements.password.value,turnstileToken:token,remember:true};let op=mode;if(mode==="register"||mode==="activate"){p.questions=questions($("#authQuestions"));if(mode==="activate")p.activation=pending.activate}else{p.code=f.elements.code.value.trim();op=mode==="recover"?"recover_questions":"recover_reset";if(mode==="reset")p.answers=[...$("#recoveryAnswers").querySelectorAll("input")].map(x=>x.value)}const r=await fetch("/api/"+op,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(p),signal:AbortSignal.timeout(25000)}),out=await r.json();if(!r.ok)throw Error(out.error||"Request failed");if(mode==="recover"){mode="reset";visible($("#authPasswordFields"),true);f.elements.password.required=true;f.elements.username.readOnly=true;f.elements.code.readOnly=true;const root=$("#recoveryAnswers");visible(root,true);for(const q of out.questions){const l=document.createElement("label");l.textContent=q;const i=document.createElement("input");visibleAnswer(i);i.required=true;i.maxLength=128;l.append(i);root.append(l)}$("#authSubmit").textContent="Reset password";return}const reset=mode==="reset";dialog.close();clearPending("activate");clearPending("username");if(!reset)try{sessionStorage.setItem("todo-welcome","1")}catch{}if(op==="register"){showGuestTransfer(out,p.username);return}showCode(out.recoveryCode,()=>location.reload())}catch(e){dialog.querySelector(".dialog-error").textContent=e.message}finally{submitting=false;if(dialog.open)resetChallenge()}};
window.addEventListener("pageshow",()=>{if(!$("#login").classList.contains("hidden")){if(loginWidget!==null)window.turnstile.reset(loginWidget);else startVerification()}});
setTimeout(startVerification,1200);
})();