'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {needsCitation,readableAnswer}=require('../lib/platform/citation-policy');
const {selectHistory}=require('../lib/platform/conversation-context');
const {answerGuidance}=require('../lib/platform/answer-guidance');
const {documentEvidence}=require('../lib/platform/builder-ai');
const {queryTerms,lexicalScore}=require('../lib/platform/retrieval-terms');

test('citation policy distinguishes conversational recall and negated sources from factual source requests',()=>{
 const evidence=[{id:'lesson:test'}];
 for(const question of [
  'What exact practice label did I give you in my previous message? Reply only with the label. It is not the workshop code from the lesson.',
  'What did you hear from the student earlier?',
  'Do not use the uploaded document. Recall our previous discussion instead.',
  'نه از درس، اسم تمرین را که به خاطر سپردی بگو.',
 ])assert.equal(needsCitation(question,evidence),false,question);
 for(const question of [
  'According only to the selected document, what is the mascot?',
  'What value is specified in this file?',
  'Using the lesson, explain the exercise.',
  'According to the document, which statement is not correct?',
  'This is not accurate according to the document. Explain the discrepancy.',
  'Not from the lesson, but according to the uploaded document, give the mascot.',
  'بر اساس محتوای فعلی درس، جمع‌بندی بساز.',
  'از این فایل چه می‌فهمی؟',
 ])assert.equal(needsCitation(question,evidence),true,question);
 assert.equal(needsCitation('According to the document',[]),false);
});

test('citations display readable references without rewriting code, URLs or overlapping identifiers',()=>{
 const evidence=[{id:'page:1',title:'Guide',page:1,unit:'page'},{id:'doc:abc:2',title:'Variables',page:2}];
 const raw='According to page:1 and doc:abc:2, use a value. page:10 is not this source. `page:1`\n```python\nprint("page:1")\n```\nhttps://example.org/page:1';
 const clean=readableAnswer(raw,evidence);
 assert.match(clean,/Guide، page 1/);assert.match(clean,/Variables، section 2/);assert.match(clean,/page:10/);
 assert.match(clean,/`page:1`/);assert.match(clean,/print\("page:1"\)/);assert.match(clean,/https:\/\/example.org\/page:1/);
 assert.equal(readableAnswer('Iris-604',evidence),'Iris-604');assert.equal(readableAnswer('page:1',evidence),'Guide، page 1');
 assert.equal(evidence[0].id,'page:1');assert.equal(readableAnswer('page:1',[], 'Persian'),'page:1');
});

test('bilingual lexical retrieval finds paraphrases and normalized Persian while preserving page provenance',()=>{
 const document={id:'owned',name:'Guide',pages_json:JSON.stringify([
  {page:1,text:'Unrelated introductory overview.'},
  {page:2,text:'A loop repeats statements. Use iteration to process a sequence.'},
  {page:3,text:'مقداردهی متغير با نام مناسب انجام می‌شود.'},
  {page:4,text:'A function returns a computed value.'},
 ])};
 for(const [question,page] of [['How does repetition work?',2],['حلقه چیست؟',2],['Explain assignment',3],['تابع چیست؟',4]]){
  const result=documentEvidence([document],question)[0];assert.equal(result.page,page,question);assert.equal(result.documentId,'owned');assert.equal(result.totalPages,4);
 }
 assert.ok(lexicalScore('مقداردهی متغير',queryTerms('متغیر چیست؟'))>0);
 assert.ok(lexicalScore('code ABC742',queryTerms('ABC742'))>lexicalScore('assignment',queryTerms('ABC742')));
 const broad=documentEvidence([document],'Summarize this file');assert.deepEqual(broad.map(p=>p.page),[1,2,4]);
});

test('history selects older relevant original turns plus recent turns within a fixed budget',()=>{
 const history=Array.from({length:18},(_,i)=>({question:i===1?'I am a beginner. Remember practice label Iris-604.':'Explain topic '+i,answer:'Explanation '+i+' '+('details '.repeat(250))}));
 const selected=selectHistory(history,'What practice label did I ask you to remember?');
 assert.ok(selected.some(t=>t.question.includes('Iris-604')));assert.ok(selected.some(t=>t.question==='Explain topic 17'));assert.ok(selected.length<=8);
 assert.ok(selected.reduce((n,t)=>n+(t.question||'').length+(t.answer||'').length,0)<=10000);
 assert.equal(history[1].question,'I am a beginner. Remember practice label Iris-604.');
 const guidance=answerGuidance('I still do not understand assignment. Reply briefly.',selected,'student');
 assert.equal(guidance.learnerLevel,'beginner');assert.equal(guidance.confusionExpressed,true);assert.match(guidance.approach,/omit it for exact-label, brief/);assert.match(guidance.persian,/مقداردهی/);
 assert.equal(answerGuidance('Hello',[]).learnerLevel,'unspecified');
 assert.equal(answerGuidance('I am an advanced programmer',selected).learnerLevel,'advanced');
});

test('Persian validation rejects observed accented translation debris while preserving requested names and code',()=>{
 const {validateReplyLanguage}=require('../lib/platform/reply-language');
 assert.throws(()=>validateReplyLanguage({answer:'مقداردهی نام را به مقدار می-बندد.'},{question:'مقداردهی چیست؟'}),/INVALID_AI_RESPONSE/);
 assert.doesNotThrow(()=>validateReplyLanguage({answer:'`print("ब")` را اجرا کنید.'},{question:'این کد را فارسی توضیح بده.'}));
 assert.throws(()=>validateReplyLanguage({answer:'تکرار یعنی پردازش tuần tự عناصر.'},{question:'تکرار چیست؟ فارسی جواب بده.'}),/INVALID_AI_RESPONSE/);
 assert.doesNotThrow(()=>validateReplyLanguage({answer:'نام José را در مثال استفاده می‌کنیم.'},{question:'نام José را در مثال فارسی حفظ کن.'}));
 assert.doesNotThrow(()=>validateReplyLanguage({answer:'متن رشته را تغییر نده: `print("tuần")`'},{question:'کد را فارسی توضیح بده.'}));
});

test('hybrid source retrieval rescues a bilingual match without new embedding APIs or index migrations',async()=>{
 const {openStore}=require('../lib/platform/store'),{retrieve}=require('../lib/platform/document-index');
 const store=await openStore({filename:':memory:',url:''}),uid=randomUUID(),cid=randomUUID(),sid=randomUUID(),date=new Date().toISOString();let embeddings=0;
 try{
  await store.tx(async q=>{await q.run('INSERT INTO nova_users VALUES(?,?,?,?,?,1,?)',[uid,'retrieval-teacher','Teacher','teacher','hash',date]);await q.run('INSERT INTO nova_courses VALUES(?,?,?,?,?,?)',[cid,'Course','','published',uid,date]);await q.run('INSERT INTO nova_ai_sources VALUES(?,?,?,?,?,?,?,?)',[sid,cid,uid,'Iteration guide','A loop repeats statements over a sequence. This reference teaches iteration.','approved','{}',date]);});
  const client={embeddingModel:'local-keyword-v1',embed:async texts=>{embeddings++;return texts.map(t=>t.includes('حلقه')?[1,0]:[0,1])}};
  const source=await store.tx(q=>q.one('SELECT * FROM nova_ai_sources WHERE id=?',[sid]));
  let result=await retrieve(store,{courseId:cid,sources:[source],lesson:{id:'lesson',version:1,title:'Variables',blocks:[]},question:'حلقه چیست؟',client});
  assert.match(result[0].id,/^lesson:/);assert.equal(result[1].sourceId,sid);assert.equal(result[1].title,'Iteration guide');assert.equal(embeddings,0);
  await store.tx(q=>q.run("UPDATE nova_ai_sources SET status='revoked' WHERE id=?",[sid]));
  result=await retrieve(store,{courseId:cid,sources:[source],lesson:{id:'lesson',version:1,title:'Variables',blocks:[]},question:'حلقه چیست؟',client});assert.equal(result.length,1);
 }finally{await store.close()}
});

test('API AI processing recalls older private context, shares it with review and excludes revoked evidence',async()=>{
 const {openStore}=require('../lib/platform/store'),{start}=require('../product-server'),{processAi}=require('../lib/platform/rag-engine');
 const previous={AI_PROVIDER:process.env.AI_PROVIDER,OPENROUTER_API_KEY:process.env.OPENROUTER_API_KEY};process.env.AI_PROVIDER='openrouter';process.env.OPENROUTER_API_KEY='mock-only';
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function call(role,path,body,status=200){const r=await fetch(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d}
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});
  const users=(await call('admin','/users')).users,student=users.find(u=>u.role==='student'),teacher=users.find(u=>u.role==='teacher');
  const cid=(await call('admin','/courses',{title:'AI quality fixture'},201)).id;
  for(const u of [student,teacher])await call('admin','/courses/'+cid+'/members',{userId:u.id,active:true});
  const lid=(await call('teacher','/courses/'+cid+'/lessons',{title:'Variables',blocks:[{id:'video',kind:'video',mediaId:'immcuy8dntih',body:''},{id:'text',kind:'text',body:'Assignment associates a name with a value.'}],exercise:{prompt:'Choose a descriptive name'},quiz:[{prompt:'Assignment?',options:['Yes','No'],correct:0}]},201)).id;
  await call('teacher','/lessons/'+lid+'/publish',{draftRev:1});await call('admin','/courses/'+cid+'/status',{status:'published'});
  const tid=(await call('student','/courses/'+cid+'/student-chats',{},201)).id,root='/courses/'+cid+'/ai/jobs';
  // More than the old four-turn window; include deliberately unauthorized historical evidence.
  await store.tx(async q=>{for(let i=0;i<14;i++){
   const jid=randomUUID(),at=new Date(Date.now()-60000+i*1000).toISOString(),question=i===0?'I am a beginner. Remember my practice label Iris-604.':i===12?'Revoked secret marker':'Explain topic '+i;
   const result={verification:i===11?'withheld':undefined,answer:i===12?'REVOKED_SECRET':i===11?'STALE_VALIDATION_FAILURE':'Prior explanation',sources:i===12?[{sourceId:'revoked-source'}]:[]};
   await q.run('INSERT INTO nova_ai_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?)',[jid,student.id,cid,lid,'tutor',JSON.stringify({question,threadId:tid,lessonId:lid}),'completed',JSON.stringify(result),null,null,at]);
   await q.run('INSERT INTO nova_student_turns VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),tid,jid,question,'','{}','completed',at]);
  }});
  let generation=0,review=0;
  const jid=(await call('student',root,{lessonId:lid,threadId:tid,question:'What exact practice label did I give you earlier? It is not the workshop code from the lesson. Reply only with the label.'},202)).id;
  await processAi(store,{client:{embeddingModel:'local-keyword-v1',embed:async texts=>texts.map(()=>[1,0]),json:async(instruction,input)=>{
   const history=input.evidence.history;assert.ok(history.some(h=>h.question.includes('Iris-604')));assert.ok(!JSON.stringify(history).includes('REVOKED_SECRET'));assert.ok(!JSON.stringify(history).includes('STALE_VALIDATION_FAILURE'));assert.equal(input.evidence.learner.name,student.name);assert.equal(input.evidence.learner.courseTitle,'AI quality fixture');
   if(instruction.startsWith('Independently')){review++;assert.match(instruction,/conversation history do not require document citations/);return {accepted:true,feedback:'Exact fact stated in authorized history.'}}
   generation++;assert.equal(input.teachingGuidance.learnerLevel,'beginner');return {answer:'Iris-604',citations:[],basis:'general',needsTeacher:false};
  }}});
  let result=(await call('student',root+'?jobId='+jid)).jobs[0];assert.equal(result.status,'completed');assert.equal(JSON.parse(result.result_json).answer,'Iris-604');assert.equal(generation,1);assert.equal(review,1);
  assert.equal((await call('teacher',root+'?jobId='+jid)).jobs.length,0);
  const unsupported=(await call('student',root,{lessonId:lid,threadId:tid,question:'According only to the lesson, what does assignment mean?'},202)).id;
  await processAi(store,{client:{embeddingModel:'local-keyword-v1',embed:async texts=>texts.map(()=>[1,0]),json:async()=>({answer:'An uncited claim.',citations:[],basis:'general',needsTeacher:false})}});
  result=JSON.parse((await call('student',root+'?jobId='+unsupported)).jobs[0].result_json);assert.equal(result.verification,'withheld');assert.match(result.answer,/could not verify/);
  const repairedJob=(await call('student',root,{lessonId:lid,threadId:tid,question:'Explain a Python name briefly.'},202)).id;
  let repairs=0;
  await processAi(store,{client:{embeddingModel:'local-keyword-v1',embed:async texts=>texts.map(()=>[1,0]),
   json:async instruction=>instruction.startsWith('Independently')?{accepted:true,feedback:'Correct.'}:{answer:'A name refers to a value.',citations:[],basis:'general'},
   repairJson:async(instruction,input)=>{repairs++;assert.equal(input.critique.feedback,'INVALID_CITATIONS_OR_SHAPE');return {answer:'A name refers to a value.',citations:[],basis:'general',needsTeacher:false}}
  }});
  result=JSON.parse((await call('student',root+'?jobId='+repairedJob)).jobs[0].result_json);
  assert.equal(repairs,1);assert.equal(result.attempts,2);assert.equal(result.answer,'A name refers to a value.');
  const codeJob=(await call('student',root,{lessonId:lid,threadId:tid,question:'Show a tiny unrelated Python output example.'},202)).id;
  let codeReviews=0;
  await processAi(store,{exampleRunner:async()=>{throw Error('GRADER_NOT_CONFIGURED')},client:{embeddingModel:'local-keyword-v1',embed:async texts=>texts.map(()=>[1,0]),json:async(instruction,input)=>{
   if(instruction.startsWith('Independently')){codeReviews++;assert.equal(input.execution.status,'not_executed');return {accepted:true,feedback:'Correct standalone example.'}}
   return {answer:'```python\nprint(2)\n```',examples:[{stdin:'',stdout:'2'}],citations:[],basis:'general',needsTeacher:false};
  }}});
  result=JSON.parse((await call('student',root+'?jobId='+codeJob)).jobs[0].result_json);
  assert.equal(codeReviews,1);assert.equal(result.verification,'model-reviewed; code-not-executed');assert.doesNotMatch(result.answer,/not run in an isolated runtime/);assert.match(result.answer,/print\(2\)/);
  const doc=(await call('teacher','/courses/'+cid+'/documents',{file:{name:'qa.txt',base64:Buffer.from('Historical introductory course background. '.repeat(220)+'A Python variable name refers to a value. Assignment binds a name to a value.').toString('base64')}},201)).id;
  const documentJob=(await call('teacher','/courses/'+cid+'/documents/'+doc+'/chat',{question:'این فایل درباره متغیر چه می‌گوید؟ فقط فارسی پاسخ بده.',mode:'online'},202)).id;
  let attempts=0;await processAi(store,{client:{json:async(_,input)=>{assert.ok(input.evidence[0].text.length<=2200);assert.match(input.evidence[0].text,/variable name refers/);return {answer:++attempts===1?'متغیر 前に':'بر اساس page:1، نام متغیر به یک مقدار اشاره می‌کند.',citations:['page:1']}}}});
  result=JSON.parse((await call('teacher',root+'?jobId='+documentJob)).jobs[0].result_json);
  assert.equal(attempts,2);assert.equal(result.generationAttempts,2);assert.ok(!result.answer.includes('page:1'));assert.match(result.answer,/بخش 1/);assert.equal(result.sources[0].documentId,doc);assert.equal(result.sources[0].page,1);
  assert.match(result.sources[0].excerpt,/variable name refers/);assert.ok(result.sources[0].excerpt.length<=650);
 }finally{await app.close();for(const [key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value}}
});

test('malformed review is repaired against the same authorized draft; rejection and quota stay strict',async()=>{
 const {reviewReply}=require('../lib/platform/review-reply');
 const input={question:'Explain a variable',draft:{answer:'A name refers to a value.'},evidence:{sources:[{id:'lesson:allowed'}]}};let repairs=0;
 const result=await reviewReply({json:async()=>({answer:'Accidentally answered the question'}),repairJson:async(instruction,data)=>{repairs++;assert.deepEqual(data.draft,input.draft);assert.deepEqual(data.evidence,input.evidence);assert.match(data.reviewValidationError,/boolean/);return {accepted:true,feedback:'Correct.'}}},'Independently check',input);
 assert.equal(result.accepted,true);assert.equal(repairs,1);
 assert.equal((await reviewReply({json:async()=>({accepted:false,feedback:'Incorrect.'})},'Independently check',input)).accepted,false);
 let calls=0;await assert.rejects(reviewReply({json:async()=>{calls++;return {answer:'wrong schema'}}},'Independently check',input),/INVALID_REVIEW/);assert.equal(calls,2);
 calls=0;await assert.rejects(reviewReply({json:async()=>{calls++;throw Error('AI_DAILY_LIMIT')},repairJson:async()=>{throw Error('must not repair quota')}},'Independently check',input),/AI_DAILY_LIMIT/);assert.equal(calls,1);
});

test('general chat retrieves relevant approved multidisciplinary sources, preserves follow-up and withholds revised or invented provenance',async()=>{
 const {openStore}=require('../lib/platform/store'),{start}=require('../product-server'),{processAi}=require('../lib/platform/rag-engine');
 const oldProvider=process.env.AI_PROVIDER,oldKey=process.env.OPENROUTER_API_KEY;process.env.AI_PROVIDER='openrouter';process.env.OPENROUTER_API_KEY='mock-only';
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function call(role,path,body,status=200){const r=await fetch(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d}
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});
  const users=(await call('admin','/users')).users,student=users.find(u=>u.role==='student'),teacher=users.find(u=>u.role==='teacher'),subj=[
   ['Biology','Osmosis','Osmosis is the movement of water through a selectively permeable membrane.','اسمز چیست؟','اسمز حرکت آب از میان غشای نیمه‌تراوا است.'],
   ['Physics','Acceleration','Acceleration equals change in velocity divided by elapsed time.','شتاب چیست؟','شتاب برابر تغییر سرعت تقسیم بر مدت زمان است.'],
   ['English','Simple past','The simple past describes completed events in the past.','Explain the simple past in English.','The simple past describes completed events.']
  ];
  let count=0;
  for(const [course,title,body,question,answer] of subj){
   const cid=(await call('admin','/courses',{title:course},201)).id;
   for(const u of [student,teacher])await call('admin','/courses/'+cid+'/members',{userId:u.id,active:true});
   const lid=(await call('teacher','/courses/'+cid+'/lessons',{title,blocks:[{id:'v',kind:'video',mediaId:'immcuy8dntih',body:''},{id:'t',kind:'text',body}],exercise:{prompt:'Practice'},quiz:[{prompt:'Hidden?',options:['Yes','No'],correct:0}]},201)).id;
   await call('teacher','/lessons/'+lid+'/publish',{draftRev:1});await call('admin','/courses/'+cid+'/status',{status:'published'});
   const id=randomUUID(),hidden=randomUUID(),revoked=randomUUID(),stamp=new Date().toISOString();
   await store.tx(async q=>{for(const [sid,status,visible,txt] of [[id,'approved',1,body],[hidden,'approved',0,title+' SECRET-HIDDEN-KEY'],[revoked,'revoked',1,title+' SECRET-REVOKED-KEY']]){
    await q.run('INSERT INTO nova_ai_sources VALUES(?,?,?,?,?,?,?,?)',[sid,cid,teacher.id,title,txt,status,'{}',stamp]);await q.run('INSERT INTO nova_ai_visibility VALUES(?,?)',[sid,visible]);}});
   const tid=(await call('student','/courses/'+cid+'/student-chats',{},201)).id,endpoint='/courses/'+cid+'/ai/jobs';
   const client={embeddingModel:'local-keyword-v1',embed:async()=>{throw Error('Embedding must not be called')},json:async(instruction,data)=>{
    assert.ok(!JSON.stringify(data).includes('SECRET-HIDDEN-KEY'));assert.ok(!JSON.stringify(data).includes('SECRET-REVOKED-KEY'));assert.ok(data.evidence.sources.every(s=>s.sourceId===id));
    if(instruction.startsWith('Independently'))return {accepted:true,feedback:'Matches scoped source.'};
    assert.ok(data.evidence.sources.length>0);assert.ok(data.evidence.sources[0].text.includes(body));assert.equal(data.responseLanguage,course==='English'?'English':'Persian');count++;
    return {answer,basis:'sources',citations:[data.evidence.sources[0].id],needsTeacher:false,examples:[]};
   }};
   const send=async(question,c=client)=>{const job=(await call('student',endpoint,{question,threadId:tid,contextMode:'general'},202)).id;await processAi(store,{client:c});const row=(await call('student',endpoint+'?jobId='+job)).jobs[0];return {jobId:job,status:row.status,...JSON.parse(row.result_json)}};
   let r=await send(question);assert.equal(r.status,'completed');assert.equal(r.sources[0].sourceId,id);assert.equal(r.sources[0].contentHash,undefined);assert.equal(r.accessSourceRefs,undefined);assert.ok(r.sources[0].excerpt.includes(body));const persisted=await store.tx(q=>q.one('SELECT result_json FROM nova_ai_jobs WHERE id=?',[r.jobId]));assert.ok(JSON.parse(persisted.result_json).accessSourceRefs[0].contentHash);
   if(course==='Biology'){
    await send('یک مثال بگو.',{...client,json:async(instruction,data)=>{if(instruction.startsWith('Independently'))return {accepted:true,feedback:'Matches conversation.'};assert.equal(data.evidence.history[0].answer,answer);return {answer:'مثال ساده: حرکت آب از غشای نیمه‌تراوا.',basis:'general',citations:[],needsTeacher:false};}});
    await store.tx(q=>q.run('UPDATE nova_ai_sources SET body=? WHERE id=?',[body+' Revised.',id]));const old=(await call('student',endpoint+'?jobId='+r.jobId)).jobs[0];assert.equal(old.status,'blocked');assert.deepEqual(JSON.parse(old.result_json),{error:'ACCESS_REVOKED'});const oldThread=await call('student','/courses/'+cid+'/student-chats/'+tid);assert.equal(oldThread.turns[0].status,'blocked');
    await send(question,{...client,json:async(instruction,data)=>{assert.ok(!data.evidence.history.some(x=>x.question===question));if(instruction.startsWith('Independently'))return {accepted:true,feedback:'Matches.'};return {answer,basis:'sources',citations:[data.evidence.sources[0].id],needsTeacher:false}}});
    r=await send(question,{...client,json:async(instruction,data)=>{if(instruction.startsWith('Independently'))return {accepted:true,feedback:'Matches.'};await store.tx(q=>q.run('UPDATE nova_ai_visibility SET student_visible=0 WHERE source_id=?',[id]));return {answer,basis:'sources',citations:[data.evidence.sources[0].id],needsTeacher:false}}});assert.equal(r.status,'blocked');assert.equal(r.error,'ACCESS_REVOKED');
    r=await send(question,{...client,json:async()=>({answer,basis:'sources',citations:['invented-source'],needsTeacher:false})});assert.equal(r.verification,'withheld');
   }
  }
  assert.equal(count,3);
 }finally{await app.close();for(const [k,v] of [['AI_PROVIDER',oldProvider],['OPENROUTER_API_KEY',oldKey]]){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});

test('Persian scientific output rejects the mixed-script corruption observed in live calcium response',()=>{
 const {validateReplyLanguage}=require('../lib/platform/reply-language');
 for(const a of ['سیناپتوtaگمین آزاد می‌شود.','ظرفیت нём‌سازی تغییر می‌کند.','اتلاس وזیکول‌ها','ماده در سلول دچار � می‌شود.']){assert.throws(()=>validateReplyLanguage({answer:a},{question:'چرا کلسیم وارد سلول می‌شود؟'}),/INVALID_AI_RESPONSE/)}
 assert.doesNotThrow(()=>validateReplyLanguage({answer:'پمپ Na⁺/K⁺ مستقیماً ATP مصرف می‌کند. ATP‌سازی نیز فرایندی جداگانه است.'},{question:'انتقال فعال چیست؟'}));
});

test('live scientific language regressions reject dubious calcium terms and correct a precise term in general chat',()=>{
 const {scientificIssue}=require('../lib/platform/scientific-consistency'),{polishPersianAnswer}=require('../lib/platform/persian-format');
 assert.ok(scientificIssue('چرا کلسیم موجب آزادسازی ناقل می‌شود؟','ورود کلسیم باعث فعالیت سیم‌پرونده و Sinnaptotagmin می‌شود.'));
 assert.ok(scientificIssue('چرا آسمان آبی است؟','آسمان آبی است به دلیل وجود رطوبت و مایعات در هوا.'));
 assert.equal(scientificIssue('چرا آسمان آبی است؟','پراکندگی رایلی نور در جو.'),null);
 assert.match(polishPersianAnswer('این پدیده پراکندگی ریل است.','چرا آسمان آبی است؟'),/پراکندگی رایلی/);
 assert.ok(scientificIssue('اسمز چیست؟','حرکت آب از غشای نیمه‌تراوا از محلول رقیق به غلیظ در فشار برابر است.'));
 assert.equal(scientificIssue('اسمز چیست؟','در فشار برابر و وقتی ماده حل‌شده از غشا عبور نمی‌کند، حرکت خالص آب از محلول رقیق به غلیظ است.'),null);
});

test('observed conduction and vertical projectile misconceptions remain rejected',()=>{
 const {scientificIssue}=require('../lib/platform/scientific-consistency');
 assert.ok(scientificIssue('در بالاترین نقطه پرتاب عمودی بدون مقاومت هوا شتاب چیست؟','شتاب جسم صفر است.'));
 assert.equal(scientificIssue('در بالاترین نقطه پرتاب عمودی بدون مقاومت هوا شتاب چیست؟','سرعت صفر است ولی شتاب به سمت پایین و برابر g است.'),null);
 assert.ok(scientificIssue('چرا فلزها گرما را بهتر از چوب منتقل می‌کنند؟','molekul‌های فلز متفاوت‌اند.'));
});
