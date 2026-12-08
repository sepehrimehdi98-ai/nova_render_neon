'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{randomBytes}=require('node:crypto');
const {snapshot,restore,keyConfigured}=require('../lib/platform/backup');
test('encrypted backups fail closed for invalid keys and tampering before database writes',async()=>{
 const prior=process.env.BACKUP_ENCRYPTION_KEY,folder=await fs.mkdtemp(path.join(os.tmpdir(),'nova-backup-safety-'));
 let writes=0;const q={postgres:false,all:async()=>[],run:async()=>{writes++},one:async()=>({n:0})};
 try{
  process.env.BACKUP_ENCRYPTION_KEY='invalid-key';assert.equal(keyConfigured(),false);await assert.rejects(snapshot(q,{directory:folder}));assert.deepEqual(await fs.readdir(folder),[]);
  const key=randomBytes(32).toString('base64');process.env.BACKUP_ENCRYPTION_KEY=key+'!';assert.equal(keyConfigured(),false);
  process.env.BACKUP_ENCRYPTION_KEY=key;const saved=await snapshot(q,{directory:folder}),file=path.join(folder,saved.filename),raw=await fs.readFile(file,'utf8'),envelope=JSON.parse(raw);
  assert.deepEqual(await fs.readdir(folder),[saved.filename]);assert.equal(raw.includes('nova_users'),false);
  const cipher=Buffer.from(envelope.data,'base64');cipher[0]^=1;await fs.writeFile(file,JSON.stringify({...envelope,data:cipher.toString('base64')}));await assert.rejects(restore(q,file));assert.equal(writes,0);
  await fs.writeFile(file,raw);process.env.BACKUP_ENCRYPTION_KEY=randomBytes(32).toString('base64');await assert.rejects(restore(q,file));assert.equal(writes,0);
  process.env.BACKUP_ENCRYPTION_KEY=key;await fs.writeFile(file,JSON.stringify({...envelope,iv:'AAAA'}));await assert.rejects(restore(q,file),/envelope/);assert.equal(writes,0);
 }finally{if(prior===undefined)delete process.env.BACKUP_ENCRYPTION_KEY;else process.env.BACKUP_ENCRYPTION_KEY=prior;await fs.rm(folder,{recursive:true,force:true});}
});
test('authenticated snapshots made before course leagues still restore',async()=>{
 const {createCipheriv,createDecipheriv}=require('node:crypto'),prior=process.env.BACKUP_ENCRYPTION_KEY,folder=await fs.mkdtemp(path.join(os.tmpdir(),'nova-old-snapshot-'));
 const key=randomBytes(32);process.env.BACKUP_ENCRYPTION_KEY=key.toString('base64');
 const q={postgres:false,all:async()=>[],run:async()=>{},one:async()=>({n:0})};
 try{
  const saved=await snapshot(q,{directory:folder}),file=path.join(folder,saved.filename),e=JSON.parse(await fs.readFile(file,'utf8'));
  const d=createDecipheriv('aes-256-gcm',key,Buffer.from(e.iv,'base64'));d.setAuthTag(Buffer.from(e.tag,'base64'));
  const payload=JSON.parse(Buffer.concat([d.update(Buffer.from(e.data,'base64')),d.final()]).toString());
  assert.ok(Object.hasOwn(payload.data,'nova_exam_league'));delete payload.data.nova_exam_league;
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv),data=Buffer.concat([c.update(JSON.stringify(payload)),c.final()]);
  await fs.writeFile(file,JSON.stringify({...e,iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),data:data.toString('base64')}));
  assert.equal((await restore(q,file)).restored,true);
 }finally{if(prior===undefined)delete process.env.BACKUP_ENCRYPTION_KEY;else process.env.BACKUP_ENCRYPTION_KEY=prior;await fs.rm(folder,{recursive:true,force:true})}
});
