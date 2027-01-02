import StudentExamHeader from './student/StudentExamHeader';
import {ClipboardCheck} from 'lucide-react';
import {useEffect,useState} from 'react';
import {api,type User} from '../src/live/api';
import {Session,useResource} from '../src/live/shared';
import {Structure} from '../src/live/Authoring';
import {Lesson} from '../src/live/Learning';
import {Exams} from '../src/live/Exams';
import {Analytics} from '../src/live/Management';
import './course-workspace.css';
import './lesson-reading.css';

export default function CourseWorkspace({screen,lessonId='',fixedCourseId=''}:{screen:'exams'|'analytics'|'lesson'|'structure';lessonId?:string;fixedCourseId?:string}){
 const [user,setUser]=useState<User|null>(null),[selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('course')||''),[notice,setNotice]=useState('');
 const courses=useResource('/courses');
 useEffect(()=>{const controller=new AbortController();api('/me',undefined,controller.signal).then(r=>setUser(r.user)).catch(e=>{if(e.name!=='AbortError')setNotice(e.message)});return()=>controller.abort()},[]);
 const Heading=screen==='exams'?'h1':'h2';
 const list=courses.data?.courses||[];
 const preferred=fixedCourseId||selected;
 const courseId=list.some((c:any)=>c.id===preferred)?preferred:list[0]?.id||'';
 if(!user)return <p role="status">{notice||'در حال دریافت حساب…'}</p>;
 return <Session.Provider value={{user,courseId,setCourseId:setSelected,notify:setNotice,refreshUser:async()=>{setUser((await api('/me')).user)},logout:async()=>{await api('/logout',{});location.assign('/')}}}>
  <div className={'course-workspace live-stack'+(screen==='exams'&&user.role==='student'?' student-exam-workspace':'')} dir="rtl">
   {screen==='exams'&&user.role==='student'?<StudentExamHeader courses={list} courseId={courseId} disabled={!!fixedCourseId} onCourseChange={id=>{const url=new URL(location.href);url.searchParams.set('course',id);url.searchParams.delete('exam');history.replaceState(history.state,'',url);setSelected(id);setNotice('')}}/>:<div className={'panel-head'+(screen==='exams'?' student-exam-heading':'')}><div>{screen==='exams'&&<ClipboardCheck size={28}/>}<Heading>{screen==='exams'?'آزمون‌های دوره':screen==='lesson'?'درس':screen==='structure'?'فصل‌بندی دوره':'تحلیل یادگیری'}</Heading>{screen==='exams'&&<p>زمان‌بندی، مدیریت آزمون‌ها و نتایج دانش‌آموزان</p>}</div>{screen!=='lesson'&&<label>دوره <select disabled={!!fixedCourseId} aria-label="انتخاب دوره" value={courseId} onChange={e=>{setSelected(e.target.value);setNotice('')}}>{list.map((c:any)=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}</div>}
   {courses.error&&<p role="alert">{courses.error}</p>}{notice&&<p role="status">{notice}</p>}
   {screen==='exams'?<Exams embedded/>:screen==='structure'?<Structure/>:screen==='lesson'?<Lesson id={lessonId} back={actualCourseId=>location.assign('/lessons?course='+encodeURIComponent(actualCourseId||courseId))}/>:<Analytics/>}
  </div>
 </Session.Provider>;
}
