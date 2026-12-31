import {BookOpen,Layers,Archive,ShieldAlert,Sparkles} from 'lucide-react';
import {contentStatus} from './status-copy';
import {fa,type Row} from './api';

const courseStatusClass=(status:string)=>'account-role '+(status==='published'?'role-student':status==='draft'?'role-teacher':'role-admin');
function CourseLink({course}:{course:Row}){return <a href={'/?page=courses&course='+encodeURIComponent(course.id)}>{course.title}</a>}
function LessonShare({course}:{course:Row}){
 const published=Number(course.published_lessons),draft=Number(course.draft_lessons),total=published+draft;
 return total>0?<span className="system-course-share" aria-label={`${fa(published)} درس منتشرشده، ${fa(draft)} پیش‌نویس`}><span aria-hidden="true"><i style={{width:published/total*100+'%'}}/><i style={{width:draft/total*100+'%'}}/></span><small>{fa(published)} منتشر · {fa(draft)} پیش‌نویس</small></span>:<small>درس منتشرشده یا پیش‌نویسی ثبت نشده است.</small>;
}
export default function SystemAnalysis({operations,workers}:{operations:Row;workers?:Row|null}){
 const courses:Row[]=operations.courseSummary||[],count=(status:string)=>courses.filter(c=>c.status===status).length;
 const bands=[['دوره‌های منتشرشده',count('published'),'green',BookOpen],['دوره‌های پیش‌نویس',count('draft'),'blue',Layers],['دوره‌های بایگانی',count('archived'),'neutral',Archive],['خطاهای سرور از راه‌اندازی',operations.metrics?.errors??null,(operations.metrics?.errors||0)>0?'red':'green',ShieldAlert],...(workers?[['درخواست‌های مسدودشده در سابقه AI',workers.ai?.find((j:Row)=>j.status==='blocked')?.count||0,'amber',Sparkles]]:[])] as const;
 return <section className="system-analysis system-analysis-polish" aria-label="تحلیل وضعیت دوره‌ها و سامانه"><div className="system-analysis-bands">{bands.map(([title,value,tone,Icon])=><div key={String(title)} className={'analysis-'+tone}><span className="system-band-label"><Icon size={18}/>{String(title)}</span><strong>{fa(value)}</strong></div>)}</div>
 <header className="system-course-summary-heading"><div><h3>وضعیت انتشار دوره‌ها</h3><p>مقایسهٔ درس‌های منتشرشده و پیش‌نویس؛ هر دوره به صفحهٔ مدیریت متصل است.</p></div><b>{fa(courses.length)} دوره</b></header>
 {!courses.length?<p className="live-empty">هنوز دوره‌ای ثبت نشده است.</p>:<><div className="table-scroll system-course-desktop" role="region" tabIndex={0} aria-label="جدول وضعیت دوره‌ها؛ قابل پیمایش افقی"><table><thead><tr><th>دوره</th><th>وضعیت فعلی</th><th>درس منتشرشده</th><th>درس پیش‌نویس</th><th>دبیر</th><th>نمای انتشار</th></tr></thead><tbody>{courses.map(c=><tr key={c.id}><td><CourseLink course={c}/></td><td><span className={courseStatusClass(c.status)}>{contentStatus(c.status,'course')}</span></td><td>{fa(Number(c.published_lessons))}</td><td>{fa(Number(c.draft_lessons))}</td><td>{fa(Number(c.teachers))}</td><td><LessonShare course={c}/></td></tr>)}</tbody></table></div>
 <ul className="system-course-mobile" aria-label="وضعیت دوره‌ها">{courses.map(c=><li key={c.id}><div className="system-course-card-head"><strong><CourseLink course={c}/></strong><span className={courseStatusClass(c.status)}>{contentStatus(c.status,'course')}</span></div><LessonShare course={c}/><dl><div><dt>منتشر</dt><dd>{fa(Number(c.published_lessons))}</dd></div><div><dt>پیش‌نویس</dt><dd>{fa(Number(c.draft_lessons))}</dd></div><div><dt>دبیر</dt><dd>{fa(Number(c.teachers))}</dd></div></dl></li>)}</ul></>}
 </section>;
}
