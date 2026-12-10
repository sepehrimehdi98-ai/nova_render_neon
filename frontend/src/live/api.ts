import {forgetPortalSession} from './portal-session';
import {serializeCsv} from './report-csv';
export const PORTAL_ROLE = (import.meta.env.VITE_PORTAL_ROLE || '') as ''|'student'|'teacher'|'admin';
export type Role = 'student'|'teacher'|'admin';
export interface User {id:string;username:string;name:string;role:Role;active:boolean}
export type Row = Record<string, any>;
export class ApiError extends Error {constructor(public status:number,message:string,public code?:string){super(message)}}
// Bound dashboard fan-out so small production database pools keep headroom.
let activeReads=0;
const waitingReads:Array<()=>void>=[];
async function readFetch(url:string,options:RequestInit){
 if(activeReads>=3)await new Promise<void>(resolve=>waitingReads.push(resolve));else activeReads++;
 try{return await fetch(url,options)}finally{const next=waitingReads.shift();if(next)next();else activeReads--}
}
export async function api<T=Row>(path:string,data?:unknown,signal?:AbortSignal):Promise<T>{
 let response:Response;try{response=await (data===undefined?readFetch:fetch)('/api/platform'+(PORTAL_ROLE?'/portal/'+PORTAL_ROLE:'')+path,{method:data===undefined?'GET':'POST',credentials:'same-origin',headers:data===undefined?undefined:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal});}catch(error){if((error as Error).name==='AbortError')throw error;throw new ApiError(0,navigator.onLine===false?'اتصال اینترنت قطع است؛ پس از اتصال دوباره تلاش کنید.':'ارتباط با سرور برقرار نشد؛ اتصال اینترنت یا راه‌اندازی سرویس را بررسی و دوباره تلاش کنید.');}
 let result;try{result=await response.json()}catch{throw new ApiError(response.ok?502:response.status,response.status===429?'سرویس موقتاً درخواست‌های زیادی دریافت کرده؛ کمی بعد دوباره تلاش کنید.':'پاسخ سرویس معتبر نبود؛ ممکن است سرویس در حال راه‌اندازی باشد. دوباره تلاش کنید.');}if(!response.ok){if(response.status===401&&!['/login','/me'].includes(path))window.dispatchEvent(new Event('nova:session-expired'));throw new ApiError(response.status,result?.error||'ارتباط با سرور برقرار نشد.',typeof result?.code==='string'?result.code:undefined);}if(path==='/logout'&&data!==undefined&&PORTAL_ROLE)forgetPortalSession(PORTAL_ROLE);if(data!==undefined&&(path==='/courses'||/^\/courses\/[^/]+\/(status|members)$/.test(path)))window.dispatchEvent(new Event('nova:courses-changed'));return result;
}
export const uid=()=>crypto.randomUUID();
export const fa=(v:unknown)=>typeof v==='number'?v.toLocaleString('fa-IR'):String(v??'—');
export const date=(v:string)=>v?new Date(v).toLocaleString('fa-IR',{dateStyle:'medium',timeStyle:'short'}):'—';
export const labels:Record<string,string>={student:'دانش‌آموز',teacher:'مدرس',admin:'مدیر',published:'منتشرشده',draft:'پیش‌نویس',archived:'بایگانی',active:'فعال',withdrawn:'لغو عضویت',approved:'تأییدشده',pending:'در انتظار بررسی',rejected:'ردشده',ready:'آمادهٔ انتشار',queued:'در صف',running:'در حال پردازش',completed:'انجام‌شده',blocked:'نیازمند تنظیم سرویس',manual:'ارزیابی مدرس',reviewed:'بررسی‌شده',revision_required:'نیازمند اصلاح',open:'باز',in_progress:'در حال بررسی',waiting_teacher:'منتظر مدرس',issued:'کد صادر شد',resolved:'حل‌شده'};
export function downloadCsv(filename:string,rows:Row[]){if(!rows.length)return;const blob=new Blob([serializeCsv(rows)],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
