import {CalendarDays,Clock3,ListChecks,CheckCircle2,Hourglass,CalendarClock,LockKeyhole,AlertCircle,ArrowLeft,ClipboardCheck} from 'lucide-react';
import {date,fa,type Row} from '../../src/live/api';
import {examStage,releasedScore,type StudentExam} from './student-exam-status';
import './student-exam-card.css';
const status={available:{label:'آمادهٔ شرکت',action:'مشاهده و شروع',icon:ClipboardCheck},'in-progress':{label:'در حال انجام',action:'ادامه آزمون',icon:Clock3},upcoming:{label:'آزمون پیش‌رو',action:'مشاهده جزئیات',icon:CalendarClock},submitted:{label:'پاسخ ثبت‌شده',action:'مشاهده نتیجه',icon:CheckCircle2},missed:{label:'مهلت پایان یافته',action:'مشاهده جزئیات',icon:AlertCircle},'pending-result':{label:'در انتظار انتشار نتیجه',action:'مشاهده جزئیات',icon:LockKeyhole},ending:{label:'زمان پاسخ‌گویی پایان یافته',action:'بررسی وضعیت',icon:Hourglass},unavailable:{label:'زمان‌بندی نامعتبر',action:'مشاهده جزئیات',icon:AlertCircle}} as const;
export function StudentExamCard({exam,now,busy,onOpen,leagueShare}:{exam:Row&StudentExam;now:number;busy:boolean;onOpen:()=>void;leagueShare:number|null}){
 const stage=examStage(exam,now),state=status[stage],Icon=state.icon,score=releasedScore(exam);
 const mark=(n:number)=>n.toLocaleString('fa-IR',{maximumFractionDigits:1});const showDate=(v:string)=>Number.isFinite(Date.parse(v))?date(v):'زمان ثبت نشده';
 return <article className="student-exam-card" data-stage={stage} data-exam={exam.id}>
  <div className="sec-top"><span className="sec-icon" aria-hidden="true"><Icon size={22}/></span><span className="sec-status"><i/>{state.label}</span>{exam.important&&<span className="sec-important">آزمون مهم{leagueShare!=null?' · تأثیر لیگ '+mark(leagueShare)+'٪':''}</span>}</div>
  <h2>{exam.title}</h2>
  <div className="sec-details"><span><ListChecks size={15}/>{fa(exam.questionCount)} سؤال</span><span><Clock3 size={15}/>{fa(exam.duration_minutes)} دقیقه</span><span>{fa(exam.totalPoints)} بارم</span></div>
  <div className="sec-context">{score!==null?<div className="sec-score"><span>نمرهٔ ثبت‌شده</span><strong>{mark(score/5)} <small>از ۲۰</small></strong><small className="sec-result-date">ارسال: {showDate(String(exam.submitted_at||''))}</small><div className="sec-meter" role="meter" aria-label="نمره آزمون از صد" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}><i style={{width:score+'%'}}/></div></div>:<div className="sec-date"><CalendarDays size={16}/><div><span>{stage==='missed'?'پایان مهلت':stage==='available'?'مهلت شرکت':stage==='in-progress'||stage==='ending'?'پایان زمان شخصی':stage==='pending-result'?'زمان ارسال':'زمان آغاز'}</span><strong>{showDate(stage==='missed'||stage==='available'?String(exam.closes_at||''):stage==='in-progress'||stage==='ending'?String(exam.deadline||''):stage==='pending-result'?String(exam.submitted_at||''):String(exam.opens_at||''))}</strong></div></div>}</div>
  <button type="button" className="sec-action" disabled={busy} onClick={onOpen}>{state.action}<ArrowLeft size={17}/></button>
 </article>
}
