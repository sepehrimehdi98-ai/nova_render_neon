/* Opens the real teacher/student portals against an isolated demonstration database. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(path.join(process.env.NOVA_BROWSER_TOOLS||'/tmp/nova-league-browser/node_modules','playwright-core'));
const {openStore}=require('../backend/lib/platform/store'),{start}=require('../backend/product-server'),{startPortal}=require('./portal-server.cjs');
const {sampleCourses}=require('../backend/test/fixtures/course-league-data');
const root=path.resolve(__dirname,'..');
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
  await teacher.page.goto(teacher.url+'/?page=progress');
  const course=teacher.page.getByLabel('دوره پیشرفت',{exact:true});
  await course.locator('option[value="'+f.python+'"]').waitFor({state:'attached'});
  await course.selectOption(f.python);
  const league=teacher.page.getByRole('region',{name:'جدول لیگ همین دوره'});
  await league.getByText('میان‌ترم',{exact:true}).waitFor();await league.getByText('کارنامه ناقص',{exact:true}).waitFor();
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
  await course.selectOption(f.logic);
  await league.getByText('آزمون تعیین‌کنندهٔ منطق',{exact:true}).waitFor();
  assert.equal(await league.getByText('میان‌ترم',{exact:true}).count(),0);
  await teacher.page.setViewportSize({width:390,height:890});
  assert.ok(await teacher.page.evaluate(()=>document.documentElement.scrollWidth)<=391,'teacher overflow on mobile');
  await teacher.page.goto(teacher.url+'/?page=exams&course='+f.python);
  await teacher.page.getByRole('button',{name:'ساخت آزمون',exact:true}).click();
  await teacher.page.getByLabel('عنوان آزمون',{exact:true}).fill('آزمون مهم ساخته‌شده از پنل');
  await teacher.page.getByLabel('آزمون مهم (اثرگذار در لیگ)',{exact:true}).check();
  await teacher.page.getByLabel('وزن آزمون در لیگ',{exact:true}).fill('25');
  await teacher.page.getByLabel('متن سؤال',{exact:true}).fill('مقدار True از چه نوعی است؟');
  for(const [i,option] of ['bool','float','int','str'].entries())await teacher.page.getByLabel('متن گزینه '+(i+1),{exact:true}).fill(option);
  const created=teacher.page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/courses/'+f.python+'/exams'));
  await teacher.page.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}).click();
  const response=await created;assert.equal(response.status(),201,await response.text());const draft=await response.json();
  const exams=await teacher.req('/courses/'+f.python+'/exams');assert.equal(exams.exams.find(e=>e.id===draft.id).leagueWeight,25);
  await student.page.goto(student.url+'/?course='+f.python);
  const dash=student.page.getByRole('region',{name:'تغییر پیشرفت در آزمون‌های مهم'});
  await dash.getByText('افزایش ۱۰ واحد درصد',{exact:true}).waitFor();
  for(const w of [320,390]){await student.page.setViewportSize({width:w,height:900});assert.ok(await dash.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'home progress card does not overflow at '+w)}

  await screenshot(dash,'Nova-Student-Dashboard-Change.png');
  await dash.getByLabel('دورهٔ تغییر پیشرفت').selectOption(f.logic);
  await dash.getByText(/دو نتیجهٔ منتشرشده/).waitFor();
  await student.page.goto(student.url+'/progress?course='+f.python);
  await student.page.locator('.nleague-rank-grid').getByText('۸۶',{exact:true}).waitFor();
  assert.equal(await student.page.getByText('عضو با کارنامه ناقص',{exact:true}).count(),0);
  await student.page.locator('.nleague-chart').waitFor();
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
  await report.waitFor();await report.getByRole('button',{name:'غلط',exact:true}).click();
  assert.equal(await report.locator('details').count(),1);
  await screenshot(student.page.locator('.nexam-outcome'),'Nova-Student-Exam-QA.png');
  await report.getByRole('button',{name:'بی‌پاسخ',exact:true}).click();assert.equal(await report.locator('details').count(),1);
  assert.ok(await student.page.evaluate(()=>document.documentElement.scrollWidth)<=391,'student exam overflow on mobile');
  await student.page.locator('.nexam-actions').getByRole('button',{name:'بازگشت به آزمون‌ها',exact:true}).click();
  const regular=student.page.locator('.nl-exam-card').filter({has:student.page.getByRole('heading',{name:'تمرین کلاسی',exact:true})});
  await regular.getByRole('button',{name:'مشاهده نتیجه',exact:true}).click();
  await student.page.getByRole('region',{name:'کارنامه تفصیلی آزمون',exact:true}).waitFor();
  assert.equal(await student.page.getByRole('region',{name:'مرور پاسخ‌برگ',exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: course switching and isolation, private rank, legacy JSON export, important-exam authoring, closed important answer review ordinary exam analysis and dashboard delta at mobile width.');
 }finally{await browser?.close();await Promise.all(servers.map(server=>new Promise(r=>server.close(r))));await app.close();if(prior===undefined)delete process.env.APP_ORIGINS;else process.env.APP_ORIGINS=prior}
})().catch(err=>{console.error(err);process.exitCode=1});
