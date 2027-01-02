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
  await store.tx(async q=>{
   const l=await q.one("SELECT id,published_version FROM nova_lessons WHERE course_id=? AND status='published' LIMIT 1",[f.python]);
   await q.run('INSERT INTO nova_activity_events VALUES(?,?,?,?,?,?)',[crypto.randomUUID(),f.student.id,l.id,l.published_version,47,new Date(Date.now()-120*86400000).toISOString()]);
  });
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
  assert.equal(await teacher.page.getByRole('heading',{name:'نمای کلی کلاس',exact:true}).count(),0);
  assert.equal(await teacher.page.getByText('تکمیل درس‌ها',{exact:true}).isVisible(),true);
  if(process.env.NOVA_LEAGUE_QA_SCREENSHOTS){
   for(const [w,h,label] of [[390,844,'Mobile'],[1440,1000,'Desktop']]){
    await teacher.page.setViewportSize({width:w,height:h});
    await teacher.page.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready});
    await teacher.page.screenshot({path:path.join(process.env.NOVA_LEAGUE_QA_SCREENSHOTS,'Nova-Teacher-New-Class-'+label+'.png'),animations:'disabled'});
   }
  }
  assert.equal(await teacher.page.getByRole('region',{name:'پروندهٔ دانش‌آموزان',exact:true}).count(),0);
  const rankings=teacher.page.getByRole('region',{name:'رده‌بندی و پرونده‌های دوره'});
  const member=rankings.getByRole('link',{name:'پروندهٔ '+f.student.name,exact:true});
  await rankings.getByRole('searchbox',{name:'جست‌وجوی دانش‌آموز در لیگ'}).fill('عضو با کارنامه');
  assert.equal(await member.count(),0);
  await rankings.getByRole('searchbox',{name:'جست‌وجوی دانش‌آموز در لیگ'}).fill('');
  await teacher.page.getByRole('button',{name:'لیگ دوره',exact:true}).click();
  await member.waitFor();
  await sweep(teacher.page,'teacher-rankings-inline','.nleague-roster-inline');
  await teacher.page.setViewportSize({width:320,height:700});
  const compactRow=teacher.page.locator('.nleague-mobile-member').filter({has:teacher.page.getByRole('link',{name:'پروندهٔ '+f.student.name,exact:true})});
  await compactRow.getByText('نمره‌های آزمون‌های مهم',{exact:true}).click();
  await compactRow.getByText('میان‌ترم',{exact:true}).waitFor();
  await compactRow.getByText('نمره‌های آزمون‌های مهم',{exact:true}).click();
  if(process.env.NOVA_LEAGUE_QA_SCREENSHOTS){
   for(const [w,h,label] of [[1440,1000,'Desktop'],[390,844,'Mobile']]){
    await teacher.page.setViewportSize({width:w,height:h});
    await rankings.evaluate(el=>{el.scrollIntoView({block:'center',behavior:'instant'});return document.fonts.ready});
    await teacher.page.screenshot({path:path.join(process.env.NOVA_LEAGUE_QA_SCREENSHOTS,'Nova-Teacher-Rank-Profile-'+label+'.png'),animations:'disabled'});
   }
  }
  await member.click();
  const person=teacher.page.getByRole('region',{name:'صفحهٔ پروندهٔ دانش‌آموز'});
  await person.getByRole('heading',{name:'کارنامهٔ همهٔ آزمون‌ها',exact:true}).waitFor();
  await person.getByRole('cell',{name:'۱۶ از ۲۰',exact:true}).waitFor();
  await person.getByRole('cell',{name:'تمرین کلاسی',exact:true}).waitFor();
  await person.getByRole('button',{name:'CSV نتایج آزمون‌ها',exact:true}).waitFor();
  const reportDownload=teacher.page.waitForEvent('download');
  await person.getByRole('button',{name:'JSON داده‌های خام',exact:true}).click();
  assert.equal((await reportDownload).suggestedFilename(),'nova-progress.json');
  assert.equal(await league.count(),0,'individual is a separate page');
  const examTable=person.getByRole('table',{name:'کارنامهٔ همهٔ آزمون‌ها',exact:true});
  const longExam='ارزیابی روند پیشرفت درس برنامه‌نویسی پایتون — هفتهٔ چهارم و مرور مباحث نیم‌سال';
  const comparedAttempt=crypto.randomUUID();
  await store.tx(async q=>{
   await q.run('UPDATE nova_exams SET title=? WHERE id=?',[longExam,f.practice.eid]);
   const now=new Date().toISOString();
   await q.run('INSERT INTO nova_exam_attempts VALUES(?,?,?,?,?,?,?,?)',[comparedAttempt,f.practice.eid,f.second,now,now,'[]',0,now]);
  });
  await teacher.page.reload();
  const examRow=examTable.getByRole('row').filter({hasText:longExam});
  await examRow.waitFor();
  const examData=await examRow.getByRole('cell').allTextContents();
  assert.ok(await examRow.locator('time').getAttribute('datetime'),'the supplied result keeps its submission date');
  assert.match(examData[2],/۷ از ۲۰/,'real zero attempt is included in class average');
  await examRow.getByText('۷ نمره بالاتر از کلاس',{exact:true}).waitFor();
  assert.equal(await person.getByText('نمایش داده‌های نمودار',{exact:true}).count(),0);
  assert.ok(await examTable.getByText('برابر با کلاس',{exact:true}).count()>0);
  for(const [w,h] of [[320,700],[390,844],[430,932],[720,900],[1440,900]]){
   await teacher.page.setViewportSize({width:w,height:h});
   await teacher.page.evaluate(()=>document.fonts.ready);
   const layout=await examRow.evaluate(row=>{
    const region=row.closest('.progress-results').getBoundingClientRect();
    const [title,score,average,date]=[...row.cells].map(cell=>cell.getBoundingClientRect());
    return {display:getComputedStyle(row).display,inside:[title,score,average,date].every(x=>x.left>=region.left&&x.right<=region.right),wrapped:row.cells[0].querySelector('span').getBoundingClientRect().height>25,under:score.top>=title.bottom&&average.top>=title.bottom&&date.top>=Math.max(score.bottom,average.bottom)};
   });
   assert.equal(layout.display,w<=720?'grid':'table-row');
   assert.ok(layout.inside,'all exam fields stay within the card at '+w);
   if(w<=720)assert.ok(layout.under,'score and date are both below the title');
   if(w<=430)assert.ok(layout.wrapped,'the long exam title wraps at '+w);
   assert.deepEqual(await examRow.getByRole('cell').allTextContents(),examData);
  }
  await teacher.page.setViewportSize({width:390,height:844});
  await screenshot(person.locator('.progress-results'),'Nova-Exam-Report-Mobile.png');
  await store.tx(async q=>{
   await q.run('UPDATE nova_exams SET title=? WHERE id=?',['تمرین کلاسی',f.practice.eid]);
   await q.run('DELETE FROM nova_exam_attempts WHERE id=?',[comparedAttempt]);
  });
  await sweep(teacher.page,'teacher-individual','.teacher-student-page');
  if(process.env.NOVA_LEAGUE_QA_SCREENSHOTS){
   await teacher.page.setViewportSize({width:390,height:844});
   await teacher.page.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready});
   await teacher.page.screenshot({path:path.join(process.env.NOVA_LEAGUE_QA_SCREENSHOTS,'Nova-Teacher-Linked-Report-Mobile.png'),animations:'disabled'});
  }
  await person.getByRole('link',{name:'بازگشت به نمای کلاس',exact:true}).click();
  await rankings.waitFor();
  assert.equal(await teacher.page.getByRole('button',{name:'لیگ دوره',exact:true}).getAttribute('aria-pressed'),'true');
  await rankings.getByRole('link',{name:'پروندهٔ عضو با کارنامه ناقص',exact:true}).click();
  await person.getByRole('heading',{name:'عضو با کارنامه ناقص',exact:true}).waitFor();
  await person.getByRole('cell',{name:'ثبت نشده',exact:true}).first().waitFor();
  await teacher.page.goBack();
  await rankings.waitFor();
  assert.equal(await person.count(),0);
  await teacher.page.setViewportSize({width:1440,height:1000});
  await course.selectOption(f.logic);
  await member.waitFor();
  await league.getByRole('columnheader',{name:'آزمون تعیین‌کنندهٔ منطق',exact:true}).waitFor();
  assert.equal(await league.getByText('میان‌ترم',{exact:true}).count(),0);
  await teacher.page.setViewportSize({width:390,height:890});
  assert.ok(await teacher.page.evaluate(()=>document.documentElement.scrollWidth)<=391,'teacher overflow on mobile');
  const blank=(await portals.admin.req('/courses',{title:'دورهٔ بدون آزمون'},201)).id;
  const instructor=(await portals.admin.req('/users')).users.find(x=>x.role==='teacher');
  await portals.admin.req('/courses/'+blank+'/members',{userId:instructor.id,active:true});
  await portals.admin.req('/courses/'+blank+'/members',{userId:f.student.id,active:true});
  await store.tx(async q=>{
   for(let i=1;i<=27;i++){
    const uid='long-roster-ui-'+i;
    await q.run('INSERT INTO nova_users (id,username,name,role,password_hash,active,created_at) VALUES (?,?,?,?,?,1,?)',[uid,uid,'عضو تکمیلی '+String(i).padStart(2,'0'),'student','test-only',new Date().toISOString()]);
    await q.run("INSERT INTO nova_enrollments (course_id,user_id,status) VALUES (?,?,'active')",[blank,uid]);
   }
  });
  const plain=(await teacher.req('/courses/'+blank+'/lessons',{title:'درس نخست',completion:{video:false,practice:false,quiz:false},blocks:[{id:'one',kind:'text',body:'مقدمهٔ دوره'}],exercise:{prompt:'یک مثال بزنید'},quiz:[{prompt:'تمرین نخست؟',options:['بله','خیر'],correct:0}]},201)).id;
  await teacher.req('/lessons/'+plain+'/publish',{draftRev:1});
  await portals.admin.req('/courses/'+blank+'/status',{status:'published'});
  await teacher.page.reload();
  await course.locator('option[value="'+blank+'"]').waitFor({state:'attached'});
  await course.selectOption(blank);
  await league.getByText('هنوز رتبه‌ای ثبت نشده',{exact:true}).first().waitFor();
  const more=rankings.getByRole('button',{name:/نمایش بیشتر/});
  await more.waitFor();assert.equal(await league.getByRole('link').count(),24);
  await more.click();assert.equal(await league.getByRole('link').count(),28);
  const search=rankings.getByRole('searchbox',{name:'جست‌وجوی دانش‌آموز در لیگ'});
  await search.fill('عضو تکمیلی 27');
  await league.getByRole('link',{name:'پروندهٔ عضو تکمیلی 27',exact:true}).waitFor();
  assert.equal(await league.getByRole('link').count(),1);
  await teacher.page.goto(teacher.url+'/?page=exams&course='+f.python);
  await teacher.page.getByRole('button',{name:'ساخت آزمون',exact:true}).click();
  await teacher.page.getByLabel('عنوان آزمون',{exact:true}).fill('آزمون مهم ساخته‌شده از پنل');
  await teacher.page.getByLabel('آزمون مهم (اثرگذار در لیگ)',{exact:true}).check();
  assert.equal(await teacher.page.getByLabel('وزن آزمون در لیگ',{exact:true}).inputValue(),'40','important exam starts with a numeric weight of 40');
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
  const exams=await teacher.req('/courses/'+f.python+'/exams');assert.equal(exams.exams.find(e=>e.id===draft.id).leagueWeight,40);
  await store.tx(async q=>{
   for(const [i,scores] of [[0,[100,100]],[1,[90,100]],[2,[60,70]]]){
    const uid='league-privacy-fixture-'+i;
    await q.run('INSERT INTO nova_users (id,username,name,role,password_hash,active,created_at) VALUES (?,?,?,?,?,1,?)',[uid,uid,'حساب داخلی '+i,'student','test-only',new Date().toISOString()]);
    await q.run("INSERT INTO nova_enrollments (course_id,user_id,status) VALUES (?,?,'active')",[f.python,uid]);
    for(const [j,exam] of [f.mid.eid,f.final.eid].entries()){
     const opened=new Date(Date.now()-100000).toISOString(),submitted=new Date(Date.now()-98000).toISOString(),deadline=new Date(Date.now()-95000).toISOString();
     await q.run('INSERT INTO nova_exam_attempts VALUES(?,?,?,?,?,?,?,?)',[crypto.randomUUID(),exam,uid,opened,deadline,'[]',scores[j],submitted]);
    }
   }
  });
  await student.page.goto(student.url+'/?course='+f.python);
  const dash=student.page.getByRole('region',{name:'تغییر پیشرفت در آزمون‌های مهم'});
  await dash.getByText(/۱۰ واحد درصد/).waitFor();
  const results=dash.getByRole('region',{name:'نتایج آزمون‌ها'});
  const latestResult=results.getByRole('link',{name:'مشاهدهٔ نتیجهٔ پایان‌ترم',exact:true});
  await latestResult.waitFor();
  assert.equal(new URL(await latestResult.getAttribute('href'),student.url).searchParams.get('exam'),f.final.eid);
  await latestResult.getByText('مهم',{exact:true}).waitFor();
  const ordinaryResult=results.getByRole('link',{name:'مشاهدهٔ نتیجهٔ تمرین کلاسی',exact:true});
  await ordinaryResult.waitFor();
  assert.equal(new URL(await ordinaryResult.getAttribute('href'),student.url).searchParams.get('exam'),f.practice.eid);
  await ordinaryResult.getByText('۱۴',{exact:true}).waitFor();
  await store.tx(q=>q.run('UPDATE nova_exam_attempts SET submitted_at=? WHERE exam_id=? AND user_id=?',[new Date(Date.now()-120*86400000).toISOString(),f.practice.eid,f.student.id]));
  await student.page.reload();
  await ordinaryResult.getByText('۱۴',{exact:true}).waitFor();
  await store.tx(q=>q.run('UPDATE nova_exam_settings SET show_results=0 WHERE exam_id=?',[f.practice.eid]));
  await student.page.reload();
  await results.getByText('۲ نتیجه',{exact:true}).waitFor();
  assert.equal(await ordinaryResult.count(),0);
  await store.tx(async q=>{
   await q.run('UPDATE nova_exam_settings SET show_results=1 WHERE exam_id=?',[f.practice.eid]);
   await q.run('UPDATE nova_exam_attempts SET submitted_at=? WHERE exam_id=? AND user_id=?',[f.practice.submitted.attempt.submittedAt,f.practice.eid,f.student.id]);
  });
  await student.page.reload();
  await ordinaryResult.waitFor();
  await sweep(student.page,'student-dashboard-change','.nleague-dashboard');
  for(const w of [320,390]){await student.page.setViewportSize({width:w,height:900});assert.ok(await dash.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'home progress card does not overflow at '+w)}

  await screenshot(dash,'Nova-Student-Dashboard-Change.png');
  await dash.getByLabel('دورهٔ تغییر پیشرفت').selectOption(f.logic);
  await results.getByText('۱۲',{exact:true}).waitFor();
  assert.equal(await ordinaryResult.count(),0);
  assert.equal(await dash.locator('.nhp-delta').count(),0);
  await student.page.goto(student.url+'/progress?course='+f.python);
  const activityCard=student.page.getByRole('region',{name:'سابقهٔ فعالیت من',exact:true});
  await activityCard.getByText('برای این دوره و بازه، زمانی از صفحهٔ درس ثبت نشده است.',{exact:false}).waitFor();
  const personalRange=student.page.getByLabel('بازه عملکرد شخصی',{exact:true});
  await personalRange.selectOption('all');
  await activityCard.locator('.student-activity-totals').getByText('۴۷ ثانیه',{exact:true}).waitFor();
  await activityCard.getByText('مشاهدهٔ زمان فعالیت هر روز',{exact:true}).click();
  await activityCard.getByRole('cell',{name:'۴۷ ثانیه',exact:true}).waitFor();
  await sweep(student.page,'student-activity','.student-activity-summary');
  await personalRange.selectOption('30');
  await student.page.locator('.nleague-rank-grid').getByText('۸۶',{exact:true}).waitFor();
  const rivals=student.page.getByRole('region',{name:'رقبای من در لیگ'});
  await rivals.getByRole('heading',{name:'سه نفر اول و جایگاه من',exact:true}).waitFor();
  assert.equal(await rivals.locator('tbody tr').count(),3);
  assert.equal(await rivals.locator('tbody tr td:last-child strong').count(),3);
  assert.equal(await rivals.getByText('حساب داخلی',{exact:false}).count(),0);
  await rivals.getByText('مدال برنز',{exact:true}).waitFor();
  const top=await student.req('/courses/'+f.python+'/league');assert.equal(top.standings.length,3);
  assert.equal(top.standings.filter(r=>r.self).length,1);
  await sweep(student.page,'student-rivals','.nleague-rivals');
  if(process.env.NOVA_LEAGUE_QA_SCREENSHOTS){
   for(const [w,h,label] of [[390,844,'Mobile'],[1440,1000,'Desktop']]){
    await student.page.setViewportSize({width:w,height:h});
    await student.page.evaluate(()=>document.fonts.ready);
    await rivals.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await student.page.screenshot({path:path.join(process.env.NOVA_LEAGUE_QA_SCREENSHOTS,'Nova-Student-Rivals-'+label+'.png'),animations:'disabled'});
   }
  }
  assert.equal(await student.page.getByText('عضو با کارنامه ناقص',{exact:true}).count(),0);
  await student.page.locator('.nleague-chart').waitFor();
  await store.tx(q=>q.run('UPDATE nova_exam_attempts SET score=93 WHERE user_id=?',['league-privacy-fixture-2']));
  await student.page.reload();
  await rivals.locator('tbody tr.rival-own-separate').waitFor();
  assert.equal(await rivals.locator('tbody tr').count(),4);
  assert.equal(await rivals.getByRole('rowheader',{name:'شما',exact:true}).count(),1);
  assert.equal(await student.page.locator('.nleague-podium-medal').count(),0);
  const outside=await student.req('/courses/'+f.python+'/league');
  assert.equal(outside.standings.at(-1).self,true);assert.ok(!Object.hasOwn(outside.standings.at(-1),'score'));
  if(process.env.NOVA_LEAGUE_QA_SCREENSHOTS){
   await student.page.setViewportSize({width:390,height:844});
   await rivals.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
   await student.page.screenshot({path:path.join(process.env.NOVA_LEAGUE_QA_SCREENSHOTS,'Nova-Student-Own-Fourth-Mobile.png'),animations:'disabled'});
  }
  await store.tx(async q=>{
   for(const [eid,value] of [[f.mid.eid,60],[f.final.eid,70]])await q.run('UPDATE nova_exam_attempts SET score=? WHERE user_id=? AND exam_id=?',[value,'league-privacy-fixture-2',eid]);
  });
  await student.page.reload();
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
  const mid=student.page.locator('.student-exam-card').filter({has:student.page.getByRole('heading',{name:'میان‌ترم',exact:true})});
  await mid.getByRole('button',{name:'مشاهده نتیجه',exact:true}).click();
  const report=student.page.getByRole('region',{name:'مرور پاسخ‌برگ',exact:true});
  await report.waitFor();await student.page.locator('.nexam-weight').getByText(/تأثیر ۴۰/).waitFor();await sweep(student.page,'important-exam-result','.nexam-outcome');await student.page.setViewportSize({width:390,height:900});await report.getByRole('button',{name:'غلط',exact:true}).click();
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
  const cards=student.page.locator('.student-exam-card');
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
  assert.equal(await upcomingDialog.getByRole('button',{name:'هنوز آغاز نشده',exact:true}).isEnabled(),false);
  await upcomingDialog.getByRole('button',{name:/بستن/}).click();
  await student.page.reload();
  await filterBar.getByRole('button',{name:'پیش‌رو',exact:true,pressed:true}).waitFor();
  assert.equal(await cards.count(),1);
  await sweep(student.page,'student-upcoming-exams','.nova-exam-list');
  await filterBar.getByRole('button',{name:'شرکت کرده‌ام',exact:true}).click();
  await ongoingCard.getByRole('button',{name:'ادامه آزمون',exact:true}).waitFor();
  assert.equal(await waitingCard.count(),0);
  assert.equal(await cards.count(),4);
  await sweep(student.page,'student-exam-list','.nova-exam-list');
  const regular=student.page.locator('.student-exam-card').filter({has:student.page.getByRole('heading',{name:'تمرین کلاسی',exact:true})});
  await regular.getByRole('button',{name:'مشاهده نتیجه',exact:true}).click();
  await student.page.getByRole('region',{name:'کارنامه تفصیلی آزمون',exact:true}).waitFor();
  assert.equal(await student.page.getByRole('region',{name:'مرور پاسخ‌برگ',exact:true}).count(),0);
  const previewCourse=(await portals.admin.req('/admin/presentation',{action:'prepare'})).courseId;
  await student.req('/courses/'+previewCourse+'/report-preview',undefined,403);
  const originalExam=(await student.req('/courses/'+previewCourse+'/exams')).exams.find(e=>e.title==='آزمون تشخیصی نمایشی'&&!e.important);
  assert.ok(originalExam);
  const now=Date.now();
  const originalAttempt=await store.tx(async q=>{
   const existing=await q.one('SELECT id FROM nova_exam_attempts WHERE exam_id=? AND user_id=?',[originalExam.id,f.student.id]);
   if(existing){await q.run('UPDATE nova_exam_attempts SET score=75,submitted_at=? WHERE id=?',[new Date(now-120000).toISOString(),existing.id]);return existing.id;}
   const id=crypto.randomUUID();
   await q.run('INSERT INTO nova_exam_attempts VALUES(?,?,?,?,?,?,?,?)',[id,originalExam.id,f.student.id,new Date(now-300000).toISOString(),new Date(now-90000).toISOString(),'[]',75,new Date(now-120000).toISOString()]);
   return id;
  });
  const home=student.page.getByRole('region',{name:'تغییر پیشرفت در آزمون‌های مهم'});
  await student.page.goto(student.url+'/?course='+previewCourse+'&reportPreview=1');
  await home.getByRole('link',{name:'مشاهدهٔ نتیجهٔ آزمون تشخیصی نمایشی',exact:true}).waitFor();
  assert.equal(await home.getByText('توابع و ورودی‌ها',{exact:true}).count(),0);
  await store.tx(q=>q.run("UPDATE nova_users SET username='mehdi-student',name='مهدی' WHERE id=?",[f.student.id]));
  await student.page.goto(student.url+'/?course='+previewCourse);
  await home.getByRole('button',{name:'بازگشت به گزارش اصلی',exact:true}).waitFor();
  await home.getByText('۴ ساعت و ۳۶ دقیقه',{exact:true}).waitFor();
  await sweep(student.page,'student-home-report-preview','.report-home-preview');
  const sampleResults=home.getByRole('region',{name:'نتایج آزمون‌ها'});
  const sampleChart=home.getByRole('region',{name:'روند نمره‌های آزمون‌های مهم'});
  await sampleResults.getByRole('link',{name:'مشاهدهٔ نتیجهٔ پایان‌ترم',exact:true}).waitFor();
  assert.equal(await sampleChart.getByRole('img').count(),1);
  assert.equal(await home.getByText(/آزمایشی/).count(),0);
  await sampleResults.getByText('۷ نتیجه',{exact:true}).waitFor();
  assert.equal(await sampleResults.locator('li').count(),3);
  assert.equal(await sampleResults.getByText('توابع و ورودی‌ها',{exact:true}).count(),1);
  await student.page.locator('.student-coding-hero').getByRole('heading',{name:/سلام مهدی، آماده‌ای کد بزنی/}).waitFor();
  assert.equal(await student.page.locator('.nova-home-welcome').count(),0);
  for(const [label,width,height] of [['Mobile',390,1160],['Desktop',1440,1000]]){
   await student.page.setViewportSize({width,height});
   await home.evaluate(async el=>{el.scrollIntoView({block:'center',behavior:'instant'});await document.fonts.ready});
   if(label==='Desktop'){await sampleResults.getByRole('button',{name:'نمایش همهٔ نتیجه‌ها'}).click();assert.equal(await sampleResults.locator('li').count(),7);}
   await screenshot(home,'Nova-Home-Compact-'+label+'.png');
  }
  assert.equal(new URL(student.page.url()).searchParams.has('reportPreview'),false);
  await home.getByRole('button',{name:'بازگشت به گزارش اصلی',exact:true}).click();
  await home.getByRole('link',{name:'مشاهدهٔ نتیجهٔ آزمون تشخیصی نمایشی',exact:true}).getByText('۱۵',{exact:true}).waitFor();
  assert.equal(await home.getByText('توابع و ورودی‌ها',{exact:true}).count(),0);
  assert.equal(new URL(student.page.url()).searchParams.get('reportPreview'),'0');
  await student.page.reload();
  await home.getByRole('link',{name:'مشاهدهٔ نتیجهٔ آزمون تشخیصی نمایشی',exact:true}).waitFor();
  await student.page.goto(student.url+'/progress?course='+previewCourse);
  await student.page.getByRole('link',{name:'بازگشت به گزارش اصلی',exact:true}).waitFor();
  await student.page.getByRole('region',{name:'مرور پاسخ‌برگ',exact:true}).waitFor();
  assert.equal(await student.page.getByText('مدال برنز',{exact:true}).count(),2);
  assert.equal(await student.page.getByRole('button',{name:'JSON داده‌های خام',exact:true}).count(),0);
  const activityGap=await student.page.locator('#report-activity').evaluate(el=>document.querySelector('#report-exams').getBoundingClientRect().top-el.getBoundingClientRect().bottom);
  assert.ok(activityGap>=17,'report sections have at least 17px of separation');
  assert.equal(await student.page.locator('#report-activity').getByText(/به این عدد اضافه نمی‌شود/).count(),0);
  await sweep(student.page,'student-report-preview','.student-report-view');
  assert.equal(await student.page.locator('.nleague-trend').getByRole('button').count(),4);
  assert.equal(await student.page.locator('.nleague-trend').getByText(/آزمایشی/).count(),0);
  await student.page.getByRole('link',{name:'بازگشت به گزارش اصلی',exact:true}).click();
  await student.page.getByRole('region',{name:'سابقهٔ فعالیت من',exact:true}).waitFor();
  assert.equal(await student.page.getByText('حالت آزمایشی',{exact:true}).count(),0);
  const existing=await student.req('/courses/'+previewCourse+'/my-progress?examScope=important&days=90');
  const actualScores=existing.selected.results.filter(row=>row.score!=null);
  assert.equal(actualScores.length,0);
  const chart=student.page.locator('.nleague-trend');
  await chart.getByText(/هنوز نتیجه‌ای برای این دوره/).waitFor();
  assert.equal(await chart.getByRole('button').count(),0);
  assert.equal(await student.page.locator('.student-report-mark-list').count(),0);
  assert.equal(await student.page.locator('.progress-detail').count(),0);
  await student.page.getByRole('region',{name:'دریافت گزارش پیشرفت'}).getByRole('button',{name:'JSON داده‌های خام',exact:true}).waitFor();
  await sweep(student.page,'student-real-report-without-preview-data','.student-report-view');
  assert.deepEqual((await student.req('/courses/'+previewCourse+'/my-progress?examScope=important&days=90')).selected,existing.selected);
  assert.equal((await student.req('/courses/'+previewCourse+'/exams')).exams.find(e=>e.id===originalExam.id).score,75);
  await store.tx(async q=>{
   await q.run('INSERT INTO nova_exam_league(exam_id,weight) VALUES(?,?)',[originalExam.id,40]);
   await q.run('UPDATE nova_exam_attempts SET score=0 WHERE id=?',[originalAttempt]);
  });
  await student.page.goto(student.url+'/?course='+previewCourse);
  await home.getByRole('link',{name:'مشاهدهٔ نتیجهٔ آزمون تشخیصی نمایشی',exact:true}).getByText('۰',{exact:true}).waitFor();
  assert.equal(await home.getByRole('button',{name:'بازگشت به گزارش اصلی',exact:true}).count(),0);
  assert.equal(await home.getByText('توابع و ورودی‌ها',{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('VIEWPORT_MATRIX='+JSON.stringify(findings));
  assert.deepEqual(findings.filter(x=>x.page>1||x.zone>1||x.outside.length||x.collisions.length),[],'no unintended overflow, out-of-bounds inputs or overlapping chart labels');
  console.log('PASS: course switching and isolation, private rank, teacher class and individual selection, legacy JSON export, numeric important weight, all-time published results and automatic private preview with original-result protection, marked analysis in Progress and Exams ordinary exam analysis and dashboard delta at mobile width.');
 }finally{await browser?.close();await Promise.all(servers.map(server=>new Promise(r=>server.close(r))));await app.close();if(prior===undefined)delete process.env.APP_ORIGINS;else process.env.APP_ORIGINS=prior}
})().catch(err=>{console.error(err);process.exitCode=1});
