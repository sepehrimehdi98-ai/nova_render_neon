const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('database pool is bounded per process and rejects invalid resource configuration',()=>{
 function config(value){let options;const sandbox={module:{exports:{}},URL,console,process:{env:{DATABASE_URL:'postgresql://test:test@localhost/test',DATABASE_POOL_MAX:value}},require(name){if(name==='./load-env')return {};if(name==='pg')return {Pool:class{constructor(o){options=o}on(){}}};throw Error(name)}};vm.runInNewContext(fs.readFileSync('lib/database.js','utf8'),sandbox);sandbox.module.exports.getPool();return options;}
 assert.equal(config(undefined).max,5);assert.equal(config('2').max,2);assert.equal(config('2').lock_timeout,5000);
 for(const v of ['0','51','NaN','1.5'])assert.throws(()=>config(v),/DATABASE_POOL_MAX/);
});
test('PostgreSQL schema initialization commits atomically or rolls back and releases connection',async()=>{
 const {openStore}=require('../lib/platform/store');
 for(const fail of [false,true]){const events=[];const client={async query(sql){events.push(sql);if(fail&&sql.includes('CREATE TABLE'))throw Error('schema failure')},release(){events.push('release')}};const pool={async connect(){return client},async end(){}};
 if(fail)await assert.rejects(openStore({url:'postgresql://test',pool}),/schema failure/);else await (await openStore({url:'postgresql://test',pool})).close();
 assert.equal(events[0],'BEGIN');assert.match(events[1],/pg_advisory_xact_lock/);assert.equal(events.at(-2),fail?'ROLLBACK':'COMMIT');assert.equal(events.at(-1),'release');}
});
test('production database TLS verifies certificates and cannot be weakened by URL parameters',()=>{
 function config(env){let options;const sandbox={module:{exports:{}},URL,console,process:{env:{NODE_ENV:'production',DATABASE_URL:'postgresql://test:test@localhost/test?sslmode=no-verify&ssl=false',...env}},require(name){if(name==='./load-env')return {};if(name==='pg')return {Pool:class{constructor(o){options=o}on(){}}};throw Error(name)}};vm.runInNewContext(fs.readFileSync('lib/database.js','utf8'),sandbox);sandbox.module.exports.getPool();return options;}
 assert.throws(()=>config({DATABASE_SSL:'disable'}),/forbidden in production/);
 for(const mode of ['require','verify-full']){const c=config({DATABASE_SSL:mode});assert.equal(c.ssl.rejectUnauthorized,true);assert.equal(new URL(c.connectionString).search,'');}
 assert.equal(config({DATABASE_CA_CERT:'test-ca'}).ssl.ca,'test-ca');
});

test('web schema migration is opt-out for PostgreSQL, but local SQLite still initializes',()=>{
 const {autoMigrateAtStartup}=require('../lib/platform/database-access');
 assert.equal(autoMigrateAtStartup({}),true);
 assert.equal(autoMigrateAtStartup({NOVA_DATABASE_AUTO_MIGRATE:'false'}),true);
 assert.equal(autoMigrateAtStartup({DATABASE_URL:'configured'}),true);
 assert.equal(autoMigrateAtStartup({DATABASE_URL:'configured',NOVA_DATABASE_AUTO_MIGRATE:'false'}),false);
 assert.throws(()=>autoMigrateAtStartup({NOVA_DATABASE_AUTO_MIGRATE:'unknown'}),/must be true or false/);
});

test('read-only database diagnostics distinguish missing tables, DML and broad role permissions',async()=>{
 const {inspectDatabaseAccess}=require('../lib/platform/database-access');
 const role={superuser:false,createRole:false,createDatabase:false,bypassRls:false,createSchema:false,createInSchema:false,useSchema:true};
 const base={name:'nova_courses',ownerMember:false,rls:false,read:true,insert:true,update:true,delete:true,truncate:false};
 const expect=['nova_courses','nova_enrollments'];
 const fixture=(overrides={},rows=[base,{...base,name:'nova_enrollments'}])=>{
  let calls=0;
  return {async query(sql,values){
   assert.match(sql.trim(),/^SELECT\b/); calls++;
   if(calls===1){assert.equal(values,undefined);return {rows:[{...role,...overrides}]};}
   assert.equal(calls,2);assert.deepEqual(values,[expect]);return {rows};
  }};
 };
 assert.equal((await inspectDatabaseAccess(fixture(),expect)).leastPrivilegeReady,true);
 const report=await inspectDatabaseAccess(fixture({createInSchema:true},[{...base,ownerMember:true,rls:true,update:false}]),expect);
 assert.equal(report.leastPrivilegeReady,false);
 assert.deepEqual(report.missingTables,['nova_enrollments']);
 assert.deepEqual(report.missingDml,[{table:'nova_courses',operations:['update']}]);
 assert.deepEqual(report.broadTables,['nova_courses']);
 assert.deepEqual(report.rlsTables,['nova_courses']);
 for(const extra of [{truncate:true},{ownerMember:true}])assert.equal((await inspectDatabaseAccess(fixture({},[{...base,...extra},{...base,name:'nova_enrollments'}]),expect)).leastPrivilegeReady,false);
});
