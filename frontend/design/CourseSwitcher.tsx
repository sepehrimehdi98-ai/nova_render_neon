import {useId} from 'react';
import {BookOpen,ChevronDown,Layers,ListChecks,Clock3} from 'lucide-react';
import {fa,type Row} from '../src/live/api';
import './course-switcher.css';

export default function CourseSwitcher({courses,courseId,onChange,loading,role,details}:{courses:Row[];courseId:string;onChange:(id:string)=>void;loading:boolean;role:'student'|'teacher'|'admin';details:Row|null}){
 const selectId=useId(),course=courses.find(c=>c.id===courseId),metadata=course?.metadata||{};
 const levels:Record<string,string>={beginner:'مقدماتی',intermediate:'متوسط',advanced:'پیشرفته'};
 return <section className={'course-switcher '+(role==='student'?'cs-student':'cs-staff')} aria-label="انتخاب و معرفی دوره">
  <div className="cs-selection"><label htmlFor={selectId}><BookOpen size={20}/>انتخاب دوره</label><div className="cs-select-wrap"><select id={selectId} value={courseId} disabled={!courses.length} onChange={e=>onChange(e.target.value)}>{!courses.length&&<option value="">{loading?'در حال دریافت دوره‌ها…':'دوره‌ای در دسترس نیست'}</option>}{courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select><ChevronDown size={18} aria-hidden="true"/></div><small>فقط دوره‌های تخصیص‌یافته به شما</small></div>
  {course&&<div className="cs-overview">{course.cover?<img className="cs-cover" src={course.cover.url} alt={'تصویر '+course.title}/>:<span className="cs-placeholder" aria-hidden="true"><BookOpen size={34}/></span>}<div className="cs-description"><h2>{course.title}</h2><p>{metadata.brief||details?.course.description||'فصل‌ها، درس‌ها و آزمون‌های این دوره را مرور کنید.'}</p><div className="cs-tags">{metadata.subject&&<span>{metadata.subject}</span>}{metadata.level&&<span>{levels[metadata.level]||metadata.level}</span>}{metadata.durationHours&&<span><Clock3 size={15}/>{fa(metadata.durationHours)} ساعت</span>}</div></div>{details&&<div className="cs-counts"><span><Layers size={17}/>{fa(details.modules.length)} فصل</span><span><BookOpen size={17}/>{fa(details.lessons.filter((l:Row)=>l.status==='published').length)} درس منتشرشده</span><span><ListChecks size={17}/>{fa(details.exams.length)} آزمون</span></div>}</div>}
 </section>
}
