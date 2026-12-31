import {ChevronLeft,ChevronRight} from 'lucide-react';
import {fa} from './api';
import './audit-pagination.css';
export const AUDIT_PAGE_SIZE=12;
export default function AuditPagination({total,offset,onChange}:{total:number;offset:number;onChange:(next:number)=>void}){
 if(total<=AUDIT_PAGE_SIZE)return null;
 const clamped=Math.max(0,Math.min(offset,Math.floor((total-1)/AUDIT_PAGE_SIZE)*AUDIT_PAGE_SIZE));
 return <nav className="audit-pagination" aria-label="صفحه‌بندی رویدادها"><p aria-live="polite">نمایش {fa(clamped+1)} تا {fa(Math.min(total,clamped+AUDIT_PAGE_SIZE))} از {fa(total)} رویداد</p><div><button type="button" disabled={!clamped} onClick={()=>onChange(Math.max(0,clamped-AUDIT_PAGE_SIZE))}><ChevronRight size={17}/>قبلی</button><button type="button" disabled={clamped+AUDIT_PAGE_SIZE>=total} onClick={()=>onChange(clamped+AUDIT_PAGE_SIZE)}>بعدی<ChevronLeft size={17}/></button></div></nav>
}
