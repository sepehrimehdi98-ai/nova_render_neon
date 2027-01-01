'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {followKind,previousSubject}=require('./server/conversation-context.cjs');
const {localAnswer}=require('./server/local-answer.cjs');
const {preferSpokenVocabulary}=require('./server/spoken-vocabulary.cjs');
const {retrieve}=require('./server/knowledge.cjs');
const hist=[
 {role:'user',content:'تبخیر چیست؟ در یک جمله کوتاه بگو.'},
 {role:'assistant',content:'تبخیر تبدیل مایع به بخار از سطح مایع است.'},
 {role:'user',content:'برای همین موضوع یک مثال ساده از زندگی روزمره بزن. فقط یک جمله.'},
 {role:'assistant',content:'آب درون کاسه بر اثر تبخیر کمتر می‌شود.'}
];
const question='یک مثال دیگر و متفاوت بزن. فقط یک جمله کوتاه.';
const opts={voice:true,language:'Persian',educational:true,question:'برای همین موضوع یک مثال ساده بزن.'};
const bad='آب داخل کاسه روی میز کم‌کم می‌شود چون مولکول‌های آب از سطح به هوا می‌روند.';
test('actual live follow-up retains the underlying evaporation subject',()=>{assert.equal(followKind(question),'bare');assert.match(previousSubject(hist),/تبخیر/);assert.equal(retrieve(question,hist)[0]?.id,'phase-change');});
test('local fallback gives a distinct reviewed example for the actual phrasing',()=>{const r=localAnswer(question,hist,true);assert.match(r?.text||'',/لباس/);assert.doesNotMatch(r?.text||'',/کاسه|بشقاب/);});
test('short formatting instruction alone never invents a subject',()=>{assert.equal(followKind('فقط یک جمله کوتاه.'),'new');assert.equal(localAnswer('یک مثال دیگر و متفاوت بزن. فقط یک جمله کوتاه.',[],true),null);});
test('new explicit unrelated concept remains new',()=>{assert.equal(followKind('قانون اهم چیست؟ فقط یک جمله کوتاه.'),'new');assert.equal(retrieve('قانون اهم چیست؟ فقط یک جمله کوتاه.',hist)[0]?.id,'ohm');});
test('live observed water predicate corrected without changing scientific meaning',()=>assert.equal(preferSpokenVocabulary(bad,opts),'آب داخل کاسه روی میز کم‌کم کمتر می‌شود چون مولکول‌های آب از سطح به هوا می‌روند.'));
test('valid gradual change, quoted material, translation and written responses unchanged',()=>{for(const t of ['آب کم‌کم می‌شود بخار.','آب کم‌کم کمتر می‌شود چون مولکول‌های آب از سطح به هوا می‌روند.','نمک کم‌کم می‌شود چون مولکول‌های آب از سطح به هوا می‌روند.','«'+bad+'»'])assert.equal(preferSpokenVocabulary(t,opts),t);assert.equal(preferSpokenVocabulary(bad,{...opts,voice:false}),bad);assert.equal(preferSpokenVocabulary(bad,{...opts,question:'این جمله را ترجمه کن'}),bad);});
test('bare example without formatting and English follow-up remain supported',()=>{assert.equal(followKind('مثال بزن'),'bare');assert.equal(followKind('another example'),'bare');});

test('live weather phrase fixes missing ezafe without changing the scientific claim',()=>{
 const input='در هوا گرم‌تر، تبخیر آب سریع‌تر می‌شود.';
 const ctx={...opts,question:'اگر هوا گرم‌تر باشد، تبخیر آب چه تغییری می‌کند؟'};
 assert.equal(preferSpokenVocabulary(input,ctx),'در هوای گرم‌تر، تبخیر آب سریع‌تر می‌شود.');
 assert.equal(preferSpokenVocabulary('در هوای گرم‌تر، تبخیر آب سریع‌تر می‌شود.',ctx),'در هوای گرم‌تر، تبخیر آب سریع‌تر می‌شود.');
 assert.equal(preferSpokenVocabulary('در هوا گرم‌تر شود و باد بوزد.',ctx),'در هوا گرم‌تر شود و باد بوزد.');
 assert.equal(preferSpokenVocabulary(input,{...ctx,voice:false}),input);
 assert.equal(preferSpokenVocabulary(input,{...ctx,question:'این جمله را ترجمه کن'}),input);
});
