import {ProgressChangeValue} from './ProgressChange';
import {useState} from 'react';
import {BarChart3,CheckCircle2,Crown,FileCheck2,Medal,Trophy,Users} from 'lucide-react';
import {type Row} from '../src/live/api';
import {useResource} from '../src/live/shared';
import './course-league.css';

const number=(v:unknown)=>v==null?'—':Number(v).toLocaleString('fa-IR',{maximumFractionDigits:1});
const tiers:Record<string,string>={gold:'طلایی',silver:'نقره‌ای',bronze:'برنزی'};
const status:Record<string,string>={empty:'هنوز آزمون مهمی برای این دوره انتخاب نشده است.',in_progress:'رتبه پس از پایان همهٔ آزمون‌های مهم محاسبه می‌شود.',unreleased:'نمایش رتبه برای دانش‌آموزان منتظر انتشار نتیجهٔ آزمون‌های مهم است.'};
export function LeagueTrend({rows,field,label}:{rows:Row[];field:'average'|'score';label:string}){
 const valid=rows.filter(r=>r[field]!=null&&Number.isFinite(Number(r[field]))).slice(-8);
 const [selected,setSelected]=useState<string|null>(null);
 const points=valid.map((row,i)=>({row,x:valid.length===1?290:56+i/(valid.length-1)*492,y:164-Number(row[field])*1.34}));
 const line=points.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
 const active=points.find(p=>p.row.id===selected)||points.at(-1);
 return <section className="nleague-card nleague-trend"><h2><BarChart3 size={19}/>{label}</h2>
 {!points.length?<p className="nleague-empty">هنوز نتیجه‌ای برای این دوره و بازه ثبت نشده است.</p>:<>
 <svg className="nleague-chart" viewBox="0 0 574 210" role="group" aria-label={label}>
 {[0,25,50,75,100].map(v=><g key={v}><line x1="46" x2="553" y1={164-v*1.34} y2={164-v*1.34}/><text x="35" y={168-v*1.34} textAnchor="end">{number(v)}٪</text></g>)}
 {points.length>1&&<><path d={line+' L'+points.at(-1)!.x+' 164 L'+points[0].x+' 164 Z'} fill="#8e63e9" opacity=".14"/><path d={line} className="nleague-line"/></>}
 {points.map(({row,x,y},i)=><g key={row.id}><g tabIndex={0} role="button" aria-pressed={active?.row.id===row.id} aria-label={row.title+'، '+number(row[field])+' درصد'} onClick={()=>setSelected(row.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(row.id)}}}><circle cx={x} cy={y} r={13} fill="transparent"/><circle cx={x} cy={y} r={active?.row.id===row.id?5:3.6} className="nleague-dot"/>{valid.length<=5&&<text x={x} y={Math.max(14,y-10)} textAnchor="middle" className="nleague-dot-label">{number(row[field])}٪</text>}</g><text x={x} y={196} textAnchor="middle">{valid.length<=4&&String(row.title).length<=12?row.title:number(i+1)}</text></g>)}
 </svg><p className="nleague-chart-note" role="status">{active?.row.title} <strong>{number(active?.row[field])}٪</strong></p>
 </>}
 </section>
}
function Status({value}:{value:string}){return <span className={'nleague-badge '+(tiers[value]?value:'incomplete')}>{value==='gold'?<Crown size={15}/>:tiers[value]?<Medal size={15}/>:null}{tiers[value]||'کارنامه ناقص'}</span>}
function TierTable({league,roster}:{league:Row;roster?:(id:string)=>void}){
 if(!league.rows?.length)return null;
 return <section className="nleague-card nleague-roster"><h2><Trophy size={20}/>لیگ همین دوره</h2><div tabIndex={0} role="region" aria-label="جدول لیگ همین دوره" className="nleague-scroll"><table><thead><tr><th>رتبه</th><th>دانش‌آموز</th>{league.exams.map((e:Row)=><th key={e.id}>{e.title}</th>)}<th>امتیاز لیگ</th><th>وضعیت</th></tr></thead><tbody>{league.rows.map((r:Row)=><tr key={r.id}><td><span className="nleague-rank">{number(r.rank)}</span></td><td>{roster?<button className="nleague-name" onClick={()=>roster(r.id)}>{r.name}</button>:r.name}</td>{r.scores.map((value:number|null,i:number)=><td key={league.exams[i].id}>{value==null?'—':number(value)+'٪'}</td>)}<td>{number(r.score)}</td><td>{r.tier?<Status value={r.tier}/>:r.completed===league.exams.length?<span>در انتظار نهایی‌شدن</span>:<Status value="incomplete"/>}</td></tr>)}</tbody></table></div></section>
}
export function TeacherLeagueView({course,data,openMember}:{course:string;data:Row|null;openMember?:(id:string)=>void}){
 const r=useResource('/courses/'+encodeURIComponent(course)+'/league'),[tab,setTab]=useState('analysis');
 const league:Row|null=r.data?.courseId===course?r.data:null;
 const exams:Row[]=league?.exams||[],weight=exams.reduce((n,e)=>n+Number(e.weight),0);
 return <div dir="rtl" className="nleague"><div className="nleague-tabs" role="group" aria-label="نماهای تحلیل دوره">{[['analysis','تحلیل دوره'],['league','لیگ دوره'],['exams','آزمون‌ها']].map(([value,label])=><button key={value} aria-pressed={tab===value} onClick={()=>setTab(value)}>{label}</button>)}</div>
 {r.error&&<p role="alert">{r.error} <button onClick={r.reload}>تلاش دوباره</button></p>}
 {tab==='analysis'&&<>
 <div className="nleague-stats">
 <div><Users size={20}/><span>دانش‌آموز</span><strong>{number(league?.memberCount??data?.summary?.students)}</strong></div>
 <div><BarChart3 size={20}/><span>میانگین در بازهٔ انتخابی</span><strong>{data?.summary?.average==null?'—':number(data.summary.average)+'٪'}</strong></div>
 <div><FileCheck2 size={20}/><span>کارنامهٔ کامل لیگ</span><strong>{number(league?.ranked)}</strong></div>
 </div>
 <div className="nleague-class-grid"><LeagueTrend rows={data?.exams||[]} field="average" label="روند آزمون‌های مهم دوره"/><section className="nleague-card nleague-weights"><h2>آزمون‌های مؤثر در لیگ</h2>{exams.length?exams.map(e=><div key={e.id}><span>{e.title}</span><b>{number(e.weight/weight*100)}٪</b></div>):<p className="nleague-empty">{r.loading?'در حال دریافت…':status.empty}</p>}</section></div></>}
 {tab!=='exams'&&league&&<>{status[league.state]&&<p className="nleague-note">{status[league.state]}</p>}<TierTable league={league} roster={openMember}/></>}
 {tab==='exams'&&<section className="nleague-card"><h2>نتایج آزمون‌های مهم همین دوره</h2><a className="nleague-exams-link" href={'/?page=exams&course='+encodeURIComponent(course)}>همهٔ آزمون‌ها در صفحهٔ آزمون‌ها</a>{!data?.exams.length?<p className="nleague-empty">هنوز نتیجه‌ای در این بازه ثبت نشده است.</p>:<div className="nleague-scroll"><table><thead><tr><th>آزمون</th><th>میانگین</th><th>تعداد نتایج</th><th>وزن در لیگ</th></tr></thead><tbody>{data.exams.map((e:Row)=>{const entry=exams.find(x=>x.id===e.id);return <tr key={e.id}><td>{e.title}</td><td>{e.average==null?'—':number(e.average)+'٪'}</td><td>{number(e.attempts)}</td><td>{entry?number(entry.weight/weight*100)+'٪':'—'}</td></tr>})}</tbody></table></div>}</section>}
 </div>
}
export function StudentLeagueView({course,data}:{course:string;data:Row|null}){
 const r=useResource('/courses/'+encodeURIComponent(course)+'/league');
 const league:Row|null=r.data?.courseId===course?r.data:null,own=league?.own;
 return <div dir="rtl" className="nleague nleague-personal">
 <LeagueTrend rows={data?.selected?.results||[]} field="score" label="روند آزمون‌های مهم من"/>
 <section className="nleague-card nleague-personal-rank"><h2><Trophy size={19}/>لیگ دوره</h2>
 {r.loading?<p role="status">در حال دریافت رتبه…</p>:r.error?<p role="alert">{r.error} <button onClick={r.reload}>تلاش دوباره</button></p>:own?.rank!=null?<div className="nleague-rank-grid"><div><span>رتبهٔ من</span><strong>{number(own.rank)} از {number(league?.ranked)}</strong><Status value={own.tier}/></div><div><span>امتیاز لیگ</span><strong>{number(own.score)}</strong></div></div>:<p className="nleague-empty">{status[league?.state]||'کارنامه هنوز کامل نیست. غیبت به‌عنوان صفر محاسبه نمی‌شود.'}</p>}
 </section>
 <section className="nleague-card" aria-label="مقایسه دو آزمون مهم"><h2>تغییر نمره</h2><ProgressChangeValue change={data?.change}/></section>
 <a className="nleague-exams-link" href={'/exams?course='+encodeURIComponent(course)}><CheckCircle2 size={17}/>مشاهدهٔ آزمون‌های این دوره</a>
 </div>
}
