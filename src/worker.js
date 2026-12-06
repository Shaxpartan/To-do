const enc=new TextEncoder();
const equal=(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0};
async function sign(value,env){const key=await crypto.subtle.importKey("raw",enc.encode(env.SESSION_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(value))),x=>x.toString(16).padStart(2,"0")).join("")}
const security={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin"};
const csp="default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://challenges.cloudflare.com; img-src 'self' data: https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
const json=(v,status=200,headers={})=>Response.json(v,{status,headers:{...security,...headers}});
const redirect=(location,cookie)=>new Response(null,{status:303,headers:{...security,Location:location,...(cookie?{"Set-Cookie":cookie}:{})}});
const cookieBase="; Path=/; HttpOnly; Secure; SameSite=Lax";
const sessionName="__Host-todo_session";
async function readSession(request,env,names){try{const cookies=Object.fromEntries((request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.includes("=")).map(x=>{const i=x.indexOf("=");return [x.slice(0,i),x.slice(i+1)]}));const token=cookies[sessionName]||cookies.todo_session||"";const parts=token.split("."),signature=parts.pop(),payload=parts.join(".");const fields=payload.split(".");const user=decodeURIComponent(fields[0]||""),expiry=Number(fields[1]);if(!names.includes(user)||!Number.isFinite(expiry)||expiry<=Date.now()||!equal(signature,await sign(payload,env)))return null;return user}catch{return null}}
async function verifyTurnstile(token,request,env){if(typeof token!=="string"||!token||token.length>2048)return false;const body=new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token});const ip=request.headers.get("CF-Connecting-IP");if(ip)body.set("remoteip",ip);const r=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("Verification unavailable");const v=await r.json();return v.success===true&&v.hostname===new URL(request.url).hostname&&v.action==="login"}
async function db(env,method="GET",revision=0,data){const url=env.DB_URL+"/rest/v1/overspill_todo_workspace?id=eq.1"+(method==="PATCH"?"&revision=eq."+revision:"")+"&select=revision,data";const r=await fetch(url,{method,headers:{apikey:env.DB_KEY,"x-todo-db-secret":env.DB_SECRET,"Content-Type":"application/json",Prefer:"return=representation"},body:method==="PATCH"?JSON.stringify({revision:revision+1,data,updated_at:new Date().toISOString()}):undefined});if(!r.ok){console.error("Workspace database HTTP status",r.status);throw Error("Database request failed")}return (await r.json())[0]}
function webpBytes(value){
 if(typeof value!=="string"||value.length>90000||!/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
 try{const b=Uint8Array.from(atob(value.slice(23)),c=>c.charCodeAt(0)),v=new DataView(b.buffer);
 const ascii=(i,n)=>String.fromCharCode(...b.slice(i,i+n));if(b.length<25||b.length>65536||ascii(0,4)!=="RIFF"||ascii(8,4)!=="WEBP"||v.getUint32(4,true)+8!==b.length)return null;
 let image=0,w=0,h=0,icc=0;for(let i=12;i+8<=b.length;){const type=ascii(i,4),n=v.getUint32(i+4,true),o=i+8,end=o+n;if(end>b.length)return null;
 if(type==="VP8X"){if(n!==10||(b[o]&~0x30)!==0)return null;w=1+b[o+4]+(b[o+5]<<8)+(b[o+6]<<16);h=1+b[o+7]+(b[o+8]<<8)+(b[o+9]<<16);if(w>256||h>256)return null}
 else if(type==="VP8 "){if(n<10||b[o+3]!==157||b[o+4]!==1||b[o+5]!==42)return null;w=v.getUint16(o+6,true)&0x3fff;h=v.getUint16(o+8,true)&0x3fff;image++}
 else if(type==="VP8L"){if(n<5||b[o]!==47)return null;const bits=v.getUint32(o+1,true);w=1+(bits&0x3fff);h=1+((bits>>>14)&0x3fff);image++}
 else if(type==="ICCP"){if(++icc>1||n<128||n>4096)return null}
 else if(type!=="ALPH")return null;
 if(w>256||h>256)return null;i=end+(n&1);if(i>b.length)return null;
 }return image===1&&w>0&&h>0?b:null}catch{return null}
}

async function readProfileBody(request){const reader=request.body?.getReader();if(!reader)return null;let chunks=[],size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>100000){await reader.cancel();return null}chunks.push(value)}}finally{reader.releaseLock()}try{const b=new Uint8Array(size);let offset=0;for(const v of chunks){b.set(v,offset);offset+=v.length}return JSON.parse(new TextDecoder().decode(b))}catch{return null}}
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,formLogin=path==="/api/login"&&request.method==="POST"&&!request.headers.get("Content-Type")?.includes("application/json");
 const fail=(code,message,status)=>formLogin?redirect("/?login_error="+code):json({error:message},status);
 try{
  if(!path.startsWith("/api/")){const asset=await env.ASSETS.fetch(request);const headers=new Headers(asset.headers);for(const [k,v] of Object.entries(security))headers.set(k,v);headers.set("Content-Security-Policy",csp);const body=headers.get("Content-Type")?.includes("text/html")?(await asset.text()).replaceAll('content="/social-preview.png"','content="'+new URL("/social-preview.png",url.origin).href+'"'):asset.body;return new Response(body,{status:asset.status,statusText:asset.statusText,headers})}
  if(path==="/api/auth-config"&&request.method==="GET"){return env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SECRET?json({sitekey:env.TURNSTILE_SITE_KEY}):json({error:"Verification is temporarily unavailable."},503)}
  if(!["USER1","USER2","PASS1","PASS2","SESSION_SECRET","DB_URL","DB_KEY","DB_SECRET"].every(k=>env[k]))return fail("unavailable","Server configuration incomplete",503);
  if(!["GET","HEAD"].includes(request.method)&&request.headers.get("Origin")!==url.origin)return fail("origin","Refresh the page and try again.",403);
  const names=[env.USER1,env.USER2];
  if(path==="/api/login"&&request.method==="POST"){
   if(!env.TURNSTILE_SECRET||!env.TURNSTILE_SITE_KEY)return fail("unavailable","Verification is unavailable.",503);
   const a=formLogin?Object.fromEntries(await request.formData()):await request.json();
   if(!await verifyTurnstile(a["cf-turnstile-response"]||a.turnstileToken,request,env))return fail("verification","Please complete the security check again.",400);
   const user=names.find((n,i)=>{const password=i?env.PASS2:env.PASS1;return equal(n,typeof a.username==="string"?a.username.trim():a.username)&&(equal(password,a.password)||(!password.endsWith(",")&&equal(password+",",a.password)))});
   if(!user)return fail("credentials","Incorrect username or password.",401);
   const remember=a.remember==="on"||a.remember===true,seconds=remember?30*86400:86400;
   const payload=encodeURIComponent(user)+"."+String(Date.now()+seconds*1000)+"."+crypto.randomUUID();
   const cookie=sessionName+"="+payload+"."+await sign(payload,env)+cookieBase+(remember?"; Max-Age="+seconds:"");
   return formLogin?redirect("/",cookie):json({user},200,{"Set-Cookie":cookie});
  }
  if(path==="/api/logout"&&request.method==="POST"){const headers=new Headers(security);headers.append("Set-Cookie",sessionName+"="+cookieBase+"; Max-Age=0");headers.append("Set-Cookie","todo_session="+cookieBase+"; Max-Age=0");return Response.json({}, {headers})}
  const user=await readSession(request,env,names);
  if(!user)return json({error:"Sign in required"},401);
  if(path==="/api/state"&&request.method==="GET"){const state=await db(env);return state?json({...state,user,members:names}):json({error:"Workspace not initialized"},503)}
  if(path==="/api/profile"&&request.method==="POST"){
   if(!request.headers.get("Content-Type")?.includes("application/json"))return json({error:"JSON required"},415);
   const p=await readProfileBody(request);if(!p||!Object.hasOwn(p,"avatar")||(p.avatar!==null&&!webpBytes(p.avatar)))return json({error:"Choose a valid optimized WebP picture"},400);
   for(let attempt=0;attempt<4;attempt++){
    const current=await db(env);if(!current)return json({error:"Workspace unavailable"},503);
    const d=current.data,now=Date.now(),history=(Array.isArray(d.avatarUpdates?.[user])?d.avatarUpdates[user]:[]).filter(t=>Number.isFinite(t)&&t>now-3600000);
    if(history.length>=10)return json({error:"Profile picture update limit reached. Try again later."},429);
    d.avatars={...d.avatars};if(p.avatar===null)delete d.avatars[user];else d.avatars[user]=p.avatar;
    d.avatarUpdates={...d.avatarUpdates,[user]:[...history,now]};
    if(JSON.stringify(d).length>1000000)return json({error:"Workspace storage limit reached"},413);
    const next=await db(env,"PATCH",current.revision,d);if(next)return json(next);
   }return json({error:"Workspace changed. Try again."},409);
  }
  if(path==="/api/state"&&request.method==="PUT"){const a=await request.json();if(!Number.isSafeInteger(a.revision)||!a.data||!["tasks","projects","workspaces","activity"].every(k=>Array.isArray(a.data[k]))||JSON.stringify(a.data).length>1000000)return json({error:"Invalid workspace"},400);const current=await db(env);if(!current||current.revision!==a.revision)return json({error:"Workspace changed. Refresh before retrying."},409);a.data.avatars=current.data.avatars||{};a.data.avatarUpdates=current.data.avatarUpdates||{};if(JSON.stringify(a.data).length>1000000)return json({error:"Workspace storage limit reached"},413);const state=await db(env,"PATCH",a.revision,a.data);return state?json(state):json({error:"Workspace changed. Refresh before retrying."},409)}
  return json({error:"Not found"},404);
 }catch(e){console.error("Request failed",path,e?.name||"Error");return fail("unavailable","Service unavailable. Please try again.",503)}
}};
