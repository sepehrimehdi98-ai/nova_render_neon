const test=require('node:test'),assert=require('node:assert/strict');
const {studioVideoFields}=require('../frontend/design/studio-video.ts');
test('video replacement removes stale sources in both preview and save payloads',()=>{
 const file='/api/platform/files/12345678-1234-1234-1234-123456789abc';
 const old={sourceUrl:file,embedUrl:'https://kavimo.com/old',mediaId:'OLDVIDEO0001'};
 const replacement='https://kavimo.com/new';
 const embed={...old,...studioVideoFields({source:replacement,original:old},replacement)};
 assert.equal(embed.sourceUrl,undefined);assert.equal(embed.mediaId,undefined);assert.equal(embed.embedUrl,replacement);
 const uploaded={...embed,...studioVideoFields({source:file,original:embed},'')};
 assert.equal(uploaded.sourceUrl,file);assert.equal(uploaded.embedUrl,undefined);assert.equal(uploaded.mediaId,undefined);
 assert.equal(studioVideoFields({source:'',requiresUrl:true,original:old},'').pendingMedia,true);
 assert.equal(studioVideoFields({source:'',original:{mediaId:'OLDVIDEO0001'}},'').mediaId,'OLDVIDEO0001');
 assert.equal(studioVideoFields({source:'https://invalid.example/video'},'').pendingMedia,true);
});
test('official public MP4 URLs use native video fields and expose the canonical source page',()=>{
 const {publicVideo,publicVideoPage}=require('../frontend/design/public-video.ts'),backend=require('../backend/lib/platform/public-video'),url='https://cdn.cs50.net/python/2023/x/shorts/variables/variables-360p.mp4';
 assert.equal(publicVideoPage(url),'https://cs50.harvard.edu/python/shorts/variables/');const fields=studioVideoFields({source:url,original:{mediaId:'OLDVIDEO0001'}},url);assert.equal(fields.sourceUrl,url);assert.equal(fields.embedUrl,undefined);assert.equal(fields.mediaId,undefined);for(const input of [url,url+'?x=1',url.replace('https:','http:'),url.replace('cdn.cs50.net','evil.example')])assert.equal(publicVideo(input),backend.publicVideo(input));assert.equal(publicVideoPage('https://evil.example/video.mp4'),'');
});
