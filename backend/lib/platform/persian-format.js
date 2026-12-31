'use strict';
function polishPersianAnswer(answer,question=''){
 const text=String(answer||'');
 if(require('./chat-input').responseLanguage(question)!=='Persian'||/نقل.?قول|عین متن|عبارت دقیق|زبان عربی|متن عربی|آیه|quote verbatim|Arabic/i.test(question))return text;
 return text.split(/(```[\s\S]*?```|`[^`]*`|https?:\/\/\S+|«[^»]+»)/g).map((part,i)=>i%2?part:part.replace(/[يى]/g,'ی').replace(/ك/g,'ک')).join('');
}
module.exports={polishPersianAnswer};
