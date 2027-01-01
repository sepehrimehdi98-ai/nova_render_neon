'use strict';
// A deliberately limited parser for positive scalar quantities in educational
// speech. Not a general Persian number parser, and never an inference engine.
const small={صفر:0,یک:1,یه:1,دو:2,سه:3,چهار:4,پنج:5,شش:6,شیش:6,هفت:7,هشت:8,نه:9,ده:10,یازده:11,دوازده:12,سیزده:13,چهارده:14,پانزده:15,شانزده:16,هفده:17,هجده:18,نوزده:19,بیست:20,سی:30,چهل:40,پنجاه:50,شصت:60,هفتاد:70,هشتاد:80,نود:90,صد:100,یکصد:100,دویست:200,سیصد:300,چهارصد:400,پانصد:500,ششصد:600,هفتصد:700,هشتصد:800,نهصد:900};
const word=Object.keys(small).sort((a,b)=>b.length-a.length).join('|');
const whole=`(?:${word})(?:\\s+و\\s+(?:${word})){0,2}`;
const fractional=`(?:${word})(?:\\s+(?:${word})){0,2}`;
const number=`(?:[0-9]+(?:\\.[0-9]+)?|${whole}(?:\\s+ممیز\\s+${fractional})?)`;
function text(s){return String(s).normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/٫/g,'.');}
function integer(s){const parts=s.split(/\s+و\s+/),values=parts.map(p=>small[p]);if(values.some(n=>n===undefined))return null;if(values.length===1)return values[0];let prev=1000,sum=0;for(let i=0;i<values.length;i++){const n=values[i];if(n<=0||n>=prev||i<values.length-1&&n<20)return null;const rank=n>=100?100:n>=10?10:1;if(i&&rank>=(prev>=100?100:prev>=10?10:1))return null;sum+=n;prev=n;}return sum<=999?sum:null;}
function parse(s){if(/^\d+(?:\.\d+)?$/.test(s)){const n=Number(s);return Number.isFinite(n)&&n>=0&&n<=1e6?n:null;}const parts=s.split(/\s+ممیز\s+/);if(parts.length>2)return null;const n=integer(parts[0]);if(n===null)return null;if(parts.length===1)return n;const digits=parts[1].split(/\s+/).map(w=>small[w]);if(digits.some(d=>d===undefined||d>9)||digits.length>3)return null;return n+Number('0.'+digits.join(''));}
// All quantities must be explicitly bound to the exact approved units, one of
// each. Reject extra numeric content, negatives, malformed spoken sequences,
// unsupported compound units, and multiple values. The user can then clarify.
function quantities(question,units){const raw=text(question);if(/[-−–+]|(?:^|\s)(?:منفی|مثبت|حدود|تقریبا|تقریباً)(?:\s|$)/u.test(raw))return null;const hits=[];for(const [id,unit] of Object.entries(units)){const re=new RegExp(`(?<![\\p{L}\\p{N}\\p{M}\\u200c])(${number})\\s*(${unit})(?![\\p{L}\\p{N}\\p{M}\\u200c])`,'gu');const all=[...raw.matchAll(re)];if(all.length!==1)return null;const m=all[0],value=parse(m[1]);if(value===null)return null;hits.push({id,value,start:m.index,end:m.index+m[0].length});}
 let remaining=raw;for(const h of [...hits].sort((a,b)=>b.start-a.start))remaining=remaining.slice(0,h.start)+' '.repeat(h.end-h.start)+remaining.slice(h.end);
 // The article «یک جسم/مدار/مقاومت» does not encode a measured quantity.
 remaining=remaining.replace(/(?<![\p{L}\p{N}])(?:یک|یه)\s+(?:جسم|مدار|مقاومت|سیم)(?![\p{L}\p{N}])/gu,' ');
 if(new RegExp(`(?<![\\p{L}\\p{N}\\p{M}\\u200c])(?:${number})(?![\\p{L}\\p{N}\\p{M}\\u200c])`,'u').test(remaining)||/\d|ممیز/u.test(remaining))return null;
 // A leftover unit is ambiguous (e.g. another unparsed value or a bad unit).
 for(const unit of Object.values(units))if(new RegExp(`(?<![\\p{L}\\p{N}])(?:${unit})(?![\\p{L}\\p{N}])`,'u').test(remaining))return null;
 return Object.fromEntries(hits.map(h=>[h.id,h.value]));}
module.exports={quantities,parse};
