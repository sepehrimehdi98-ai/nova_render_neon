#!/usr/bin/env node
'use strict';
// CPU-only, no dependencies or provider secrets. Catch fixture/parser errors
// before package install, build, browser launch or external GPU authentication.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const args=process.argv.slice(2),required=args.filter(a=>a.startsWith('--require-command=')).map(a=>a.slice(18)),scopes=args.filter(a=>!a.startsWith('--'));
if(!scopes.length){console.error('Usage: node scripts/ci-preflight.cjs <scope...> [--require-command=ffmpeg]');process.exit(2);}
const output={node:process.version,platform:process.platform,arch:process.arch,scopes,checked:0,commands:{},failures:[]};
const ignored=new Set(['node_modules','.git','dist','build','coverage','wave-test-screens','ci-diagnostics','public','vendor','assets']);
function check(file){
 const r=spawnSync(process.execPath,['--check',file],{encoding:'utf8',timeout:15000});
 output.checked++;
 if(r.status!==0)output.failures.push({file,kind:'syntax',message:String(r.stderr||r.error||'node --check failed').trim().slice(0,2000)});
}
function visit(dir){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  if(e.isSymbolicLink()||ignored.has(e.name))continue;
  const f=path.join(dir,e.name);
  if(e.isDirectory())visit(f);
  else if(/\.(?:mjs|cjs|js)$/.test(e.name))check(f);
  else if(e.name==='package.json'||e.name==='package-lock.json'){try{JSON.parse(fs.readFileSync(f,'utf8'));}catch(err){output.failures.push({file:f,kind:'manifest',message:err.message});}}
 }
}
for(const scope of scopes){
 if(!fs.existsSync(scope)){output.failures.push({file:scope,kind:'missing_scope'});continue;}
 if(fs.statSync(scope).isDirectory())visit(scope);else check(scope);
}
for(const cmd of required){
 if(!/^[a-zA-Z0-9_-]+$/.test(cmd)){output.failures.push({command:cmd,kind:'invalid_command'});continue;}
 const r=spawnSync(cmd,[cmd==='ffmpeg'?'-version':'--version'],{encoding:'utf8',timeout:15000});
 if(r.status!==0)output.failures.push({command:cmd,kind:'missing_dependency',message:String(r.error||r.stderr||'command failed').trim().slice(0,1000)});
 else output.commands[cmd]=String(r.stdout||r.stderr||'available').split('\n')[0].slice(0,300);
}
if(output.checked===0)output.failures.push({kind:'no_checks'});
console.log(JSON.stringify(output,null,2));
if(output.failures.length){console.error('CI preflight failed. Fix the specific file/dependency before rerunning.');process.exitCode=1;}
