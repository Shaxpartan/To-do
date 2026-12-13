const {test} = require("node:test");
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");

const home = "https://todo.test";
const first = "11111111-1111-4111-8111-111111111111";
const second = "22222222-2222-4222-8222-222222222222";
const missing = "33333333-3333-4333-8333-333333333333";

async function fixture(t) {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined, args:["--no-sandbox"]});
  t.after(() => browser.close());
  const context = await browser.newContext();
  const requests = [];
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== home) return route.abort();
    if (url.pathname === "/api/state") {
      const id = url.searchParams.get("spaceId");
      requests.push(id);
      if (id && ![first,second].includes(id)) return route.fulfill({status:403,json:{error:"Forbidden"}});
      const sid = id || first;
      return route.fulfill({json:{spaceId:sid, spaceName:sid===first?"First team":"Second team", role:"owner", revision:0, user:"Test",members:["Test"],spaces:[{id:first,name:"First team"},{id:second,name:"Second team"}], data:{workspaces:[],projects:[],tasks:[],activity:[]}}});
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({json:{}});
    const local = path.join(__dirname,"..","public",url.pathname.endsWith("/")?url.pathname+"index.html":url.pathname);
    try {return await route.fulfill({path:local,body:await fs.readFile(local)})}
    catch {return route.fulfill({status:404})}
  });
  return {context,requests};
}

async function open(page) {
  await page.goto(home);
  await page.waitForFunction(() => !!window.todoApp?.getState());
}
const current = page => page.evaluate(() => window.todoApp.getState().spaceId);

test("remember the selected team in a fresh tab without session storage", async t => {
  const {context,requests} = await fixture(t);
  const page = await context.newPage();
  await open(page);
  assert.equal(await current(page),first);
  assert.equal(await page.evaluate(id => window.todoApp.switchSpace(id), second),true);
  await page.close();
  const newPage = await context.newPage();
  const offset = requests.length;
  await open(newPage);
  assert.equal(await current(newPage),second);
  assert.equal(requests[offset],second);
});

test("the app logo opens All tasks without document navigation or changing team", async t => {
  const {context} = await fixture(t);
  const page = await context.newPage();
  await open(page);
  assert.equal(await page.evaluate(id => window.todoApp.switchSpace(id),second),true);
  await page.locator('[data-view="today"]').click();
  assert.equal(await page.locator("#title").textContent(),"Today");
  await page.evaluate(() => {window.testDocumentMarker = true});
  await page.locator("#sidebar .brand").click();
  assert.equal(await page.locator("#title").textContent(),"All tasks");
  assert.equal(await page.evaluate(() => window.testDocumentMarker),true);
  assert.equal(await current(page),second);
});

test("the invite logo cannot accidentally abandon the invitation", async t => {
  const {context} = await fixture(t);
  const page = await context.newPage();
  await page.goto(home+"/invite/");
  await page.locator(".mast .brand").click();
  assert.equal(new URL(page.url()).pathname,"/invite/");
  assert.equal(await page.locator("#leaveInvite").getAttribute("href"),"/");
});

test("a stale cookie falls back through the authorized API and is replaced", async t => {
  const {context,requests} = await fixture(t);
  await context.addCookies([{name:"todo_last_space",value:missing,url:home,secure:true,sameSite:"Lax"}]);
  const page = await context.newPage();
  await open(page);
  assert.deepEqual(requests.slice(0,2),[missing,null]);
  assert.equal(await current(page),first);
  assert.equal((await context.cookies(home)).find(c=>c.name==="todo_last_space").value,first);
});

test("an invite handoff wins over the older cookie, then survives closing the tab", async t => {
  const {context} = await fixture(t);
  await context.addCookies([{name:"todo_last_space",value:first,url:home,secure:true,sameSite:"Lax"}]);
  const page = await context.newPage();
  await page.addInitScript(id=>{sessionStorage.setItem("todo-space",id)},second);
  await open(page);
  assert.equal(await current(page),second);
  await page.close();
  const newPage = await context.newPage();
  await open(newPage);
  assert.equal(await current(newPage),second);
});
