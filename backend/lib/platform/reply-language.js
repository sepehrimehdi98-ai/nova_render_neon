'use strict';
function validateReplyLanguage(value,input={}){
 const question=String(input.question||'');
 if(require('./response-style').responseStyle(question,input.purpose).language!=='Persian')return value;
 if(/Chinese|Japanese|Korean|Hindi|چینی|ژاپنی|کره‌ای|هندی/i.test(question))return value;
 let prose=[value.answer,...(value.operations||[]).flatMap(o=>[o.block?.title,o.block?.description,...(!['code'].includes(o.block?.kind)?[o.block?.body]:[])])].filter(x=>typeof x==='string').join('\n').replace(/```[\s\S]*?```|`[^`]*`|https?:\/\/\S+/g,'');
 // Structured citation markers are metadata, not English prose; citation validity is checked separately.
 for(const id of value.citations||[])if(typeof id==='string'&&/^(?:page:\d+|(?:doc|source|lesson):[a-zA-Z0-9:-]+)$/.test(id))prose=prose.split(id).join('');
 if(/[\u0900-\u097f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u.test(prose))throw Error('INVALID_AI_RESPONSE');
 // Catch observed translation debris such as Vietnamese fragments, while retaining requested names and quoted code.
 const requested=question.normalize('NFKC');
 for(const word of prose.normalize('NFKC').match(/\p{Script=Latin}[\p{Script=Latin}\p{M}]*/gu)||[])if(/[^\x00-\x7f]/.test(word)&&!requested.includes(word))throw Error('INVALID_AI_RESPONSE');
 if(/هیچ (?:واژه|کلمه) انگلیسی|بدون (?:واژه |کلمه )?انگلیسی|فقط فارسی|no English/i.test(question)&&/[A-Za-z]{2,}/.test(prose))throw Error('INVALID_AI_RESPONSE');
 return value;
}
module.exports={validateReplyLanguage};
