import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifiedJobAnswer,mergePolledAnswer} from '../design/assistant-job-result.ts';
const input_json=JSON.stringify({question:'سؤال',threadId:'t1'}),result_json=JSON.stringify({answer:'پاسخ',verification:'model-reviewed'}),job={id:'j1',status:'completed',input_json,result_json};
test('only an authorized committed job in this thread is displayed',()=>{
 assert.equal(verifiedJobAnswer(job,'j1','t1').result.answer,'پاسخ');
 for(const bad of [{...job,status:'running'},{...job,status:'blocked'},{...job,result_json:'{"answer":"unreviewed","verification":"withheld"}'},{...job,result_json:'bad'}])assert.equal(verifiedJobAnswer(bad,'j1','t1'),null);
 assert.equal(verifiedJobAnswer(job,'j1','t2'),null);
});
test('response appears once, directly after its user turn; other messages retained',()=>{
 const previous=[{role:'user',jobId:'j1',text:'سؤال'},{role:'user',jobId:'j2',text:'other'}],result={answer:'پاسخ'};
 const next=mergePolledAnswer(previous,'j1','سؤال',result,r=>r.answer);
 assert.equal(next.map(m=>m.text).join('|'),'سؤال|پاسخ|other');
 assert.deepEqual(mergePolledAnswer(next,'j1','سؤال',result,r=>r.answer),next);
});
