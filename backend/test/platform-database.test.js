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

test('showcase target switches without mutating original configuration and refuses ambiguity',()=>{
 const {databaseTarget}=require('../lib/database');
 const original='postgresql://runtime:private@ep-original-pooler.example.net/primary?sslmode=require';
 const showcase='postgresql://demo:another@ep-demo.example.net/showcase?sslmode=require&channel_binding=require';
 const env={DATABASE_URL:original,NOVA_SHOWCASE_DATABASE_URL:showcase};
 assert.equal(databaseTarget(env).url,original);
 assert.equal(databaseTarget({...env,NOVA_SHOWCASE_ACTIVE:'false'}).url,original);
 const active={...env,NOVA_SHOWCASE_ACTIVE:'true'};
 assert.equal(databaseTarget(active).url,showcase);
 assert.equal(databaseTarget(active).showcaseActive,true);
 assert.equal(active.DATABASE_URL,original);
 assert.equal(databaseTarget({...active,NOVA_SHOWCASE_ACTIVE:'false'}).url,original);
 for (const patch of [
  {NOVA_SHOWCASE_ACTIVE:'TRUE'},
  {DATABASE_URL:''},{NOVA_SHOWCASE_DATABASE_URL:''},
  {NOVA_SHOWCASE_DATABASE_URL:'not-a-uri'},
  {NOVA_SHOWCASE_DATABASE_URL:original},
  {NOVA_SHOWCASE_DATABASE_URL:'postgres://other:role@ep-original.example.net:5432/primary'},
  {NOVA_SHOWCASE_DATABASE_URL:'postgresql://demo:another@ep-demo.example.net/showcase?host=ep-original.example.net'},
  {NOVA_SHOWCASE_DATABASE_URL:'postgresql://demo@ep-demo.example.net/'},
  {NOVA_DEMO_MODE:'true'}
 ])assert.throws(()=>databaseTarget({...active,...patch}),e=>e.code==='SHOWCASE_DATABASE_REFUSED'&&!e.message.includes('private')&&!e.message.includes('another'));
});

test('active showcase pool verifies the synthetic seed before any real query or migration connection',async()=>{
 for(const marker of [null,{synthetic:false,dataset:'nova-showcase-v1'},{synthetic:true,dataset:'wrong'},{synthetic:true,dataset:'nova-showcase-v1'}]){
  const calls=[];
  const env={NODE_ENV:'production',DATABASE_URL:'postgresql://user:secret@original/primary',NOVA_SHOWCASE_DATABASE_URL:'postgresql://demo:secret@dedicated/showcase',NOVA_SHOWCASE_ACTIVE:'true'};
  const sandbox={module:{exports:{}},URL,console,process:{env},require(name){
   if(name==='./load-env')return {};
   if(name==='pg')return {Pool:class{
    constructor(options){this.options=options;calls.push(['pool',new URL(options.connectionString).hostname])}
    on(){}
    async query(sql){calls.push(sql);if(sql.includes('showcase.seed'))return {rows:marker?[{details_json:JSON.stringify(marker)}]:[]};return {rows:[{ok:true}]}}
    async connect(){calls.push('connect');return {}}
   }};
   throw Error(name)
  }};
  vm.runInNewContext(fs.readFileSync('lib/database.js','utf8'),sandbox);
  const pool=sandbox.module.exports.getPool(), valid=marker?.synthetic===true&&marker?.dataset==='nova-showcase-v1';
  if(valid){await pool.connect();await pool.query('SELECT 1');assert.equal(calls[2],'connect');assert.equal(calls[3],'SELECT 1');}
  else {await assert.rejects(pool.connect(),/marker could not be verified/);await assert.rejects(pool.query('SELECT 1'),/marker could not be verified/);assert.equal(calls.length,2);}
  assert.deepEqual(calls[0],['pool','dedicated']);assert.match(calls[1],/^SELECT d.details_json/);
  env.NOVA_SHOWCASE_ACTIVE='false';assert.throws(()=>sandbox.module.exports.getPool(),/restart the process/);
 }
});

test('active showcase blocks provided SQLite/test pool overrides before opening a database',async()=>{
 const names=['NOVA_SHOWCASE_ACTIVE','DATABASE_URL','NOVA_SHOWCASE_DATABASE_URL','NOVA_DEMO_MODE'];
 const saved=Object.fromEntries(names.map(k=>[k,process.env[k]]));
 Object.assign(process.env,{NOVA_SHOWCASE_ACTIVE:'true',DATABASE_URL:'postgresql://u:p@one/db',NOVA_SHOWCASE_DATABASE_URL:'postgresql://u:p@two/db',NOVA_DEMO_MODE:'false'});
 try{
  const {openStore}=require('../lib/platform/store');
  await assert.rejects(openStore({url:'',filename:':memory:'}),/overrides are forbidden/);
  const {start}=require('../product-server');
  await assert.rejects(start({port:0,origin:'http://127.0.0.1:3003',store:{postgres:false}}),/overrides.*forbidden/);
 }finally{for(const k of names)if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k]}
});
