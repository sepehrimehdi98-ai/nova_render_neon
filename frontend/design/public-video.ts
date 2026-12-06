export function publicVideo(value:unknown):string{
 if(typeof value!=='string')return '';
 try{const u=new URL(value.trim());if(u.protocol!=='https:'||u.hostname!=='cdn.cs50.net'||u.port||u.username||u.password||u.search||u.hash||!/^\/python\/20\d{2}\/x\/shorts\/([a-z_]+)\/\1-(?:360p|720p|1080p|4k)\.mp4$/.test(u.pathname))return '';return u.href}catch{return ''}
}
export function publicVideoPage(value:unknown):string{const url=publicVideo(value);if(!url)return '';const slug=new URL(url).pathname.split('/')[5];return 'https://cs50.harvard.edu/python/shorts/'+slug+'/'}
