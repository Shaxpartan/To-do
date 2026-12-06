const enc = new TextEncoder();
const equal = (a,b) => { if(typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let x=0; for(let i=0;i<a.length;i++) x|=a.charCodeAt(i)^b.charCodeAt(i); return x===0; };
async function sign(value,env) {
  const key=await crypto.subtle.importKey("raw",enc.encode(env.SESSION_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(value))),x=>x.toString(16).padStart(2,"0")).join("");
}
const security={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin"};
const json=(v,status=200,headers={})=>Response.json(v,{status,headers:{...security,...headers}});
async function db(env,method="GET",revision=0,data) {
  const url=env.DB_URL+"/rest/v1/overspill_todo_workspace?id=eq.1"+(method==="PATCH"?"&revision=eq."+revision:"")+"&select=revision,data";
  const r=await fetch(url,{method,headers:{apikey:env.DB_KEY,"x-todo-db-secret":env.DB_SECRET,"Content-Type":"application/json",Prefer:"return=representation"},body:method==="PATCH"?JSON.stringify({revision:revision+1,data,updated_at:new Date().toISOString()}):undefined});
  if(!r.ok) throw Error("Database request failed");
  return (await r.json())[0];
}
export default {async fetch(request,env) {
  try {
    const url=new URL(request.url), path=url.pathname;
    if(!path.startsWith("/api/")) return env.ASSETS.fetch(request);
    if(!["USER1","USER2","PASS1","PASS2","SESSION_SECRET","DB_URL","DB_KEY","DB_SECRET"].every(k=>env[k])) return json({error:"Server configuration incomplete"},503);
    if(request.method!=="GET" && request.headers.get("Origin")!==url.origin) return json({error:"Invalid origin"},403);
    const names=[env.USER1,env.USER2];
    if(path==="/api/login" && request.method==="POST"){
      const a=await request.json();
      // Preserve compatibility with credentials copied from comma-delimited setup notes.
      // An explicitly configured trailing comma remains part of the password.
      const user=names.find((n,i)=>{
        const password=i?env.PASS2:env.PASS1;
        return equal(n,typeof a.username==="string"?a.username.trim():a.username)
          && (equal(password,a.password)||(!password.endsWith(",")&&equal(password+",",a.password)));
      });
      if(!user) return json({error:"Invalid credentials"},401);
      const t=encodeURIComponent(user)+"."+String(Date.now()+86400000);
      return json({user},200,{"Set-Cookie":"todo_session="+t+"."+await sign(t,env)+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=86400"});
    }
    if(path==="/api/logout" && request.method==="POST")return json({},200,{"Set-Cookie":"todo_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"});
    const token=(request.headers.get("Cookie")||"").match(/(?:^|; )todo_session=([^;]+)/)?.[1]||"";
    const parts=token.split("."), signature=parts.pop(), exp=parts.pop(), encoded=parts.join("."), user=decodeURIComponent(encoded);
    if(!names.includes(user)||!(Number(exp)>Date.now())||!equal(signature,await sign(encoded+"."+exp,env)))return json({error:"Sign in required"},401);
    if(path==="/api/state"&&request.method==="GET"){
      const state=await db(env);
      return state?json({...state,user,members:names}):json({error:"Workspace not initialized"},503);
    }
    if(path==="/api/state"&&request.method==="PUT"){
      const a=await request.json();
      if(!Number.isSafeInteger(a.revision)||!a.data||!["tasks","projects","workspaces","activity"].every(k=>Array.isArray(a.data[k]))||JSON.stringify(a.data).length>1000000)return json({error:"Invalid workspace"},400);
      const state=await db(env,"PATCH",a.revision,a.data);
      return state?json(state):json({error:"Workspace changed. Refresh before retrying."},409);
    }
    return json({error:"Not found"},404);
  } catch {return json({error:"Service unavailable"},503);}
}};
