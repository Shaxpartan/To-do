(()=> {
  // Move legacy invitation URLs before the app or its sign-in form mounts.
  const oldInvite=location.pathname==="/"&&new URLSearchParams(location.hash.slice(1));
  if(oldInvite&&oldInvite.has("invite")){
    window.todoInviteRedirecting=true;
    location.replace("/invite/#"+new URLSearchParams({invite:oldInvite.get("invite")||""}));
    return;
  }
  const key="overspill-todo-theme", media=matchMedia("(prefers-color-scheme: dark)");
  const choices=["light","dark","system"];
  let preference="system";
  try { const saved=localStorage.getItem(key); if(choices.includes(saved)) preference=saved; } catch {}
  function apply(){
    const actual=preference==="system"?(media.matches?"dark":"light"):preference;
    document.documentElement.dataset.theme=actual;
    document.documentElement.style.colorScheme=actual;
    document.querySelectorAll("[data-theme-picker]").forEach(el=>{el.value=preference;});
    const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=actual==="dark"?"#101116":"#ffffff";
  }
  function choose(value){if(!choices.includes(value))return;preference=value;try{localStorage.setItem(key,value)}catch{}apply()}
  apply();
  media.addEventListener("change",()=>{if(preference==="system")apply()});
  document.addEventListener("DOMContentLoaded",()=>{apply();document.querySelectorAll("[data-theme-picker]").forEach(el=>el.addEventListener("change",()=>choose(el.value)))});
  addEventListener("storage",e=>{if(e.key===key){preference=choices.includes(e.newValue)?e.newValue:"system";apply()}});
})();
