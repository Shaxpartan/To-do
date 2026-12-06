(()=>{"use strict";if(window.__overspillLoginInitialized)return;window.__overspillLoginInitialized=true;const $=s=>document.querySelector(s);let verificationStarted=false,widgetId=null,verified=false;
const loginErrors={credentials:"Incorrect username or password. Try again.",verification:"Security check expired or failed. Please try again.",origin:"Refresh the page and try again.",unavailable:"Sign-in is temporarily unavailable. Please try again."};
function verificationStatus(text,ready=false,retry=false){verified=ready;$("#verifyStatus").textContent=text;$("#signIn").disabled=!ready;$("#retryVerify").classList.toggle("hidden",!retry)}
async function startVerification(){
 if(verificationStarted||$("#login").classList.contains("hidden"))return;
 verificationStarted=true;verificationStatus("Preparing security check…");
 try{
   const response=await fetch("/api/auth-config",{credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(12000)});const config=await response.json();if(!response.ok||!config.sitekey)throw Error(config.error||"Security check unavailable.");
   if(!window.turnstile){await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";script.async=true;script.onload=resolve;script.onerror=()=>reject(Error("Security check could not load."));document.head.append(script)})}
   if(!window.turnstile)throw Error("Security check could not load.");
   widgetId=window.turnstile.render("#turnstileBox",{sitekey:config.sitekey,action:"login",theme:document.documentElement.dataset.theme==="dark"?"dark":"light",size:"flexible",callback:()=>verificationStatus("Security check complete.",true),"expired-callback":()=>verificationStatus("Security check expired. Retry to continue.",false,true),"error-callback":()=>{verificationStatus("Security check failed. Try again.",false,true);return true},"timeout-callback":()=>verificationStatus("Security check timed out. Retry to continue.",false,true)});
 }catch(e){verificationStarted=false;verificationStatus(e.message||"Could not prepare security check.",false,true)}
}
$("#retryVerify").onclick=()=>{if(widgetId!==null&&window.turnstile){verificationStatus("Checking…");window.turnstile.reset(widgetId)}else{verificationStarted=false;startVerification()}};
$("#loginForm").addEventListener("submit",e=>{if(!verified){e.preventDefault();verificationStatus("Complete the security check first.",false,true);return}$("#signIn").disabled=true;$("#signIn").textContent="Signing in…";$("#loginError").textContent=""});
const loginError=new URLSearchParams(location.search).get("login_error");if(loginErrors[loginError]){$("#loginError").textContent=loginErrors[loginError];try{history.replaceState(null,"",location.pathname)}catch{}}
$("#showPassword").onclick=()=>{const f=$("#loginForm").elements.password;f.type=f.type==="password"?"text":"password";$("#showPassword").textContent=f.type==="password"?"Show":"Hide";$("#showPassword").setAttribute("aria-label",f.type==="password"?"Show password":"Hide password")};

window.startVerification=startVerification;window.addEventListener("pageshow",()=>{if(!$("#login").classList.contains("hidden")){if(widgetId!==null&&window.turnstile){verificationStatus("Checking…");window.turnstile.reset(widgetId)}else startVerification()}});setTimeout(()=>{if(!$("#login").classList.contains("hidden"))startVerification()},1200);})();