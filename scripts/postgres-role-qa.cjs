/* Integration check for a disposable PostgreSQL database on loopback. Never run on production. */
'use strict';
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {Pool}=require('../backend/node_modules/pg');
const {openStore,schema:definition}=require('../backend/lib/platform/store');
const {inspectDatabaseAccess}=require('../backend/lib/platform/database-access');
const {start}=require('../backend/product-server');
const {sampleCourses}=require('../backend/test/fixtures/course-league-data');

(async()=>{
 const url=new URL(process.env.NOVA_QA_PG_OWNER_URL||'postgresql://nova_qa_owner@127.0.0.1:55439/nova_qa');
 assert.equal(url.protocol,'postgresql:');
 assert.equal(url.hostname,'127.0.0.1','the test must use isolated loopback PostgreSQL');
 assert.equal(url.pathname,'/nova_qa','use a disposable database called nova_qa');
 assert.equal(url.search,'','connection overrides are not allowed');
 assert.notEqual(process.env.NODE_ENV,'production');
 const token=randomBytes(6).toString('hex'),schema='qa_schema_'+token,runtime='qa_runtime_'+token;
 const poolFor=(role='')=>{const target=new URL(url);if(role){target.username=role;target.password=''}return new Pool({connectionString:target.toString(),options:'-c search_path='+schema,ssl:false,max:4,connectionTimeoutMillis:5000})};
 const owner=poolFor();let app,store,runtimePool,schemaCreated=false,roleCreated=false;
 try{
  const {rows:[server]}=await owner.query('SELECT current_database() AS database, current_setting(\'server_version\') AS version');
  assert.equal(server.database,'nova_qa');
  await owner.query('CREATE SCHEMA '+schema);schemaCreated=true;
  await owner.query('CREATE ROLE '+runtime+' LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS');roleCreated=true;
  await (await openStore({url:url.href,pool:poolFor()})).close();
  await owner.query('GRANT USAGE ON SCHEMA '+schema+' TO '+runtime);
  await owner.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA '+schema+' TO '+runtime);
  runtimePool=poolFor(runtime);
  const {rows:[role]}=await runtimePool.query("SELECT current_user AS name, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, has_schema_privilege(current_schema(),'CREATE') AS schema_create FROM pg_roles WHERE rolname=current_user");
  assert.deepEqual(role,{name:runtime,rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolbypassrls:false,schema_create:false});
  const expected=[...definition.matchAll(/CREATE TABLE IF NOT EXISTS (nova_\w+)\(/g)].map(x=>x[1]);
  const access=await inspectDatabaseAccess(runtimePool,expected);
  assert.ok(access.leastPrivilegeReady,JSON.stringify(access));
  await runtimePool.end();runtimePool=null;

  const target=new URL(url);target.username=runtime;target.password='';
  target.searchParams.set('options','-c search_path='+schema);
  process.env.DATABASE_URL=target.href;
  process.env.DATABASE_SSL='disable';
  process.env.NOVA_DATABASE_AUTO_MIGRATE='false';
  app=await start({port:0,host:'127.0.0.1',origin:'http://127.0.0.1:3003',demo:false});
  store=app.store;
  const password=randomBytes(18).toString('base64url')+'!9a';
  await app.platform.bootstrap({username:'pgqa-admin',name:'QA Admin',password});
  const base='http://127.0.0.1:'+app.server.address().port,cookies={};
  async function call(role,path,body,status=200){
   const response=await fetch(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{Origin:'http://127.0.0.1:3003','Content-Type':'application/json',Cookie:cookies[role]||''},body:body===undefined?undefined:JSON.stringify(body)});
   const data=await response.json();assert.equal(response.status,status,role+' '+path+' '+JSON.stringify(data).slice(0,300));
   const c=response.headers.get('set-cookie');if(c)cookies[role]=c.split(';')[0];return data;
  }
  await call('admin','/login',{username:'pgqa-admin',password});
  for(const name of ['teacher','student']){
   const username='pgqa-'+name;
   await call('admin','/users',{username,name:'QA '+name,role:name,password},201);
   await call(name,'/login',{username,password});
  }
  if(process.argv.includes('--exam-surge')){
   await require('./exam-deadline-resilience.cjs')({app,store,call,password});
   return;
  }
  const f=await sampleCourses(call,store);
  const details=await call('teacher','/courses/'+f.python+'/progress?examScope=assessments&detailOnly=1&student='+f.student.id);
  assert.equal(details.selected.results.length,3);
  assert.equal(Number(details.exams.find(e=>e.id===f.mid.eid).average),80);
  const own=await call('student','/courses/'+f.python+'/my-progress?days=all');
  assert.equal(own.selected.id,f.student.id);
  assert.equal(own.selected.results.length,3);
  await call('student','/courses/'+f.python+'/progress',undefined,403);
  await call('teacher','/courses/'+f.hidden+'/progress',undefined,403);
  await call('teacher','/admin/operations',undefined,403);
  const league=await call('student','/courses/'+f.python+'/league');
  assert.equal(league.own.rank,1);
  const {rows:[counts]}=await owner.query('SELECT count(*)::int AS submitted, count(DISTINCT (exam_id,user_id))::int AS unique_attempts FROM '+schema+'.nova_exam_attempts WHERE submitted_at IS NOT NULL');
  assert.deepEqual(counts,{submitted:4,unique_attempts:4});
  console.log('PASS PostgreSQL '+server.version+': migrated as owner; restricted runtime; three roles; course, lesson, exams, report, league; row and permission checks.');
 }finally{
  try{if(app)await app.close();else if(store)await store.close();else if(runtimePool)await runtimePool.end()}finally{
   try{if(schemaCreated)await owner.query('DROP SCHEMA '+schema+' CASCADE');if(roleCreated)await owner.query('DROP ROLE '+runtime)}finally{await owner.end()}
  }
 }
})().catch(error=>{console.error(error);process.exitCode=1});
