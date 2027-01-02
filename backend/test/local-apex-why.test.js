'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {localReason}=require('../lib/platform/local-reasoner');
test('specific Persian apex why questions answer using reviewed reference and preserve the course-only boundary',()=>{
 const ok=['چرا در بالاترین نقطه پرتابه شتاب صفر نیست؟','چرا در اوج پرتاب عمودی شتاب صفر نیست؟','چرا شتاب در بالاترین نقطه پرتابه صفر نیست؟','چرا در بالاترین نقطه پرتابه شتاب صفر است؟'];
 for(const question of ok){const result=localReason({question,allowPublic:true});assert.equal(result.basis,'sources',question);assert.match(result.answer,/گرانش همچنان برقرار است/);assert.match(result.answer,/مقاومت هوا/);assert.equal(result.sources[0].id,'public-reference:projectile');assert.equal(localReason({question,allowPublic:false}).basis,'no_matching_source')}
});
test('specific apex explanation does not guess at additional forces or drag',()=>{
 for(const question of ['چرا در بالاترین نقطه پرتابه شتاب صفر نیست و مقاومت هوا زیاد است؟','چرا در اوج پرتابه شتاب صفر نیست و موتور روشن است؟'])assert.equal(localReason({question,allowPublic:true}).basis,'no_matching_source',question);
});
