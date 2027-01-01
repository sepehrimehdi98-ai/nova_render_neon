/** Highlight only a literal approved spoken span, never a guessed paraphrase.
 * Whitespace may differ due to streaming/line wrapping; coordinates are in the
 * original displayed text. The caller advances a per-turn cursor on playback. */
export type SpokenSpan={start:number;end:number};
export function findSpokenSpan(answer:string,spoken:string,from=0):SpokenSpan|null{
 const words=spoken.trim().split(/\s+/u).filter(Boolean);
 if(!words.length||!answer||!Number.isInteger(from)||from<0||from>answer.length)return null;
 const escaped=words.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 const pattern=new RegExp(escaped.join('\\s+'),'gu');pattern.lastIndex=from;
 const word=/[\p{L}\p{N}\u200c]/u;
 for(let m=pattern.exec(answer);m;m=pattern.exec(answer)){
  const start=m.index,end=start+m[0].length;
  if((word.test(m[0][0])&&word.test(answer[start-1]||''))||(word.test(m[0].at(-1)||'')&&word.test(answer[end]||'')))continue;
  const before=answer.slice(0,start),through=answer.slice(0,end);
  if((before.match(/\x60\x60\x60/g)?.length||0)%2||(through.match(/\x60\x60\x60/g)?.length||0)%2||(m[0].includes('\x60\x60\x60')))continue;
  return {start,end};
 }
 return null;
}
