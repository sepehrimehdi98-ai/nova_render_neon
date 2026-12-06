import ContextPicker from './ContextPicker';
import {BookOpen,ChevronDown,Layers,ListChecks,Clock3} from 'lucide-react';
import {fa,type Row} from '../src/live/api';
import './course-switcher.css';

export default function CourseSwitcher({courses,courseId,onChange,loading,role,details}:{courses:Row[];courseId:string;onChange:(id:string)=>void;loading:boolean;role:'student'|'teacher'|'admin';details:Row|null}){
 const course=courses.find(c=>c.id===courseId),metadata=course?.metadata||{};
 const levels:Record<string,string>={beginner:'مقدماتی',intermediate:'متوسط',advanced:'پیشرفته'};
 return <section className={'course-switcher '+(role==='student'?'cs-student':'cs-staff')} aria-label="انتخاب و معرفی دوره">
  <ContextPicker courseId={courseId} onConfirm={cid=>onChange(cid)} chooseLesson={false} allowGeneral={false} disabled={loading}/>
  {course&&<div className="cs-overview">{course.cover?<img className="cs-cover" src={course.cover.url} alt={'تصویر '+course.title}/>:<span className="cs-placeholder" aria-hidden="true"><BookOpen size={34}/></span>}<div className="cs-description"><h2>{course.title}</h2><p>{metadata.brief||course.description||details?.course.description||'معرفی دوره هنوز ثبت نشده است.'}</p>{metadata.brief&&(course.description||details?.course.description)&&metadata.brief!==(course.description||details?.course.description)&&<p className="cs-full-description">{course.description||details?.course.description}</p>}<div className="cs-tags">{metadata.subject&&<span>{metadata.subject}</span>}{metadata.level&&<span>{levels[metadata.level]||metadata.level}</span>}{metadata.durationHours&&<span><Clock3 size={15}/>{fa(metadata.durationHours)} ساعت</span>}</div></div>{details&&<div className="cs-counts"><span><Layers size={17}/>{fa(details.modules.length)} فصل</span><span><BookOpen size={17}/>{fa(details.lessons.filter((l:Row)=>l.status==='published').length)} درس منتشرشده</span><span><ListChecks size={17}/>{fa(details.exams.length)} آزمون</span></div>}</div>}
 </section>
}
