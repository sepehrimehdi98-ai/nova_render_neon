import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyExerciseMode} from '../design/legacy-exercise.ts';

const paragraph={id:'t',kind:'text',body:'نورون‌ها پیام عصبی منتقل می‌کنند.'};
const doc={blocks:[paragraph],exercise:{prompt:'یک مثال مرتبط بنویسید.',starter:''}};
test('legacy multidisciplinary free response uses text without code evidence',()=>{
 for(const starter of [undefined,'','   '])assert.equal(legacyExerciseMode({...doc,exercise:{...doc.exercise,starter}}),'text');
});
test('legacy coding exercises preserve starter, explicit code blocks and grading on both teacher and student views',()=>{
 assert.equal(legacyExerciseMode({...doc,exercise:{...doc.exercise,starter:'print(42)'}}),'code');
 assert.equal(legacyExerciseMode({...doc,blocks:[paragraph,{kind:'code'}]}),'code');
 assert.equal(legacyExerciseMode({...doc,exercise:{...doc.exercise,gradingTests:[{stdin:'',stdout:'42'}]}}),'code');
 assert.equal(legacyExerciseMode({...doc,exercise:{...doc.exercise,autoGradingEnabled:true}}),'code');
});
test('explicit answer mode wins over inference; does not mutate document',()=>{
 const explicit={...doc,blocks:[{kind:'code'}],exercise:{...doc.exercise,answerMode:'text'}};
 const original=JSON.stringify(explicit);
 assert.equal(legacyExerciseMode(explicit),'text');
 assert.equal(legacyExerciseMode({...doc,exercise:{...doc.exercise,answerMode:'code'}}),'code');
 assert.equal(JSON.stringify(explicit),original);
});
