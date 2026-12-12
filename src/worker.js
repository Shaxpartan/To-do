const enc=new TextEncoder();
const security={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
const csp="default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://www.clarity.ms https://scripts.clarity.ms; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://challenges.cloudflare.com https://*.clarity.ms https://c.bing.com; img-src 'self' data: blob: https://challenges.cloudflare.com https://*.clarity.ms https://c.bing.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
const json=(v,status=200,headers={})=>Response.json(v,{status,headers:{...security,...headers}});
const cookieName="__Host-todo_session",cookieBase="; Path=/; HttpOnly; Secure; SameSite=Lax";
const clearCookie=cookieName+"="+cookieBase+"; Max-Age=0";
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
const randomToken=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const readCookie=request=>(request.headers.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(cookieName+"="))?.slice(cookieName.length+1)||"";
const isToken=t=>/^[a-f0-9]{64}$/.test(t||"");
async function ipKey(ip,env){const key=await crypto.subtle.importKey("raw",enc.encode(env.DB_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",key,enc.encode(ip)))}
async function readBody(req,limit){
 const len=Number(req.headers.get("Content-Length")||0);if(len>limit)throw Object.assign(Error("Request too large"),{status:413});
 const reader=req.body?.getReader();if(!reader)return "";let size=0,chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Object.assign(Error("Request too large"),{status:413})}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let off=0;for(const v of chunks){bytes.set(v,off);off+=v.length}return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}
async function verify(token,req,env){
 if(typeof token!=="string"||!token||token.length>2048)return false;
 const body=new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token});
 const ip=req.headers.get("CF-Connecting-IP");if(ip)body.set("remoteip",ip);
 const r=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body,signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Verification unavailable");const v=await r.json();return v.success===true&&v.hostname===new URL(req.url).hostname&&v.action==="login";
}
async function rpc(op,p,token,ip,env){
 const r=await fetch(env.DB_URL.replace(/\/$/,"")+"/rest/v1/rpc/todo_v2_api",{method:"POST",headers:{apikey:env.DB_KEY,"x-todo-db-secret":env.DB_SECRET,"Content-Type":"application/json"},body:JSON.stringify({op,p,session_token:token,ip_key:ip}),signal:AbortSignal.timeout(20000)});
 if(!r.ok){console.error("Todo database HTTP",r.status);throw Error("Database unavailable")}
 return r.json();
}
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
// Temporary upgrade bridge; fresh installs do not configure legacy credentials.
function legacyMatches(p,env){
 if(typeof p.username!=="string"||typeof p.password!=="string"||p.password.length>128)return false;
 const equal=(a,b)=>{if(typeof a!=="string"||typeof b!=="string")return false;let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0};
 return [[env.USER1,env.PASS1],[env.USER2,env.PASS2]].some(([n,pw])=>typeof n==="string"&&typeof pw==="string"&&pw.length>0&&n.toLowerCase()===p.username.trim().toLowerCase()&&(equal(pw,p.password)||(!pw.endsWith(",")&&equal(pw+",",p.password))));
}
const authOps=new Set(["login","register","activate","recover_questions","recover_reset"]);
const postOps=new Set(["setup","profile","logout","team_create","presence","team_settings","team_leave","team_delete","invite_create","invite_revoke","invite_public_preview","invite_preview","invite_join","discover_join","member_role","member_remove","member_ban","member_unban","admin_create","admin_disable","export","import",...authOps]);
const getOps=new Set(["me","state","discover","invite_list","ban_list","admin_list","avatar","public_team_avatar"]);
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,method=request.method,formLogin=path==="/api/login"&&method==="POST"&&request.headers.get("Content-Type")?.includes("application/x-www-form-urlencoded");
 const redirect=(target,cookie)=>new Response(null,{status:303,headers:{...security,Location:target,...(cookie?{"Set-Cookie":cookie}:{})}});
 const fail=(msg,status=400)=>formLogin?redirect("/?login_error="+(status===429?"rate":status===401?"credentials":status===403?"origin":status===503?"unavailable":"verification")):json({error:msg},status,status===429?{"Retry-After":"60"}:{});
 try{
 if(!path.startsWith("/api/")){const asset=await env.ASSETS.fetch(request);const headers=new Headers(asset.headers);for(const [k,v] of Object.entries(security))headers.set(k,v);headers.set("Content-Security-Policy",csp);const body=headers.get("Content-Type")?.includes("text/html")?(await asset.text()).replace(/content="(\/social-preview\.png|\/invite\/share-card(?:-light)?\.png)"/g,(_,path)=>'content="'+new URL(path,url.origin).href+'"'):asset.body;return new Response(body,{status:asset.status,statusText:asset.statusText,headers})}
 if(!["DB_URL","DB_KEY","DB_SECRET","TURNSTILE_SITE_KEY","TURNSTILE_SECRET","API_LIMIT","AUTH_LIMIT"].every(k=>env[k]))return fail("Service configuration incomplete",503);
 const rawIp=request.headers.get("CF-Connecting-IP")||"unknown";const ip=await ipKey(rawIp,env);
 const token=readCookie(request);if(!(await env.API_LIMIT.limit({key:ip})).success)return fail("Too many requests",429);
 // One opt-in public cameo. No account identifier, membership, or workspace data is accepted or returned.
 if(path==="/api/guest-avatar"&&method==="GET"){
  if(url.hostname!=="todo.overspill.net"||url.search)return fail("Not found",404);
  const result=await rpc("guest_avatar",{},"",ip,env),photo=webpBytes(result?.avatar);
  if(!photo)return fail("Profile picture unavailable",404);
  return new Response(photo,{headers:{...security,"Cache-Control":"public, max-age=60, must-revalidate","Content-Type":"image/webp","Cross-Origin-Resource-Policy":"same-origin"}});
 }
 if(path==="/api/auth-config"&&method==="GET")return json({sitekey:env.TURNSTILE_SITE_KEY});
 if(method!=="GET"&&request.headers.get("Origin")!==url.origin)return fail("Refresh the page and try again.",403);
 let op=path.slice(5),p={};
 if(op==="state"&&method==="PUT")op="state_put";
 if(method==="GET"&&getOps.has(op)){for(const key of ["spaceId","accountId","after","v","knownVersion"])if(url.searchParams.has(key))p[key]=url.searchParams.get(key)}
 else if((method==="POST"&&postOps.has(op))||(method==="PUT"&&op==="state_put")){
 const type=request.headers.get("Content-Type")||"";const limit=op==="import"?1900000:op==="state_put"?26000000:(op==="profile"||op==="team_settings")?100000:16000;
 const raw=await readBody(request,limit);
 if(formLogin)p=Object.fromEntries(new URLSearchParams(raw));else{if(!type.includes("application/json"))return fail("JSON required",415);try{p=JSON.parse(raw)}catch{return fail("Invalid request")}if(!p||typeof p!=="object"||Array.isArray(p))return fail("Invalid request")}
 if(op==="state_put"&&url.searchParams.has("spaceId"))p.spaceId=url.searchParams.get("spaceId");
 }else return fail("Not found",404);
 if(authOps.has(op)){
 if(!(await env.AUTH_LIMIT.limit({key:ip})).success)return fail("Too many attempts",429);
 const proof=p["cf-turnstile-response"]||p.turnstileToken;delete p["cf-turnstile-response"];delete p.turnstileToken;
 if(!await verify(proof,request,env))return fail("Complete the security check again.",400);
 p.remember=p.remember==="on"||p.remember===true;
 const t=randomToken(),r=await rpc(op==="login"&&legacyMatches(p,env)?"legacy_claim":op,p,t,ip,env);if(r?.error)return fail(r.error,r.status||400);
 if(op==="recover_questions"||op==="recover_reset")return json(r,200,op==="recover_reset"?{"Set-Cookie":clearCookie}:{});
 const cookie=cookieName+"="+t+cookieBase+(p.remember?"; Max-Age=2592000":"");
 return formLogin?redirect("/",cookie):json(r,200,{"Set-Cookie":cookie});
 }
 if(op==="invite_public_preview"){
 if(typeof p.token!=="string"||!/^[a-f0-9]{48}$/.test(p.token))return json({status:"expired"});
 const r=await rpc(op,{token:p.token},"",ip,env);
 if(r?.error)return fail(r.error,r.status||400);
 if(r?.status!=="active")return json({status:"expired"});
 const avatar=r.avatar==="/overspill-mark.svg"||webpBytes(r.avatar)?r.avatar:null;
 return json({status:"active",name:r.name,avatar,memberCount:r.memberCount});
 }
 if(!isToken(token))return fail("Sign in required",401);
 if((op==="profile"||op==="team_settings"&&Object.hasOwn(p,"avatar"))&&p.avatar!==null&&!webpBytes(p.avatar))return fail("Choose a valid optimized WebP image",400);
 const r=await rpc(op,p,token,ip,env);
 if(r?.error)return fail(r.error,r.status||400);
 if(op==="logout")return json({},200,{"Set-Cookie":clearCookie});
 if(op==="public_team_avatar"){
 const image=webpBytes(r.avatar);if(!image)return fail("Team picture not found",404);
 return new Response(image,{headers:{...security,"Cache-Control":"private, no-store","Content-Type":"image/webp","Vary":"Cookie"}});
 }
 if(op==="avatar"){
 const b=webpBytes(r.avatar);if(!b)return fail("Profile picture unavailable",404);
 return new Response(b,{headers:{...security,"Cache-Control":p.spaceId?"private, no-store":"private, max-age=900","Content-Type":"image/webp",Vary:"Cookie"}});
 }
 return json(r);
 }catch(e){console.error("Todo API failure",e?.name||"Error");return fail(e.status===413?"Request too large":"Service unavailable. Please try again.",e.status===413?413:503)}
}};
