import {useState} from 'react';
import {type Row} from '../src/live/api';
import {useResource} from '../src/live/shared';

export const presentationCourse='3e8b503b-0718-4569-a051-b112506c0001';
function reportModeFromUrl():boolean|null{
 const raw=new URLSearchParams(location.search).get('reportPreview');
 return raw==='1'?true:raw==='0'?false:null;
}
export function useStudentReportMode(course:string,eligible:boolean|null){
 const [intent,setIntent]=useState(reportModeFromUrl);
 const onPresentationCourse=course===presentationCourse;
 const allowed=onPresentationCourse&&eligible===true;
 const needsExamCheck=allowed&&intent===null;
 const exams=useResource(needsExamCheck?'/courses/'+encodeURIComponent(course)+'/exams':'');
 const rows:Row[]|null=Array.isArray(exams.data?.exams)?exams.data.exams:null;
 const noImportantResult=rows!==null&&!rows.some(e=>e.important&&e.submitted_at&&e.score!=null&&Number.isFinite(Number(e.score)));
 const pending=onPresentationCourse&&intent!==false&&(eligible===null||needsExamCheck&&rows===null&&!exams.error);
 const preview=allowed&&(intent===true||intent===null&&noImportantResult);
 const setReportMode=(mode:boolean)=>{
  setIntent(mode);
  const u=new URL(location.href);
  u.searchParams.set('reportPreview',mode?'1':'0');
  history.replaceState(history.state,'',u);
 };
 return {preview,pending,setReportMode};
}
export function studentReportPath(course:string,days:number|'all',preview=false){
 return '/courses/'+encodeURIComponent(course)+(preview?'/report-preview?days=':'/my-progress?examScope=important&days=')+days;
}
export function studentReportHref(course:string,preview?:boolean){
 return '/progress?course='+encodeURIComponent(course)+(course===presentationCourse&&preview!==undefined?'&reportPreview='+(preview?'1':'0'):'');
}
