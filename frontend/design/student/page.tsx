import StudentDashboardChange from '../ProgressChange';
import './student-home-polish.css';
import HomeAgenda from '../HomeAgenda';
import StudentActivitySummary from './StudentActivitySummary';
import StudentHomeAdditions from './StudentHomeAdditions';
import {api} from '../../src/live/api';
'use client'

import Link from './navigation'
import { useEffect, useState, type PointerEvent } from 'react'
import { Icon, SectionHead } from './nova-ui'

export default function HomePage() {
  const [learning,setLearning]=useState<any>(null);useEffect(()=>{api('/profile/account').then(r=>setLearning(r.learning)).catch(()=>{})},[]);
  const [userName,setUserName]=useState(''),[previewAvailable,setPreviewAvailable]=useState<boolean|null>(null);useEffect(()=>{api('/me').then(r=>{setUserName(r.user.name.split(' ')[0]);setPreviewAvailable(r.reportPreviewAvailable===true)}).catch(()=>setPreviewAvailable(false))},[]);
  const [programming,setProgramming]=useState(false);
  useEffect(()=>{
    let live=true;
    api('/courses').then(({courses})=>{
      const selected=new URLSearchParams(location.search).get('course');
      const codeCourse=(c:any)=>/پایتون|برنامه.?نویسی|python|programming|coding/i.test(String(c.title||'')+' '+String(c.metadata?.subject||''));
      const current=courses.find((c:any)=>c.id===selected);
      if(live)setProgramming(current?codeCourse(current):courses.length>0&&courses.every(codeCourse));
    }).catch(()=>{});
    return()=>{live=false};
  },[]);
  const [pointer, setPointer] = useState({ x: 70, y: 35 })
  const move = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setPointer({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    })
  }
  return (
    <>
      <section
        onPointerMove={move}
        className="hero-grid student-coding-hero relative min-h-[310px] overflow-hidden rounded-[30px] bg-[#2d185e] p-7 text-white md:p-10"
      >
        <div className="pointer-glow" style={{ left: `${pointer.x}%`, top: `${pointer.y}%` }} />
        <div className="relative z-10 max-w-[570px]">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-bold text-[#d9cafb]">
            <span className="size-1.5 rounded-full bg-[#b7f536] shadow-[0_0_10px_#b7f536]" />
            مسیر امروزت آماده‌ست
          </span>
          <h1 className="text-[29px] font-black leading-[1.5] md:text-[39px]">
            سلام {userName}، {programming?'آماده‌ای کد بزنی؟':'آماده‌ای یادگیری رو ادامه بدی؟'}
          </h1>
          <p className="mt-2 max-w-[460px] text-xs leading-7 text-[#c9bbe8]">
            درس‌های دوره‌ات را ادامه بده، برنامه‌ات را تنظیم کن و قدم بعدی یادگیری را انتخاب کن.
          </p>
          <div className="student-home-actions">
            <Link href="/lessons" className="sh-continue">ادامه یادگیری <Icon name="arrow" className="size-4 rotate-180"/></Link>
            <Link href="/planner" className="sh-planner"><Icon name="clock" className="size-4"/>برنامه من</Link>
            <Link href="/exams" className="sh-exams">آزمون‌های من <Icon name="arrow" className="size-4 rotate-180"/></Link>
          </div>
        </div>
        <div className="student-hero-animation relative z-10 mx-auto h-[220px] w-full max-w-[330px]" aria-label={programming?"نمونه کد پایتون":"مسیر یادگیری امروز"}>
          {programming?<>
          <div
            className="code-window float-slow absolute left-0 top-8 w-[260px] rounded-2xl border border-white/10 bg-[#1d123a]/90 p-4 font-mono text-[11px] leading-6 shadow-2xl"
            dir="ltr"
          >
            <div className="mb-3 flex gap-1.5">
              <i className="size-2 rounded-full bg-[#ff7657]" />
              <i className="size-2 rounded-full bg-[#f5ca4b]" />
              <i className="size-2 rounded-full bg-[#68d391]" />
            </div>
            <p>
              <span className="text-[#d08cff]">for</span>{' '}
              <span className="text-[#8de6d4]">dream</span>{' '}
              <span className="text-[#d08cff]">in</span> goals:
            </p>
            <p className="pl-5">
              <span className="text-[#ffcb6b]">learn</span>(
              <span className="text-[#b7f536]">&quot;Python&quot;</span>)
            </p>
            <p className="pl-5 text-[#81749c]"># keep going!</p>
          </div>
          <div className="float-fast absolute bottom-0 right-0 grid size-20 place-items-center rounded-[25px] bg-[#b7f536] text-3xl font-black text-[#2d185e] shadow-[0_14px_35px_rgba(0,0,0,.25)]">
            Py
          </div>
          <span className="absolute right-4 top-0 rounded-xl bg-[#ff7657] px-3 py-2 font-mono text-xs shadow-lg">
            print()
          </span></>:<div className="student-hero-learning" dir="rtl">
            <div className="student-hero-learning-title"><Icon name="book" className="size-5"/>مسیر یادگیری</div>
            {['مطالعه و یادگیری','تمرین و تثبیت','سنجش و پیشرفت'].map((step,i)=><div className="student-hero-learning-step" key={step}><span>{(i+1).toLocaleString('fa-IR')}</span><strong>{step}</strong></div>)}
          </div>}
        </div>
      </section>

      <div className="student-home-report-grid mt-7 grid grid-cols-1 gap-7 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <StudentActivitySummary/><StudentDashboardChange previewAvailable={previewAvailable}/>
        </div>
        <aside className="min-w-0 space-y-5">
          <div className="student-home-achievement rounded-[26px] bg-[#e9f7c9] p-5">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[10px] font-bold text-[#687545]">افتخار این هفته</span>
                <h3 className="mt-1 text-lg font-black">{learning?.streak>=7?'یادگیری پیوسته':'پیشرفت شخصی شما'}</h3>
              </div>
              <span className="grid size-14 place-items-center rounded-[20px] bg-[#b7f536] text-[#394514] shadow-[0_8px_22px_rgba(108,141,42,.18)]">
                <Icon name="trophy" className="size-7" />
              </span>
            </div>
            <p className="mt-4 text-[11px] leading-6 text-[#68705a]">
              {learning?`${learning.streak.toLocaleString('fa-IR')} روز زنجیره یادگیری · سطح ${learning.level.toLocaleString('fa-IR')} · ${learning.points.toLocaleString('fa-IR')} امتیاز`:'در حال دریافت پیشرفت شما…'}
            </p>
            <div className="mt-4 h-2 rounded-full bg-white/70">
              <div className="h-full rounded-full bg-[#6e9a21]" style={{width:(learning?.percent||0)+'%'}} />
            </div>
          </div>
          <HomeAgenda role="student"/>

        </aside>
      </div>
      <div className="mt-8"><StudentHomeAdditions/></div>
    </>
  )
}
