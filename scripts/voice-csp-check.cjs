/* Exercise the exact production CSP, with no production database access. */
const {startPortal}=require('./portal-server.cjs'),{spawn}=require('node:child_process');
process.env.NODE_ENV='production';const server=startPortal({role:'teacher',root:require('node:path').resolve(__dirname,'../portals/teacher/dist'),port:0,upstream:'https://example.invalid'});
server.on('listening',()=>{const child=spawn(process.execPath,[require('node:path').resolve(__dirname,'voice-dictation-production-check.cjs')],{env:{...process.env,NOVA_VOICE_TEST_URL:'http://127.0.0.1:'+server.address().port},stdio:'inherit'});child.on('exit',code=>{server.close();process.exitCode=code||0})});
