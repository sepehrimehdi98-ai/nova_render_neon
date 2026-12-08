/* Student planner through the actual portal, with an isolated in-memory database. */
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(path.join(process.env.NOVA_BROWSER_TOOLS||'/tmp/nova-league-browser/node_modules','playwright-core'));
const {openStore}=require('../backend/lib/platform/store');
const {start}=require('../backend/product-server');
const {startPortal}=require('./portal-server.cjs');

(async()=>{
 const store=await openStore({filename:':memory:',url:''});
 const app=await start({port:0,demo:true,store});
 const portal=startPortal({role:'student',root:path.resolve(__dirname,'../portals/student/dist'),port:0,upstream:'http://127.0.0.1:'+app.server.address().port});
 let browser;
 try {
  await new Promise(resolve=>portal.once('listening',resolve));
  const url='http://127.0.0.1:'+portal.address().port;
  process.env.APP_ORIGINS=[process.env.APP_ORIGINS,url].filter(Boolean).join(',');
  browser=await chromium.launch({executablePath:process.env.NOVA_CHROMIUM_PATH||'/tmp/nova-league-chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:1440,height:940},timezoneId:'Asia/Tehran'});
  const api=async(method,route,data,status=200)=>{
   const response=await context.request.fetch(url+'/api/platform/portal/student'+route,{method,data,headers:{Origin:url}});
   const body=await response.json();
   assert.equal(response.status(),status,JSON.stringify(body));
   return body;
  };
  await api('POST','/login',{demoRole:'student'});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(12000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(url+'/planner');
  const planner=page.locator('.planner-page');
  const form=planner.locator('form.planner-form');
  const titleField=form.getByLabel('عنوان کار',{exact:true});
  await titleField.waitFor();
  assert.equal(await form.getByLabel('کلاس دوره؛ قابل مشاهده برای دانش‌آموزان').count(),0);
  const title='مرور درس — بررسی برنامه‌ریز';
  await titleField.fill(title);
  await form.getByLabel('توضیحات',{exact:true}).fill('حل تمرین‌های یادگیری');
  await form.getByLabel('دسته‌بندی کار',{exact:true}).selectOption('practice');
  await form.getByRole('button',{name:'زیاد',exact:true}).click();
  await form.getByRole('button',{name:'رنگ #9a71dd',exact:true}).click();
  await form.getByRole('button',{name:'ذخیره کار',exact:true}).click();
  const findRow=name=>planner.locator('article.plan-row').filter({has:page.getByRole('heading',{name,exact:true})});
  const created=findRow(title);
  await created.waitFor();
  const createdRecord=(await api('GET','/planner?all=1')).items.find(p=>p.title===title);
  assert.ok(createdRecord);
  assert.deepEqual([createdRecord.source,createdRecord.kind,createdRecord.priority,createdRecord.color,createdRecord.status],['personal','practice','high','#9a71dd','pending']);
  assert.ok(Date.parse(createdRecord.ends_at)>Date.parse(createdRecord.starts_at));
  await page.reload();
  await created.getByRole('button',{name:'ویرایش '+title,exact:true}).click();
  assert.equal(await titleField.inputValue(),title);
  const edited=title+' (ویرایش)';
  await titleField.fill(edited);
  await form.getByRole('button',{name:'ذخیره تغییرات',exact:true}).click();
  const record=findRow(edited);
  const checkbox=record.getByRole('checkbox',{name:'تکمیل '+edited,exact:true});
  await checkbox.click();
  await planner.locator('article.plan-row.is-done').filter({has:page.getByRole('heading',{name:edited,exact:true})}).waitFor();
  const saved=(await api('GET','/planner?all=1')).items.find(p=>p.id===createdRecord.id);
  assert.equal(saved.title,edited);
  assert.equal(saved.status,'done');
  assert.equal(saved.color,createdRecord.color);
  assert.equal(saved.revision,createdRecord.revision+2);
  await page.reload();
  await checkbox.waitFor();
  assert.equal(await checkbox.isChecked(),true);
  await checkbox.click();
  await page.waitForFunction(title=>[...document.querySelectorAll('article.plan-row')].some(row=>row.querySelector('h3')?.textContent===title&&!row.classList.contains('is-done')),edited);
  assert.equal((await api('GET','/planner?all=1')).items.find(p=>p.id===createdRecord.id).status,'pending');
  for(const [width,height] of [[320,720],[390,844],[1280,800],[1440,940],[1920,1080]]){
   await page.setViewportSize({width,height});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'planner overflow at '+width);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: personal planner create, edit, complete, reopen, reload, role-specific form, and five viewport widths');
 } finally {
  await browser?.close();
  await new Promise(resolve=>portal.close(resolve));
  await app.close();
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
