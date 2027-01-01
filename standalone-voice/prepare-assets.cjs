'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
for(const name of ['nova-voice','fonts']){
 const src=path.resolve(__dirname,'../frontend/public',name),dest=path.resolve(__dirname,'public',name);
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.cpSync(src,dest,{recursive:true});
}
const voiceDir=path.resolve(__dirname,'public/nova-voice');
const script=path.join(voiceDir,'transcribe.js');
let source=fs.readFileSync(script,'utf8');
if(!source.includes('persian-0.5.tar.gz'))throw Error('Unexpected shared Vosk runtime: confirm model reference before deploying');
source=source.replaceAll('persian-0.5.tar.gz','persian-0.42.tar.gz');
fs.writeFileSync(script,source);
const model=path.join(voiceDir,'persian-0.42.tar.gz');
const result=spawnSync('python3',[path.join(__dirname,'prepare-persian-model.py'),model],{stdio:'inherit'});
if(result.status!==0||result.error||!fs.existsSync(model)||fs.statSync(model).size<40_000_000)throw Error('Required Persian speech model could not be installed; refuse broken deployment.');
fs.copyFileSync(path.join(__dirname,'voice-model-NOTICE.txt'),path.join(voiceDir,'voice-model-NOTICE.txt'));
fs.copyFileSync(path.join(__dirname,'voice-model-LICENSE.txt'),path.join(voiceDir,'voice-model-LICENSE.txt'));
