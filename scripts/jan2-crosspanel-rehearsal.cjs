/* Actual compiled panels + isolated in-memory backend, synthetic data only. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(path.join(process.env.NOVA_BROWSER_TOOLS,'playwright-core'));
const {openStore}=require('../backend/lib/platform/store'),{start}=require('../backend/product-server'),{startPortal}=require('./portal-server.cjs');
const root=path.resolve(__dirname,'..'),out=path.join(root,'qa-screens','multidisciplinary');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port;
 const servers=[],portals={},errors=[],results=[];let browser;try{
 browser=await chromium.launch({executablePath:process.env.NOVA_CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const role of ['student','teacher','admin']){
  const server=startPortal({role,root:root+'/portals/'+role+'/dist',port:0,upstream:base});servers.push(server);await new Promise(r=>server.once('listening',r));
  const url='http://127.0.0.1:'+server.address().port;process.env.APP_ORIGINS=[process.env.APP_ORIGINS,url].filter(Boolean).join(',');
  const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Tehran'});await context.route('**/*',route=>{const host=new URL(route.request().url()).hostname;return host==='127.0.0.1'||host==='localhost'||!host?route.continue():route.abort()});
  const req=async(p,data,status=200)=>{const r=await context.request.fetch(url+'/api/platform/portal/'+role+p,{method:data===undefined?'GET':'POST',data,headers:{Origin:url}});assert.equal(r.status(),status,role+' '+p+' '+(await r.text()).slice(0,250));return r.json()};
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(role+': '+e.message));
  portals[role]={url,context,page,req};
  if(role==='student'){await page.goto(url+'/login');await page.getByText('هر سؤال، آغاز یک یادگیری تازه است.',{exact:true}).waitFor();assert.equal(await page.getByText('+۲,۵۰۰ دانش‌آموز',{exact:true}).count(),0);await page.screenshot({path:path.join(out,'student-login-desktop.png'),animations:'disabled'});await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'نمایش',exact:true}).click();assert.equal(await page.locator('input[autocomplete=current-password]').getAttribute('type'),'text');await page.screenshot({path:path.join(out,'student-login-mobile.png'),animations:'disabled'});await page.setViewportSize({width:1440,height:1000})}
  await req('/login',{demoRole:role});
 }
 const {student:s,teacher:t,admin:a}=portals;const users=(await a.req('/users')).users,tid=users.find(u=>u.role==='teacher').id,sid=users.find(u=>u.role==='student').id;
 async function course(title,lesson,paragraph,question,options,exercise={prompt:'یک مثال مرتبط بنویسید.'}){
  const c=(await a.req('/courses',{title},201)).id;
  for(const userId of [tid,sid])await a.req('/courses/'+c+'/members',{userId,active:true});
  const lid=(await t.req('/courses/'+c+'/lessons',{title:lesson,completion:{video:false,practice:false,quiz:false},blocks:[{id:'sample',kind:'text',title:'درس‌نامه',body:paragraph},{id:'note',kind:'note',title:'نکته',body:'ابتدا مفهوم را با یک مثال واقعی بررسی کنید.'}],exercise,quiz:[{prompt:question,options,correct:0}]},201)).id;
  await t.req('/lessons/'+lid+'/publish',{draftRev:1});await a.req('/courses/'+c+'/status',{status:'published'});return {c,lid};
 }
 const bio=await course('زیست‌شناسی — دستگاه عصبی','ارتباط سلول‌های عصبی','نورون‌ها پیام‌های عصبی را منتقل می‌کنند. در محل ارتباط دو سلول عصبی، انتقال پیام می‌تواند به کمک پیام‌رسان شیمیایی انجام شود.','نورون چه کاری انجام می‌دهد؟',['انتقال پیام عصبی','ساخت استخوان']);
 const phy=await course('فیزیک — حرکت','سرعت و شتاب','سرعت تغییر مکان در واحد زمان است. شتاب تغییر سرعت در واحد زمان را بیان می‌کند.','واحد شتاب چیست؟',['متر بر مجذور ثانیه','نیوتن']);
 const py=await course('برنامه‌نویسی پایتون','نمونه چاپ','دستور چاپ متن','نتیجه چیست؟',['۴۲','۰'],{prompt:'عدد ۴۲ را چاپ کن.',starter:'print(42)'});
 // Verify the actual rendered legacy exercise types and practice API in the isolated browser.
 await s.page.goto(s.url+'/lessons/view?id='+bio.lid+'&course='+bio.c);
 const answer=s.page.getByRole('textbox',{name:'پاسخ تمرین',exact:true});await answer.waitFor();
 assert.equal(await s.page.locator('.le-exercise .lesson-code-box').count(),0);
 await s.page.locator('.le-exercise').scrollIntoViewIfNeeded();
 await s.page.locator('.le-exercise').screenshot({path:path.join(out,'student-legacy-biology-exercise-desktop.png'),animations:'disabled'});
 await s.page.setViewportSize({width:390,height:844});await s.page.locator('.le-exercise').screenshot({path:path.join(out,'student-legacy-biology-exercise-mobile.png'),animations:'disabled'});
 await answer.fill('نورون حسی پیام را از پوست به نخاع منتقل می‌کند.');
 const practice=s.page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/practice'));
 await s.page.locator('.le-exercise').getByRole('button',{name:'ثبت تمرین و دریافت بازخورد'}).click();assert.ok((await practice).ok());
 await s.page.locator('.le-feedback').getByText('تمرین برای مدرس ثبت شد.',{exact:true}).waitFor();
 await s.page.setViewportSize({width:1440,height:1000});
 await s.page.goto(s.url+'/lessons/view?id='+py.lid+'&course='+py.c);
 const codeEditor=s.page.locator('.le-exercise .lesson-code-box');await codeEditor.waitFor();
 assert.equal(await s.page.getByRole('textbox',{name:'پاسخ تمرین',exact:true}).count(),0);
 await s.page.locator('.le-exercise').screenshot({path:path.join(out,'student-legacy-python-exercise.png'),animations:'disabled'});
 console.log('legacy exercise: biology text accepted; Python editor preserved');
 const eid=(await t.req('/courses/'+bio.c+'/exams',{title:'آزمون دستگاه عصبی',questions:[{prompt:'نورون چه کاری انجام می‌دهد؟',options:['انتقال پیام عصبی','ساخت استخوان'],correct:0,points:20,explanation:'نورون پیام عصبی را منتقل می‌کند.'}],opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:30,passScore:70,showResults:true,status:'published'},201)).id;
 await s.req('/exams/'+eid+'/start',{});await s.req('/exams/'+eid+'/submit',{answers:[0],revision:0});
 // Direct lesson link with an intentionally mismatched course query must retain actual lesson context.
 const wrong=s.url+'/lessons/view?id='+bio.lid+'&course='+phy.c;
 await s.page.goto(wrong);await s.page.getByText('ارتباط سلول‌های عصبی',{exact:true}).first().waitFor();
 assert.equal(await s.page.getByLabel('انتخاب دوره',{exact:true}).count(),0);
 // Once content loads the duplicate back button is intentionally hidden by lesson-experience.css; click the visible breadcrumb.
 await s.page.locator('.lesson-breadcrumb a[href*="'+bio.c+'"]').waitFor();await s.page.locator('.lesson-breadcrumb a').last().click();await s.page.waitForURL(u=>u.pathname==='/lessons'&&u.searchParams.get('course')===bio.c);
 // Three private test tasks, one hidden by search; reorder via actual menu.
 const ids=[];for(const [i,title] of ['مرور زیست الف','تمرین پنهان','مرور زیست ج'].entries()){const now=Date.now()+i*60000;ids.push((await s.req('/planner',{title,kind:'study',priority:'normal',startsAt:new Date(now).toISOString(),endsAt:new Date(now+3600000).toISOString()},201)).id)}
 await s.req('/planner',{action:'reorder',ids});await s.page.goto(s.url+'/planner');await s.page.getByLabel('جست‌وجوی کارها').fill('مرور زیست');await s.page.getByLabel('مرتب‌سازی کارها').selectOption('custom');await s.page.getByLabel('گزینه‌های مرور زیست ج').click();
 console.log('lesson context confirmed; testing filtered planner');const reordered=s.page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/planner'));await s.page.locator('.plan-row').filter({hasText:'مرور زیست ج'}).getByRole('button',{name:'بالاتر',exact:true}).click();assert.ok((await reordered).ok());const actual=(await s.req('/planner?all=1')).items.filter(p=>ids.includes(p.id)).sort((x,y)=>x.position-y.position);assert.deepEqual(actual.map(p=>p.id),[ids[2],ids[1],ids[0]]);
 const checks=[
 [s,'student-home','/?course='+bio.c,'.student-coding-hero'],
 [s,'student-lesson','/lessons/view?id='+bio.lid+'&course='+bio.c,'.lesson-reading'],
 [s,'student-exams','/exams?course='+bio.c,'.student-exam-card'],
 [s,'student-assistant','/assistant','.student-conversation-layout'],
 [s,'student-planner','/planner','.planner-page'],
 [t,'teacher-home','/?course='+bio.c,'.app-shell'],
 [t,'teacher-builder','/?page=lessons&course='+bio.c+'&newLesson=1','.lesson-studio'],
 [t,'teacher-exams','/?page=exams&course='+bio.c,'.nova-exam-list'],
 [t,'teacher-assistant','/?page=assistant&course='+bio.c,'.teacher-assistant-full'],
 [a,'admin-home','/?course='+bio.c,'.admin-live-main'],
 [a,'admin-course','/?page=courses&course='+bio.c,'.admin-course-summary'],
 [a,'admin-events','/?page=events&course='+bio.c,'.admin-live-main'],
 [a,'admin-health','/?page=health&course='+bio.c,'.operations-page'],
 [a,'admin-create-course','/?page=create-course','.cc-form']
 ];
 for(const [p,label,route,selector] of checks){console.log('Capturing '+label);await p.page.goto(p.url+route);await p.page.locator(selector).first().waitFor();await p.page.evaluate(()=>document.fonts.ready);for(const [name,width,height] of [['desktop',1440,1000],['mobile',390,844]]){await p.page.setViewportSize({width,height});await p.page.evaluate(()=>window.scrollTo(0,0));await p.page.waitForTimeout(180);const overflow=await p.page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);results.push({label,name,overflow});await p.page.screenshot({path:path.join(out,label+'-'+name+'.png'),animations:'disabled'});}}
 console.log(JSON.stringify({fixture:'synthetic',lessonContext:true,plannerFilteredOrder:true,panelScreens:results,realProviderCalls:0,errors}));assert.deepEqual(errors,[]);assert.ok(results.every(x=>x.overflow<=2),'horizontal overflow: '+JSON.stringify(results.filter(x=>x.overflow>2)));
 }finally{await browser?.close();for(const p of servers)await new Promise(r=>p.close(r));await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
