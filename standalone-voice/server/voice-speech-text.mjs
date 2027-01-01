const digits=['صفر','یک','دو','سه','چهار','پنج','شش','هفت','هشت','نه'];
const teens=['ده','یازده','دوازده','سیزده','چهارده','پانزده','شانزده','هفده','هجده','نوزده'],tens=['','','بیست','سی','چهل','پنجاه','شصت','هفتاد','هشتاد','نود'],hundreds=['','صد','دویست','سیصد','چهارصد','پانصد','ششصد','هفتصد','هشتصد','نهصد'];
function number(n){
 if(!Number.isSafeInteger(n)||n>999999999)return String(n).split('').map(x=>digits[+x]||x).join(' ');
 if(n<10)return digits[n];if(n<20)return teens[n-10];
 if(n<100)return tens[Math.floor(n/10)]+(n%10?' و '+number(n%10):'');
 if(n<1000)return hundreds[Math.floor(n/100)]+(n%100?' و '+number(n%100):'');
 const unit=n>=1000000?1000000:1000,label=unit===1000000?'میلیون':'هزار';return number(Math.floor(n/unit))+' '+label+(n%unit?' و '+number(n%unit):'');
}
function speechText(value){
 if(typeof value!=='string'||value.trim().length<1||value.length>900)throw Error('SPEECH_TEXT_INVALID');
 const superDigits={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+'};
 let text=value.replace(/−/g,'-').replace(/(?<=[0-9۰-۹٠-٩])\s*(km\s*\/\s*h|mol\s*\/\s*L|mg\s*\/\s*L|g\s*\/\s*L|kg\s*\/\s*m(?:³|\^3|3))(?![A-Za-z0-9])/g,m=>{const u=m.trim().replace(/\s+/g,'');return ' '+({'km/h':'کیلومتر بر ساعت','mol/L':'مول بر لیتر','mg/L':'میلی گرم بر لیتر','g/L':'گرم بر لیتر','kg/m³':'کیلوگرم بر متر مکعب','kg/m^3':'کیلوگرم بر متر مکعب','kg/m3':'کیلوگرم بر متر مکعب'}[u]||u)+' ';}).replace(/m\s*\/\s*s(?:²|\^2|2)(?![A-Za-z0-9])/gi,' متر بر مجذور ثانیه ').replace(/m\s*\/\s*s(?![A-Za-z0-9])/gi,' متر بر ثانیه ').replace(/(?<=[0-9۰-۹٠-٩])\s*(kg|cm|mm|Hz|kHz|MHz|°C|N|V|A|J|W|Pa|Ω)(?![A-Za-z0-9])/g,m=>{const u=m.trim();return ' '+({kg:'کیلوگرم',cm:'سانتی متر',mm:'میلی متر',Hz:'هرتز',kHz:'کیلوهرتز',MHz:'مگاهرتز','°C':'درجه سلسیوس',N:'نیوتن',V:'ولت',A:'آمپر',J:'ژول',W:'وات',Pa:'پاسکال','Ω':'اهم'}[u]||u)+' ';}).replace(/(^|\n)\s*[-*•]\s+/g,'$1').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g,m=>' ^ '+[...m].map(c=>superDigits[c]).join('')).normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u0000-\u001f]/g,c=>c==='\n'?' ':'').replace(/\x60{3}[\s\S]*?\x60{3}/g,' نمونه کد در متن پاسخ قابل مشاهده است. ').replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/https?:\/\/\S+/g,' ').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660));
 // Spoken-form substitutions only; the visible answer and source text stay unchanged.
 const scientific={'DNA':'دی اِن اِی','RNA':'آر اِن اِی','ATP':'اِی تی پی','ADP':'اِی دی پی','PCR':'پی سی آر','pH':'پی اچ','CO2':'دی اکسید کربن','O2':'اکسیژن مولکولی','H2O':'اچ دو او','Na+':'یون سدیم مثبت','K+':'یون پتاسیم مثبت','Ca2+':'یون کلسیم دو مثبت'};
 text=text.replace(/(?<![A-Za-z0-9])(?:Ca2\+|Na\+|K\+|CO2|H2O|O2|DNA|RNA|ATP|ADP|PCR|pH)(?![A-Za-z0-9])/g,m=>scientific[m]);
 text=text.replace(/(?<=[\d)])\s*-(?=\s*[\d(])/g,' منهای ').replace(/\b[A-Za-z]\s*-\s*(?=[A-Za-z0-9]\b)/g,m=>m[0]+' منهای ').replace(/(^|[\s(=^])-(?=\d)/g,'$1 منفی ').replace(/(\d)(?:[٬,](?=\d{3}(?:\D|$)))/g,'$1').replace(/(?:\d+)(?:[٫.]\d+)?/g,m=>{const [a,b]=m.split(/[٫.]/);const integer=a.length>9||a.length>1&&a.startsWith('0')?a.split('').map(x=>digits[+x]).join(' '):number(Number(a));return b?integer+' ممیز '+b.split('').map(x=>digits[+x]).join(' '):integer});
 text=text.replace(/(^|\s)\*\*([^*\n]+)\*\*(?=\s|$|[.!؟،؛])/g,'$1$2').replace(/\*\*|\^/g,' به توان ').replace(/\*/g,' ضربدر ').replace(/\/|⁄/g,' بر ').replace(/<=/g,' کوچک‌تر یا مساوی ').replace(/>=/g,' بزرگ‌تر یا مساوی ').replace(/!=/g,' نامساوی ').replace(/==/g,' مساوی ').replace(/</g,' کوچک‌تر از ').replace(/>/g,' بزرگ‌تر از ').replace(/≠/g,' نامساوی ').replace(/%|٪/g,' درصد ').replace(/×/g,' ضربدر ').replace(/÷/g,' تقسیم بر ').replace(/≤/g,' کوچک‌تر یا مساوی ').replace(/≥/g,' بزرگ‌تر یا مساوی ').replace(/=/g,' مساوی ').replace(/\+/g,' به‌علاوه ').replace(/−/g,' منهای ').replace(/[*#_\x60]+/g,' ').replace(/\s+/g,' ').trim();
 // The scientific mass homograph needs the short e vowel. Only explicit
 // scientific contexts are annotated; never alter visible answers or جرم کیفری.
 text=text.replace(/(?<![\p{L}\p{M}\u200c])جرم(?=\s+(?:(?:این|آن|یک)\s+)?(?:جسم|مولی|اتم|ذره|ماده)(?![\p{L}\p{M}\u200c]))/gu,'جِرم');
 // Science-only sentence context handles endings such as «تقسیم بر جرم».
 // If legal/criminal terms occur, only the immediately bound rule above applies.
 if(/(?:نیوتن|کیلوگرم|شتاب|چگالی|گرمای ویژه|جرم مولی)/u.test(text)&&!/(?:کیفری|جنایی|ارتکاب|مجرم|دادگاه|مجازات|جنایت)/u.test(text))
  text=text.replace(/(?<![\p{L}\p{M}\u200c])جرم(?![\p{L}\p{M}\u200c])/gu,'جِرم');

 if(!text||text.length>2200||!/[\u0600-\u06ff]/.test(text))throw Error('SPEECH_TEXT_INVALID');return text;
}

export {speechText};
