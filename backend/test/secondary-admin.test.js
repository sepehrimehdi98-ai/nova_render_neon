'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{openStore}=require('../lib/platform/store'),{start}=require('../product-server');
test('secondary admin provisioning reauthenticates, isolates sessions and preserves ordinary user role restrictions',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function api(role,p,b,status=200){const r=await fetch(base+'/api/platform'+p,{method:b===undefined?'GET':'POST',headers:{cookie:cookies[role]||'',origin:'http://127.0.0.1:3003','content-type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)}),d=await r.json();assert.equal(r.status,status,p+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d}
 try{
  const password='Initial-admin-test-2026!',next='Second-admin-test-2026!';const {hashPassword}=require('../lib/passwords');await store.tx(async q=>q.run('UPDATE nova_users SET password_hash=? WHERE username=?',[await hashPassword(password),'local-admin']));
  for(const role of ['admin','teacher','student'])await api(role,'/login',{demoRole:role});const payload={username:'second-admin',name:'Second admin',password:next,currentPassword:password};
  await api('none','/admin/secondary-admins',payload,401);for(const r of ['teacher','student'])await api(r,'/admin/secondary-admins',payload,403);await api('admin','/admin/secondary-admins',undefined,405);await api('admin','/admin/secondary-admins',{...payload,currentPassword:''},400);await api('admin','/admin/secondary-admins',{...payload,currentPassword:'wrong'},401);
  const created=await api('admin','/admin/secondary-admins',payload,201);assert.equal(created.role,'admin');assert.equal(created.password_hash,undefined);await api('admin','/admin/secondary-admins',payload,409);await api('second','/login',{username:payload.username,password:next});
  const [first,second]=await Promise.all([api('admin','/me'),api('second','/me')]);assert.notEqual(first.user.id,second.user.id);assert.equal(second.user.role,'admin');await api('second','/users');await api('admin','/users',{username:'illegal-admin',name:'No',role:'admin',password:next},400);
  await api('second','/logout',{});await api('second','/me',undefined,401);await api('admin','/me');for(let i=0;i<2;i++)await api('admin','/admin/secondary-admins',{...payload,currentPassword:'wrong'},401);await api('admin','/admin/secondary-admins',payload,429);assert.equal(Number((await store.tx(q=>q.one("SELECT COUNT(*) AS n FROM nova_audit WHERE action='account.secondary-admin-created'"))).n),1);
 }finally{await app.close()}
});
