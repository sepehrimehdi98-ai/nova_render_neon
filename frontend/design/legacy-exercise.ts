import type {Row} from '../src/live/api';
/** Only synthesized legacy exercises are inferred. Explicit blocks retain their author-selected mode. */
export function legacyExerciseMode(doc:Row):'text'|'code'{
 const e=doc.exercise||{};
 if(e.answerMode==='text'||e.answerMode==='code')return e.answerMode;
 return (typeof e.starter==='string'&&e.starter.trim().length>0)||e.autoGradingEnabled===true||(Array.isArray(e.gradingTests)&&e.gradingTests.length>0)||doc.blocks.some((b:Row)=>b.kind==='code')?'code':'text';
}
