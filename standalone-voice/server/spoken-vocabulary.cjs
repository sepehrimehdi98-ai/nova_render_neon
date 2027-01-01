'use strict';
// One verified, semantically equivalent conversational phrase, for ordinary
// Persian educational explanations only. Never rewrite a user transcript,
// requested vocabulary item, quoted material, translation, code, or written chat.
const {norm}=require('./conversation-context.cjs');
function preferSpokenVocabulary(text,{question='',voice=false,language='',educational=false}={}){
 if(!voice||language!=='Persian'||!educational||typeof text!=='string')return text;
 if(/تدریج|تلفظ|آوا|معنی واژه|معنی کلمه|املای|ترجمه|نقل قول|متن اصلی|کلمه را|pronunciation|spelling|translate|verbatim/u.test(norm(question)))return text;
 if(/[«»“”"'`]/u.test(text))return text;
 return text.replace(/(?<![\p{L}\p{M}\p{N}\u200c])به[ \u200c]+تدریج(?![\p{L}\p{M}\p{N}\u200c])/gu,'کم‌کم');
}
module.exports={preferSpokenVocabulary};
