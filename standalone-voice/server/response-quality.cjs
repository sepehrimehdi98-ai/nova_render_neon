'use strict';
// Conservative orthographic screening for Persian spoken science replies.
// This does NOT establish factual correctness; complete sentences are streamed
// as soon as checked, retaining normal code/English learning paths.
const persian=/[\u0600-\u06ff]/u;
const disallowedScript=/[\u0590-\u05ff\u0400-\u04ff\u3040-\u30ff\u4e00-\u9fff]/u;
const mixedWord=/[\p{L}\p{M}]+/gu;
function assertPersianSentence(text){
 if(disallowedScript.test(text))throw Object.assign(Error('Foreign-script artifact'),{quality:true});
 for(const word of text.match(mixedWord)||[]){
  if(!persian.test(word)||!/[A-Za-z]/.test(word))continue;
  // Common scientific abbreviations may attach a Persian suffix (e.g. ATPها).
  if(/^(?:ATP|ADP|DNA|RNA|PCR|pH|CO|Na|Ca|[A-Z]{2,6})[\u0600-\u06ff\p{M}]+$/u.test(word))continue;
  throw Object.assign(Error('Mixed-script word'),{quality:true});
 }
}
function createQualityGate(enabled,emit,validate){
 let buffer='';
 function checked(chunk){if(!chunk)return;if(enabled)assertPersianSentence(chunk);const issue=validate?.(chunk);if(issue)throw Object.assign(Error('Scientific consistency check failed'),{quality:true,scientific:true});emit(chunk);}
 return {
  push(text){if(!enabled&&!validate){emit(text);return;}buffer+=text;let i;
   // Check complete sentence/line units before display or speech.
   while((i=buffer.search(/[.!؟!?؛](?=\s)|\n/u))>=0){let end=i+1;while(end<buffer.length&&/\s/u.test(buffer[end]))end++;checked(buffer.slice(0,end));buffer=buffer.slice(end);}
   if(buffer.length>1400)throw Object.assign(Error('Unpunctuated speech response'),{quality:true});
  },
  finish(){if(buffer){checked(buffer);buffer='';}}
 };
}
module.exports={assertPersianSentence,createQualityGate};
