(()=>{
"use strict";
const el=id=>document.getElementById(id), day=86400000, max=20;
const variants={
  overdue:[
    "This is past due. Decide whether to finish it or pick a new date.","Missed the deadline? Set the next realistic checkpoint.","Behind schedule. Identify the smallest step you can finish now.","Overdue: check whether this is still worth doing.","This slipped. Check whether it’s blocking another task.","This deadline passed. Make a plan before it slips again.","Past due: update anyone who’s waiting on it.","Still open after the due date. Reschedule it or close it out.","Give this overdue task a new owner or a new plan if needed.","A missed due date is a good time to trim this task’s scope."
  ],
  today:[
    "Due today. Check what’s left before calling it done.","Reserve time for this before the day fills up.","On today’s list. Is anything blocking the finish?","Due today: share an update if the deadline is at risk.","Do the part someone else needs first.","This is due today. Start with the next concrete step.","Review the checklist before you wrap up.","Check whether you’ll need a hand to get this done today.","A deadline today is a good reason to move this up the list.","Due today. If priorities changed, set a date you can keep."
  ],
  tomorrow:[
    "Due tomorrow. Is there something you can prep now?","Leave yourself a clear first step for tomorrow.","Check inputs and access before tomorrow’s deadline.","Due tomorrow. Put a work block on your calendar if needed.","Need feedback to finish? Ask before tomorrow.","Confirm who’s doing what before tomorrow.","This is due tomorrow. Break off anything you can finish now.","Plan time to check the work, not just do it.","Due tomorrow. Make sure dependencies are moving.","Leave this somewhere easy to find when you start tomorrow."
  ],
  soon:[
    "Due in two days. Pick your next step.","Two days left. Check if anyone else needs to weigh in.","Look at the requirements now, not on the due date.","Due in two days: make time for a final check.","Start any part that could take longer than expected.","Check for a blocker while there’s still time to solve it.","Two days out. Split this into smaller steps if it feels too big.","Schedule this around anything that’s already due sooner.","Confirm that the deadline still fits the work.","If this depends on another task, check its progress."
  ],
  upcoming:[
    "Three days left. Put this on your radar.","Due in three days. Do you have everything you need to start?","Check the scope while there’s still room to adjust.","Those three days will go fast. Choose when to start.","If this needs a handoff, plan it before the due date.","Read the notes so there are no surprises later.","Make a small start now if it’ll make the finish easier.","Check the owner and deadline before planning your week.","Give any slow dependencies a head start.","Make sure there’s enough room to finish and review."
  ]
};
const trigger=el("inboxReminders"),badge=el("inboxBadge"),feed=el("reminderFeed"),navCount=el("inboxCount"),
 summary=el("reminderSummary"),list=el("reminderList"),readAll=el("reminderReadAll");
const pop=el("reminderPopover"),quickList=el("reminderQuickList"),quickSummary=el("reminderQuickSummary"),
 quickRead=el("reminderQuickRead"),viewAll=el("reminderViewAll"),more=el("reminderMore");
let fullLimit=max, displayed="", lastUnread=0;
const welcomed=new Set();
const dayKey=()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/day};
const dayNumber=v=>{
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return NaN;
 const time=Date.parse(v+"T00:00:00Z");
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===v?time/day:NaN;
};
const hash=v=>Array.from(v).reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,0);
let state=null, key="", seen=new Set(), items=[];
function getSeen(k){
 try{const raw=JSON.parse(localStorage.getItem(k)||"[]");return new Set(Array.isArray(raw)?raw.filter(x=>typeof x==="string"):[])}
 catch{return new Set()}
}
function makeItems(s){
 const now=dayKey();
 const tasks=(s?.data?.tasks||[]).filter(t=>t.status!=="Done"&&t.id).map(task=>{
   const distance=dayNumber(task.due)-now;if(!Number.isFinite(distance)||distance>3)return null;
   const stage=distance<0?"overdue":distance===0?"today":distance===1?"tomorrow":distance===2?"soon":"upcoming";
   const id=JSON.stringify([task.id,task.due,stage]),options=variants[stage];
   return {task,distance,id,message:options[hash(id)%options.length],when:distance<0?"Overdue":distance===0?"Due today":distance===1?"Due tomorrow":"Due in "+distance+" days"};
 }).filter(Boolean).sort((a,b)=>a.distance-b.distance||String(a.task.id).localeCompare(String(b.task.id)));
 if(!s)return tasks;
 let welcome=s.guest===true;
 if(s.personal&&!welcome&&s.user){
  const k="overspill-todo-welcome-v1:"+String(s.user).normalize("NFKC").toLowerCase();
  try{
   if(sessionStorage.getItem("todo-welcome")==="1"){welcomed.add(k);localStorage.setItem(k,"1")}
   welcome=welcomed.has(k)||localStorage.getItem(k)==="1";
  }catch{welcome=welcomed.has(k)}
 }
 if(welcome)tasks.unshift({id:"welcome-v1",task:{title:"Welcome to Overspill Todo"},when:"Getting started",welcome:true,
  message:s.guest?"Explore your two starter projects. Your changes stay in this browser.":"Add your first task. Due-date reminders will show up here."});
 return tasks;
}
function mark(ids){
 if(!key)return;
 for(const id of ids){seen.delete(id);seen.add(id)}
 if(seen.size>8000)seen=new Set([...seen].slice(-8000));
 try{localStorage.setItem(key,JSON.stringify([...seen]))}catch{}
}
function render(s){
 state=s;
 const nextKey=s?"overspill-todo-inbox-v1:"+JSON.stringify([s.guest?"guest":"account",s.guest?"":String(s.user||"").normalize("NFKC").toLowerCase(),s.spaceId||""]):"";
 if(nextKey!==key){key=nextKey;fullLimit=max;seen=key?getSeen(key):new Set();lastUnread=0}
 items=makeItems(s);
 const count=items.reduce((total,i)=>total+Number(!seen.has(i.id)),0);
 trigger.setAttribute("aria-label",count?"Notifications, "+count+" unread":"Notifications");
 if(count>lastUnread){badge.classList.remove("notification-arrived");void badge.offsetWidth;badge.classList.add("notification-arrived")}
 lastUnread=count;
 badge.textContent=count>99?"99+":String(count);badge.classList.toggle("hidden",count===0);
 navCount.textContent=badge.textContent;navCount.classList.toggle("hidden",count===0);
 navCount.parentElement.setAttribute("aria-label",count?"Inbox, "+count+" unread":"Inbox");
 if(!s)closePopover(false);
 draw();
}
function draw(){
 const popup=!pop.classList.contains("hidden");
 const inFeed=!feed.classList.contains("hidden");
 if(!inFeed&&!popup){displayed="";return}
 const signature=JSON.stringify([key,popup,inFeed,fullLimit,items.map(i=>[i.id,i.task.title,seen.has(i.id)])]);
 if(signature===displayed)return;
 displayed=signature;
 if(popup)renderList(quickList,quickSummary,quickRead,4);
 if(inFeed)renderList(list,summary,readAll,fullLimit);
}
function renderList(target,status,markButton,limit){
 const unread=items.filter(i=>!seen.has(i.id));
 const ordered=[...unread,...items.filter(i=>seen.has(i.id))];
 const focused=document.activeElement?.dataset.reminderId;
 status.textContent=items.length?unread.length+" unread · "+items.length+(items.length===1?" notification":" notifications"):"You’re caught up. Due dates appear here up to three days ahead.";
 target.replaceChildren();
 for(const i of ordered.slice(0,limit)){
  const row=document.createElement("li"),b=document.createElement("button"),tag=document.createElement("span"),
  title=document.createElement("strong"),detail=document.createElement("span");
  b.type="button";b.className=seen.has(i.id)?"reminder-row":"reminder-row unread";b.dataset.reminderId=i.id;
  tag.className="reminder-when";tag.textContent=i.when;title.textContent=i.task.title||"Untitled task";detail.textContent=i.message;
  b.append(tag,title,detail);b.onclick=()=>{
   mark([i.id]);closePopover(false);render(state);
   if(i.welcome){if(feed.classList.contains("hidden"))window.todoApp?.openInbox()}
   else window.todoApp?.openReminderTask(i.task.id);
  };
  row.append(b);target.append(row);
  if(focused===i.id)b.focus({preventScroll:true});
 }
 if(!unread.length&&document.activeElement===markButton)(target.firstElementChild?.firstElementChild|| (target===quickList?viewAll:el("title"))).focus();
 markButton.disabled=!unread.length;markButton.classList.toggle("hidden",!unread.length);
 if(target===list)more.classList.toggle("hidden",ordered.length<=limit);
}
function place(){
 if(pop.classList.contains("hidden"))return;
 const r=trigger.getBoundingClientRect(),w=Math.min(356,document.documentElement.clientWidth-20);
 pop.style.left=Math.max(10,Math.min(r.right-w,document.documentElement.clientWidth-w-10))+"px";
 pop.style.top=Math.max(8,r.bottom+8)+"px";
 pop.style.maxHeight=Math.max(120,innerHeight-r.bottom-18)+"px";
}
function closePopover(restore){
 if(pop.classList.contains("hidden"))return;
 pop.classList.add("hidden");trigger.setAttribute("aria-expanded","false");displayed="";
 if(restore)trigger.focus();
}
trigger.onclick=()=>{
 if(!pop.classList.contains("hidden"))return closePopover(true);
 pop.classList.remove("hidden");trigger.setAttribute("aria-expanded","true");displayed="";place();render(state);el("reminderPopoverTitle").focus();
};
viewAll.onclick=()=>{closePopover(false);window.todoApp?.openInbox()};
more.onclick=()=>{const start=fullLimit;fullLimit+=max;draw();list.children[start]?.firstElementChild?.focus()};
for(const button of [readAll,quickRead])button.onclick=()=>{mark(items.map(i=>i.id));render(state)};
document.addEventListener("pointerdown",e=>{if(!trigger.contains(e.target)&&!pop.contains(e.target))closePopover(false)});
document.addEventListener("focusin",e=>{if(!trigger.contains(e.target)&&!pop.contains(e.target))closePopover(false)});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!pop.classList.contains("hidden")){e.preventDefault();closePopover(true)}});
window.addEventListener("resize",place);
window.addEventListener("scroll",place,true);
window.addEventListener("storage",e=>{if(key&&e.key===key){seen=getSeen(key);render(state)}});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&state)render(state)});
setInterval(()=>{if(!document.hidden&&state)render(state)},60000);
window.todoReminders={render};
})();
