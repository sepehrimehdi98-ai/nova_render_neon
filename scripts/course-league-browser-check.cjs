/* Opens the real teacher/student portals against an isolated demonstration database. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(path.join(process.env.NOVA_BROWSER_TOOLS||'/tmp/nova-league-browser/node_modules','playwright-core'));
const {openStore}=require('../backend/lib/platform/store'),{start}=require('../backend/product-server'),{startPortal}=require('./portal-server.cjs');
const {sampleCourses,payload}=require('../backend/test/fixtures/course-league-data');
const root=path.resolve(__dirname,'..');
const configs=[['گوشی کوچک',320,700],['گوشی',390,844],['گوشی بزرگ',430,932],['گوشی افقی',844,390],['تبلت عمودی',768,1024],['تبلت افقی',1024,768],['دسکتاپ',1440,900]];
const findings=[];
async function sweep(page,screen,selector){
 await page.locator(selector).waitFor();
 for(const [device,w,h] of configs){
  await page.setViewportSize({width:w,height:h});
  const m=await page.evaluate(({selector})=>{
   const d=document.documentElement,zone=document.querySelector(selector);
   const actions=[...zone.querySelectorAll('button,input,textarea,select')].filter(e=>e.getClientRects().length&&e.type!=='radio'&&e.type!=='checkbox'&&!e.closest('.nleague-scroll,.teacher-table-scroll,.nexam-scroll'));
   const boxes=actions.map(e=>({label:(e.getAttribute('aria-label')||e.innerText||e.name||e.tagName).trim().slice(0,40),box:e.getBoundingClientRect()}));
   const outside=boxes.filter(({box})=>box.width>0&&(box.right>innerWidth+2||box.left< -2)).slice(0,8).map(x=>x.label);
   const collisions=[...zone.querySelectorAll('svg.nleague-chart')].flatMap(svg=>{const labels=[...svg.querySelectorAll('text')].map(e=>({text:e.textContent,b:e.getBoundingClientRect()}));return labels.flatMap((a,i)=>labels.slice(i+1).filter(({b})=>Math.min(a.b.right,b.right)-Math.max(a.b.left,b.left)>1&&Math.min(a.b.bottom,b.bottom)-Math.max(a.b.top,b.top)>1).map(q=>[a.text,q.text]));});
   return {page:d.scrollWidth-innerWidth,zone:zone.scrollWidth-zone.clientWidth,outside,collisions};
  },{selector});
  findings.push({screen,device,w,h,...m});
 }
}

const screenshot=async(loc,name)=>{if(process.env.NOVA_LEAGUE_QA_SCREENSHOTS)await loc.screenshot({path:path.join(process.env.NOVA_LEAGUE_QA_SCREENSHOTS,name),style:'.topbar{position:relative!important;top:auto!important}'})};
(async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port;
 const servers=[],errors=[];let browser;const prior=process.env.APP_ORIGINS;
 try{
  browser=await chromium.launch({executablePath:process.env.NOVA_CHROMIUM_PATH||'/tmp/nova-league-chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const portals={};
  for(const role of ['admin','teacher','student']){
   const server=startPortal({role,root:root+'/portals/'+role+'/dist',port:0,upstream:base});servers.push(server);await new Promise(r=>server.once('listening',r));
   const url='http://127.0.0.1:'+server.address().port;process.env.APP_ORIGINS=[process.env.APP_ORIGINS,url].filter(Boolean).join(',');
   const context=await browser.newContext({viewport:{width:role==='teacher'?1280:390,height:900},acceptDownloads:true});
   const req=async(route,data,status=200)=>{const r=await context.request.fetch(url+'/api/platform/portal/'+role+route,{method:data===undefined?'GET':'POST',data,headers:{Origin:url}});assert.equal(r.status(),status,role+' '+route+' '+(await r.text()).slice(0,350));return r.json()};
   await req('/login',{demoRole:role});const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(role+': '+e.message));portals[role]={url,context,page,req};
  }
  const f=await sampleCourses((role,...args)=>portals[role].req(...args),store);
  const {teacher,student}=portals;
  await teacher.page.goto(teacher.url+'/');
  await sweep(teacher.page,'teacher-dashboard-progress-entry','[aria-label="پیشرفت و لیگ دوره‌ها"]');
  await teacher.page.getByRole('button',{name:'مشاهدهٔ پیشرفت',exact:true}).click();
  const course=teacher.page.getByLabel('دوره پیشرفت',{exact:true});
  await course.locator('option[value="'+f.python+'"]').waitFor({state:'attached'});
  await course.selectOption(f.python);
  await course.focus();assert.equal(await course.evaluate(e=>getComputedStyle(e).outlineStyle),'none','no blue inner outline on the teacher course selector');
  assert.notEqual(await course.evaluate(e=>getComputedStyle(e.closest('label')).boxShadow),'none','keyboard focus stays visible on its wrapper');
  const league=teacher.page.getByRole('region',{name:'جدول لیگ همین دوره'});
  await league.getByText('میان‌ترم',{exact:true}).waitFor();await league.getByText('کارنامه ناقص',{exact:true}).waitFor();
  const classAnalysis=teacher.page.getByRole('region',{name:'تحلیل آزمون‌های مهم',exact:true});
  await classAnalysis.getByRole('region',{name:'نتایج اعضا در آزمون مهم'}).waitFor();
  assert.equal(await classAnalysis.getByRole('option',{name:'تمرین کلاسی',exact:true}).count(),0);
  await classAnalysis.getByLabel('آزمون مهم برای مشاهدهٔ تحلیل').selectOption(f.mid.eid);
  await classAnalysis.getByRole('cell',{name:'۸۰',exact:true}).waitFor();

  assert.equal(await teacher.page.locator('.nleague-trend').getByText('تمرین کلاسی',{exact:true}).count(),0);
  await teacher.page.getByRole('button',{name:'JSON داده‌های خام کلاس'}).waitFor();
  await teacher.page.evaluate(()=>{
   const blobs=new Map(),create=URL.createObjectURL;
   URL.createObjectURL=function(b){const u=create.call(URL,b);blobs.set(u,b);return u};
   const click=HTMLAnchorElement.prototype.click;
   HTMLAnchorElement.prototype.click=function(){if(this.download==='nova-class-progress.json'){window.__leagueReport=blobs.get(this.href).text();return}click.call(this)};
  });
  await teacher.page.getByRole('button',{name:'JSON داده‌های خام کلاس'}).click();
  await teacher.page.waitForFunction(()=>Boolean(window.__leagueReport));
  const exported=await teacher.page.evaluate(async()=>JSON.parse(await window.__leagueReport));
  assert.equal(exported.courseId,f.python);assert.equal(exported.schema,'nova-class-progress-v1');assert.equal(exported.exams.length,3);
  await screenshot(teacher.page.locator('.teacher-progress'),'Nova-Teacher-League-QA.png');
  await sweep(teacher.page,'teacher-progress','.teacher-progress');
  const picker=teacher.page.getByRole('combobox',{name:'انتخاب دانش‌آموز دوره'});
  await picker.locator('option[value="'+f.student.id+'"]').waitFor({state:'attached'});
  await picker.selectOption(f.student.id);
  const person=teacher.page.getByRole('region',{name:'تحلیل فردی دانش‌آموز انتخاب‌شده'});
  await person.getByRole('heading',{name:'نتایج ثبت‌شده',exact:true}).waitFor();
  await person.getByRole('cell',{name:'۱۶ از ۲۰',exact:true}).waitFor();
  await sweep(teacher.page,'teacher-individual','.teacher-individual-section');
  await teacher.page.getByRole('region',{name:'آمار و لیگ کل کلاس'}).getByRole('heading',{name:'لیگ همین دوره',exact:true}).waitFor();
  await picker.selectOption(f.second);
  await person.getByRole('heading',{name:'عضو با کارنامه ناقص',exact:true}).waitFor();
  await person.getByRole('cell',{name:'ثبت نشده',exact:true}).first().waitFor();

  await course.selectOption(f.logic);
  await picker.locator('option[value="'+f.student.id+'"]').waitFor({state:'attached'});
  assert.equal(await picker.evaluate(e=>e.value),'','changing course resets the individual selector');
  assert.equal(await person.count(),0);

  await league.getByText('آزمون تعیین‌کنندهٔ منطق',{exact:true}).waitFor();
  assert.equal(await league.getByText('میان‌ترم',{exact:true}).count(),0);
  await teacher.page.setViewportSize({width:390,height:890});
  assert.ok(await teacher.page.evaluate(()=>document.documentElement.scrollWidth)<=391,'teacher overflow on mobile');
  await teacher.page.goto(teacher.url+'/?page=exams&course='+f.python);
  await teacher.page.getByRole('button',{name:'ساخت آزمون',exact:true}).click();
  await teacher.page.getByLabel('عنوان آزمون',{exact:true}).fill('آزمون مهم ساخته‌شده از پنل');
  await teacher.page.getByLabel('آزمون مهم (اثرگذار در لیگ)',{exact:true}).check();
  assert.equal(await teacher.page.getByLabel('وزن آزمون در لیگ',{exact:true}).count(),0,'exam builder only adds the marked option');
  await sweep(teacher.page,'exam-builder','.nova-exam-builder');
  await teacher.page.setViewportSize({width:320,height:700});
  await screenshot(teacher.page.locator('.nova-exam-builder>.nl-full-header'),'Nova-Mobile-Exam-Toolbar.png');
  await teacher.page.getByRole('button',{name:'پیش‌نمایش',exact:true}).click();
  await teacher.page.getByText('پیش‌نمایش دبیر — بدون ثبت نتیجه',{exact:true}).waitFor();
  await teacher.page.getByRole('button',{name:'بازگشت به آزمون‌ها',exact:true}).click();

  await teacher.page.getByLabel('متن سؤال',{exact:true}).fill('مقدار True از چه نوعی است؟');
  for(const [i,option] of ['bool','float','int','str'].entries())await teacher.page.getByLabel('متن گزینه '+(i+1),{exact:true}).fill(option);
  const created=teacher.page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/courses/'+f.python+'/exams'));
  await teacher.page.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}).click();
  const response=await created;assert.equal(response.status(),201,await response.text());const draft=await response.json();
  const exams=await teacher.req('/courses/'+f.python+'/exams');assert.equal(exams.exams.find(e=>e.id===draft.id).leagueWeight,1);
  await student.page.goto(student.url+'/?course='+f.python);
  const dash=student.page.getByRole('region',{name:'تغییر پیشرفت در آزمون‌های مهم'});
  await dash.getByText('افزایش ۱۰ واحد درصد',{exact:true}).waitFor();
  await sweep(student.page,'student-dashboard-change','.nleague-dashboard');
  for(const w of [320,390]){await student.page.setViewportSize({width:w,height:900});assert.ok(await dash.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'home progress card does not overflow at '+w)}

  await screenshot(dash,'Nova-Student-Dashboard-Change.png');
  await dash.getByLabel('دورهٔ تغییر پیشرفت').selectOption(f.logic);
  await dash.getByText(/دو نتیجهٔ منتشرشده/).waitFor();
  await student.page.goto(student.url+'/progress?course='+f.python);
  await student.page.locator('.nleague-rank-grid').getByText('۸۶',{exact:true}).waitFor();
  assert.equal(await student.page.getByText('عضو با کارنامه ناقص',{exact:true}).count(),0);
  await student.page.locator('.nleague-chart').waitFor();
  const personalAnalysis=student.page.getByRole('region',{name:'تحلیل آزمون‌های مهم',exact:true});
  await personalAnalysis.getByRole('region',{name:'مرور پاسخ‌برگ',exact:true}).waitFor();
  assert.equal(await personalAnalysis.getByRole('option',{name:'تمرین کلاسی',exact:true}).count(),0);
  await personalAnalysis.getByLabel('آزمون مهم برای مشاهدهٔ تحلیل').selectOption(f.mid.eid);
  await personalAnalysis.getByRole('region',{name:'خلاصه نتیجه آزمون',exact:true}).getByText('۸۰',{exact:false}).first().waitFor();

  await sweep(student.page,'student-progress','.student-personal-performance');
  await student.page.setViewportSize({width:430,height:932});
  await screenshot(student.page.locator('.nleague-trend'),'Nova-Mobile-Important-Exam-Chart.png');

  for(const w of [320,390]){
   await student.page.setViewportSize({width:w,height:900});
   assert.ok(await student.page.locator('.student-personal-performance').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'progress does not overflow at '+w);
   const collisions=await student.page.locator('.nleague-chart').evaluate(el=>{const labels=[...el.querySelectorAll('text')].map(e=>e.getBoundingClientRect());return labels.some((a,i)=>labels.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));});
   assert.equal(collisions,false,'chart labels do not collide at '+w);
  }
  await screenshot(student.page.locator('.student-personal-performance'),'Nova-Student-Progress-QA.png');
  const personalCourse=student.page.getByLabel('دوره عملکرد شخصی',{exact:true});
  await personalCourse.selectOption(f.logic);
  await student.page.locator('.nleague-rank-grid').getByText('۶۰',{exact:true}).waitFor();
  await personalCourse.selectOption(f.python);
  await student.page.locator('.nleague-rank-grid').getByText('۸۶',{exact:true}).waitFor();
  await student.page.getByRole('link',{name:'مشاهدهٔ آزمون‌های این دوره'}).click();
  const mid=student.page.locator('.nl-exam-card').filter({has:student.page.getByRole('heading',{name:'میان‌ترم',exact:true})});
  await mid.getByRole('button',{name:'مشاهده نتیجه',exact:true}).click();
  const report=student.page.getByRole('region',{name:'مرور پاسخ‌برگ',exact:true});
  await report.waitFor();await sweep(student.page,'important-exam-result','.nexam-outcome');await student.page.setViewportSize({width:390,height:900});await report.getByRole('button',{name:'غلط',exact:true}).click();
  assert.equal(await report.locator('details').count(),1);
  await screenshot(student.page.locator('.nexam-outcome'),'Nova-Student-Exam-QA.png');
  await report.getByRole('button',{name:'بی‌پاسخ',exact:true}).click();assert.equal(await report.locator('details').count(),1);
  assert.ok(await student.page.evaluate(()=>document.documentElement.scrollWidth)<=391,'student exam overflow on mobile');
  await student.page.locator('.nexam-actions').getByRole('button',{name:'بازگشت به آزمون‌ها',exact:true}).click();
  const waiting=(await teacher.req('/courses/'+f.python+'/exams',payload('آزمون مبحث فهرست‌ها',null),201)).id;
  const ongoing=(await teacher.req('/courses/'+f.python+'/exams',payload('آزمون مبحث رشته‌ها',null),201)).id;
  const future={...payload('آزمون تابع‌ها',null),opensAt:new Date(Date.now()+3600000).toISOString(),closesAt:new Date(Date.now()+7200000).toISOString()};
  await teacher.req('/courses/'+f.python+'/exams',future,201);
  await student.req('/exams/'+ongoing+'/start',{});
  await student.page.reload();
  const filterBar=student.page.getByRole('group',{name:'دسته‌بندی آزمون‌های من'});
  const cards=student.page.locator('.nl-exam-card');
  const waitingCard=cards.filter({has:student.page.getByRole('heading',{name:'آزمون مبحث فهرست‌ها',exact:true})});
  const ongoingCard=cards.filter({has:student.page.getByRole('heading',{name:'آزمون مبحث رشته‌ها',exact:true})});
  await waitingCard.getByRole('button',{name:'مشاهده و شروع',exact:true}).waitFor();
  assert.equal(await cards.count(),6);
  await filterBar.getByRole('button',{name:'شرکت نکرده‌ام',exact:true}).click();
  assert.equal(await cards.count(),1);
  assert.equal(await waitingCard.getByRole('button',{name:'مشاهده و شروع',exact:true}).isVisible(),true);
  await filterBar.getByRole('button',{name:'پیش‌رو',exact:true}).click();
  assert.equal(await cards.count(),1);
  const upcomingCard=cards.filter({has:student.page.getByRole('heading',{name:'آزمون تابع‌ها',exact:true})});
  await upcomingCard.getByRole('button',{name:'مشاهده جزئیات',exact:true}).click();
  const upcomingDialog=student.page.getByRole('dialog',{name:'مشخصات آزمون پیش از شروع'});
  assert.equal(await upcomingDialog.getByRole('button',{name:'تأیید و شروع آزمون',exact:true}).isEnabled(),false);
  await upcomingDialog.getByRole('button',{name:/بستن/}).click();
  await sweep(student.page,'student-upcoming-exams','.nova-exam-list');
  await filterBar.getByRole('button',{name:'شرکت کرده‌ام',exact:true}).click();
  await ongoingCard.getByRole('button',{name:'ادامه آزمون',exact:true}).waitFor();
  assert.equal(await waitingCard.count(),0);
  assert.equal(await cards.count(),4);
  await sweep(student.page,'student-exam-list','.nova-exam-list');
  const regular=student.page.locator('.nl-exam-card').filter({has:student.page.getByRole('heading',{name:'تمرین کلاسی',exact:true})});
  await regular.getByRole('button',{name:'مشاهده نتیجه',exact:true}).click();
  await student.page.getByRole('region',{name:'کارنامه تفصیلی آزمون',exact:true}).waitFor();
  assert.equal(await student.page.getByRole('region',{name:'مرور پاسخ‌برگ',exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('VIEWPORT_MATRIX='+JSON.stringify(findings));
  assert.deepEqual(findings.filter(x=>x.page>1||x.zone>1||x.outside.length||x.collisions.length),[],'no unintended overflow, out-of-bounds inputs or overlapping chart labels');
  console.log('PASS: course switching and isolation, private rank, teacher class and individual selection, legacy JSON export, important flag only, marked analysis in Progress and Exams ordinary exam analysis and dashboard delta at mobile width.');
 }finally{await browser?.close();await Promise.all(servers.map(server=>new Promise(r=>server.close(r))));await app.close();if(prior===undefined)delete process.env.APP_ORIGINS;else process.env.APP_ORIGINS=prior}
})().catch(err=>{console.error(err);process.exitCode=1});
