const test=require('node:test'),assert=require('node:assert/strict');
const NOW=Date.parse('2026-12-31T12:00:00Z');
const iso=(delta)=>new Date(NOW+delta).toISOString();
const open={id:'open',opens_at:iso(-60000),closes_at:iso(60000)};
test('student exam status and released scores distinguish zero, hidden, missed and invalid time',async()=>{
 const {examStage,releasedScore,sortStudentExams}=await import('../frontend/design/student/student-exam-status.ts');
 assert.equal(examStage(open,NOW),'available');assert.equal(examStage({...open,opens_at:iso(60000),closes_at:iso(120000)},NOW),'upcoming');
 assert.equal(examStage({...open,closes_at:iso(0)},NOW),'missed');assert.equal(examStage({...open,opens_at:'invalid'},NOW),'unavailable');
 assert.equal(examStage({...open,attempt_id:'id',deadline:iso(60000)},NOW),'in-progress');assert.equal(examStage({...open,attempt_id:'id',deadline:iso(0)},NOW),'ending');
 assert.equal(releasedScore({...open,score:75}),null);assert.equal(releasedScore({...open,submitted_at:iso(-1),score:0,showResults:1}),0);
 for(const val of [null,undefined,'',false,[],NaN,101,-1])assert.equal(releasedScore({...open,submitted_at:iso(-1),score:val,showResults:1}),null);
 for(const val of [0,'0',false])assert.equal(examStage({...open,submitted_at:iso(-1),score:90,showResults:val},NOW),'pending-result');
 assert.equal(examStage({...open,submitted_at:iso(-1),score:0},NOW),'submitted');
 const input=[{...open,id:'old',submitted_at:iso(-2000),score:90},{...open,id:'up',opens_at:iso(60000),closes_at:iso(120000)},open,{...open,id:'new',submitted_at:iso(-1000),score:70},{...open,id:'active',attempt_id:'x',deadline:iso(6000)},{...open,id:'missed',closes_at:iso(0)}];
 assert.deepEqual(sortStudentExams(input,NOW).map(x=>x.id),['active','open','up','new','old','missed']);assert.equal(input[0].id,'old');
});
