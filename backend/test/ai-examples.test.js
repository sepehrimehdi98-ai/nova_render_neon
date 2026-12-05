const test=require('node:test'),assert=require('node:assert/strict');const {verifyExamples}=require('../lib/platform/verify-examples');
test('AI examples require isolated execution and matching expected output',async()=>{
 const draft={answer:'```python\nprint(int(input())*2)\n```',examples:[{stdin:'7',stdout:'14'}]};
 const good=await verifyExamples(draft,async(code,stdin)=>{assert.match(code,/input/);assert.equal(stdin,'7');return {ok:true,stdout:'14\n',reason:'executed'}});assert.equal(good.accepted,true);
 assert.equal((await verifyExamples(draft,async()=>({ok:true,stdout:'wrong'}))).accepted,false);
 assert.equal((await verifyExamples(draft,async()=>({ok:false,reason:'timeout'}))).accepted,false);
 assert.equal((await verifyExamples(draft,async()=>{throw Error('No Docker')})).status,'execution_unavailable');
 assert.equal((await verifyExamples({answer:draft.answer},()=>{throw Error('must not run')})).status,'missing_example_contract');
 assert.equal((await verifyExamples({answer:'A conceptual explanation'},()=>{throw Error('must not run')})).status,'no_python_blocks');
});

test('educational examples distinguish absent isolation from execution failures',async()=>{
 const draft={answer:'```python\nprint(2)\n```',examples:[{stdin:'',stdout:'2'}]};
 for(const message of ['GRADER_NOT_CONFIGURED','GRADER_RUNTIME_UNAVAILABLE']){
  const runner=async()=>{throw Error(message)};
  assert.equal((await verifyExamples(draft,runner)).accepted,false);
  const result=await verifyExamples(draft,runner,{allowUnexecuted:true});
  assert.equal(result.accepted,true);assert.equal(result.status,'not_executed');assert.deepEqual(result.checks,[]);
 }
 assert.equal((await verifyExamples(draft,async()=>({ok:true,stdout:'wrong'}),{allowUnexecuted:true})).accepted,false);
 assert.equal((await verifyExamples(draft,async()=>({ok:false,reason:'timeout'}),{allowUnexecuted:true})).accepted,false);
 assert.equal((await verifyExamples(draft,async()=>{throw Error('unexpected')},{allowUnexecuted:true})).accepted,false);
 assert.equal((await verifyExamples({answer:draft.answer+'\n'+draft.answer,examples:[draft.examples[0],null]},async()=>{throw Error('GRADER_NOT_CONFIGURED')},{allowUnexecuted:true})).status,'invalid_example_contract');
 const oldImage=process.env.NOVA_GRADER_IMAGE;delete process.env.NOVA_GRADER_IMAGE;
 try{
  const noContract=await verifyExamples({answer:draft.answer},undefined,{allowUnexecuted:true});assert.equal(noContract.status,'not_executed');assert.equal(noContract.accepted,true);
  assert.equal((await verifyExamples({answer:draft.answer})).accepted,false);
  assert.equal((await verifyExamples({answer:draft.answer,examples:null},undefined,{allowUnexecuted:true})).accepted,false);
 }finally{if(oldImage===undefined)delete process.env.NOVA_GRADER_IMAGE;else process.env.NOVA_GRADER_IMAGE=oldImage}
 const two={answer:draft.answer+'\n'+draft.answer,examples:[...draft.examples,...draft.examples]};let calls=0;
 assert.equal((await verifyExamples(two,async()=>{if(++calls===1)return {ok:true,stdout:'wrong'};throw Error('GRADER_RUNTIME_UNAVAILABLE')},{allowUnexecuted:true})).accepted,false);
});
