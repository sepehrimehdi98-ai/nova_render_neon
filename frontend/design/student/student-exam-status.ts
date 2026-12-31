export type StudentExam = {id?:string;opens_at?:string;closes_at?:string;deadline?:string;attempt_id?:unknown;submitted_at?:string|null;score?:unknown;showResults?:unknown;[key:string]:unknown};
export type ExamStage='available'|'in-progress'|'upcoming'|'submitted'|'missed'|'pending-result'|'ending'|'unavailable';
const time=(x:unknown)=>typeof x==='string'?Date.parse(x):NaN;
export function releasedScore(exam:StudentExam):number|null{
 if(!exam.submitted_at||exam.showResults===0||exam.showResults==='0'||exam.showResults===false||exam.score===null||exam.score===undefined||!['number','string'].includes(typeof exam.score)||typeof exam.score==='string'&&!exam.score.trim())return null;
 const n=Number(exam.score);return Number.isFinite(n)&&n>=0&&n<=100?n:null;
}
export function examStage(exam:StudentExam,now:number):ExamStage{
 if(exam.submitted_at)return releasedScore(exam)===null?'pending-result':'submitted';
 if(exam.attempt_id){const deadline=time(exam.deadline);return Number.isFinite(deadline)&&now>=deadline?'ending':'in-progress';}
 const start=time(exam.opens_at),end=time(exam.closes_at);if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 'unavailable';
 if(now<start)return 'upcoming';if(now>=end)return 'missed';return 'available';
}
const order:Record<ExamStage,number>={'in-progress':0,ending:1,available:2,upcoming:3,submitted:4,'pending-result':4,missed:5,unavailable:6};
export function sortStudentExams<T extends StudentExam>(exams:T[],now:number):T[]{return [...exams].sort((a,b)=>{const sa=examStage(a,now),sb=examStage(b,now),d=order[sa]-order[sb];if(d)return d;const aa=time(sa==='submitted'||sa==='pending-result'?a.submitted_at:a.opens_at),bb=time(sb==='submitted'||sb==='pending-result'?b.submitted_at:b.opens_at);return Number.isFinite(aa)&&Number.isFinite(bb)?(order[sa]>=4?bb-aa:aa-bb):0;});}
