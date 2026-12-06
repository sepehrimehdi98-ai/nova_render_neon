'use strict';
function publicVideo(value){
 if(typeof value!=='string')return '';
 try{const u=new URL(value.trim());if(u.protocol!=='https:'||u.hostname!=='cdn.cs50.net'||u.port||u.username||u.password||u.search||u.hash||!/^\/python\/20\d{2}\/x\/shorts\/([a-z_]+)\/\1-(?:360p|720p|1080p|4k)\.mp4$/.test(u.pathname))return '';return u.href}catch{return ''}
}
module.exports={publicVideo};
