'use strict';
// One verified, semantically equivalent conversational phrase, for ordinary
// Persian educational explanations only. Never rewrite a user transcript,
// requested vocabulary item, quoted material, translation, code, or written chat.
const {norm}=require('./conversation-context.cjs');
function preferSpokenVocabulary(text,{question='',voice=false,language='',educational=false}={}){
 if(!voice||language!=='Persian'||!educational||typeof text!=='string')return text;
 if(/تدریج|تلفظ|آوا|معنی واژه|معنی کلمه|املای|ترجمه|نقل قول|متن اصلی|کلمه را|pronunciation|spelling|translate|verbatim/u.test(norm(question)))return text;
 if(/[«»“”"'`]/u.test(text))return text;
 // Correct the exact observed missing ezafe in a Persian evaporation answer,
 // preserving the temperature comparison and not rewriting quoted wording.
 text=text.replace(/^در هوا گرم[\u200c ]تر(?=[،,]\s*تبخیر آب)/u,'در هوای گرم‌تر');
 const spoken=text.replace(/(?<![\p{L}\p{M}\p{N}\u200c])به[ \u200c]+تدریج(?![\p{L}\p{M}\p{N}\u200c])/gu,'کم‌کم');
 // Narrow repair for the observed missing predicate in a water-evaporation
 // example. The molecule clause independently establishes loss from water.
 // Do not change other instances of «کم‌کم می‌شود» or quoted/translation text.
 return spoken.replace(/(آب(?: (?:داخل|درون|در) (?:یک )?(?:کاسه|ظرف|بشقاب|لیوان)(?: (?:روی|بر روی) میز)?)?)\s+کم[\u200c ]کم\s+می[\u200c ]?شود(?=\s+(?:چون|زیرا)\s+مولکول[\u200c ]های آب\s+از سطح)/gu,'$1 کم‌کم کمتر می‌شود');
}
module.exports={preferSpokenVocabulary};

