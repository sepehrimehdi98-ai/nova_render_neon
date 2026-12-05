import {useId} from 'react';
import {Bookmark,Clock3,X} from 'lucide-react';
import {fa,type Row} from './api';
import './question-card.css';
type Props={question:Row;index:number;selected:number|null;onChoose?:(index:number)=>void;onClear?:()=>void;onFlag?:()=>void;flagged?:boolean;disabled?:boolean;review?:boolean;minutes?:number};
export default function QuestionCard({question,index,selected,onChoose,onClear,onFlag,flagged=false,disabled=false,review=false,minutes}:Props){
 const group=useId(),correct=review&&Number.isInteger(question.correct)?question.correct:undefined;
 return <article className={'nova-question-card'+(review?' is-review':'')} dir="rtl" aria-label={'سؤال '+fa(index+1)}>
  {minutes&&<div className="nq-time"><Clock3 size={18}/><span>زمان پیشنهادی: {fa(minutes)} دقیقه</span></div>}
  <header className="nq-header"><span className="nq-number" aria-label={'شماره سؤال '+fa(index+1)}>{fa(index+1)}</span><div className="nq-actions">{review?<span className={'nq-result '+question.status}>{question.status==='correct'?'پاسخ درست':question.status==='wrong'?'پاسخ نادرست':'بدون پاسخ'} · {fa(question.earnedPoints)} از {fa(question.points)}</span>:<>{onFlag&&<button type="button" aria-label="علامت‌گذاری برای مرور" aria-pressed={flagged} onClick={onFlag}><Bookmark size={20} fill={flagged?'currentColor':'none'}/></button>}{onClear&&<button type="button" aria-label="پاک کردن انتخاب این سؤال" disabled={disabled||selected===null} onClick={onClear}><X size={21}/></button>}</>}</div></header>
  <div className="nq-stem"><h3>{question.prompt}</h3>{question.imageUrl&&<img src={question.imageUrl} alt="تصویر صورت سؤال"/>}{question.code&&<pre dir="ltr"><code>{question.code}</code></pre>}</div>
  <fieldset className="nq-options" disabled={disabled||review}><legend className="nq-sr-only">گزینه‌های سؤال {fa(index+1)}</legend>{question.options.map((text:string,i:number)=>{
   const chosen=selected===i,right=correct===i,wrong=review&&chosen&&question.status==='wrong',label=right?(chosen?'انتخاب شما · پاسخ صحیح':'پاسخ صحیح'):wrong?'انتخاب شما · نادرست':chosen?'انتخاب شما':'';
   return <label key={i} className={'nq-option'+(chosen?' is-selected':'')+(right?' is-correct':'')+(wrong?' is-wrong':'')}>
    {!review&&<input type="radio" name={group} value={i} checked={chosen} onChange={()=>onChoose?.(i)}/>}
    <span className="nq-dot" aria-hidden="true">{wrong?'×':right?'✓':''}</span><span className="nq-option-copy"><span className="nq-option-label">گزینه {fa(i+1)}</span><span className="nq-option-text">{text}</span>{label&&<strong className="nq-choice-note">{label}</strong>}</span>
   </label>;
  })}</fieldset>
  {review&&question.explanation&&<div className="nq-explanation"><strong>توضیح پاسخ</strong><p>{question.explanation}</p></div>}
 </article>;
}
