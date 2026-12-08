import {useEffect,useRef,useState} from 'react';
import {TrendingUp} from 'lucide-react';
import './score-chart.css';
type Result={id?:string;title?:string;average?:unknown;classAverage?:unknown};
type Geometry={width:number;height:number;left:number;right:number;top:number;bottom:number};
const number=(value:number)=>value.toLocaleString('fa-IR',{maximumFractionDigits:1});
export function scoreValue(value:unknown){if(value===null||value===undefined||!['number','string'].includes(typeof value)||typeof value==='string'&&!value.trim())return null;const score=Number(value);return Number.isFinite(score)&&score>=0&&score<=100?score:null}
export function scoreSeries(rows:Result[],field:'average'|'classAverage',g:Geometry){
 const points=rows.flatMap((row,index)=>{const value=scoreValue(row[field]);if(value===null)return [];return [{key:row.id||String(index),index,title:row.title||'آزمون '+number(index+1),value,x:g.left+(rows.length<2?(g.width-g.left-g.right)/2:index/(rows.length-1)*(g.width-g.left-g.right)),y:g.height-g.bottom-value/100*(g.height-g.top-g.bottom)}]});
 const path=points.map((p,i)=>(i?'L':'M')+' '+p.x+' '+p.y).join(' '),baseline=g.height-g.bottom;
 return {points,path,area:points.length>1?path+' L '+points.at(-1)!.x+' '+baseline+' L '+points[0].x+' '+baseline+' Z':''};
}
export default function ScoreChart({rows,student=false,compare=true,showData=true}:{rows:Result[];student?:boolean;compare?:boolean;showData?:boolean}){
 const container=useRef<HTMLDivElement>(null),[width,setWidth]=useState(620),[chosen,setChosen]=useState<string|null>(null);
 useEffect(()=>{const el=container.current;if(!el)return;const measure=(w:number)=>{if(w>0)setWidth(Math.max(240,Math.round(w)))};measure(el.getBoundingClientRect().width);if(typeof ResizeObserver==='undefined')return;const observer=new ResizeObserver(entries=>measure(entries[0].contentRect.width));observer.observe(el);return()=>observer.disconnect()},[]);
 const height=width<480?220:260,g={width,height,left:36,right:20,top:22,bottom:44},primary=scoreSeries(rows,'average',g),comparison=scoreSeries(rows,'classAverage',g),withComparison=student&&compare;
 const active=primary.points.find(p=>p.key===chosen)||primary.points.at(-1),availableLabels=Math.max(2,Math.floor((width-g.left-g.right)/35)),labelStep=Math.max(1,Math.ceil(rows.length/availableLabels));
 const primaryLabel=student?'نمره دانش‌آموز':'میانگین کلاس',description=student?(withComparison?'مقایسه نمرات دانش‌آموز با میانگین کلاس؛ از بیست':'روند نمرات دانش‌آموز؛ از بیست'):'روند میانگین نمرات کلاس؛ از بیست';
 return <div ref={container} className="progress-chart score-chart">
  {primary.points.length?<>
   <div className="progress-chart-viewport"><svg viewBox={'0 0 '+width+' '+height} style={{height}} role="group" aria-label={description}>
    <text className="score-axis-heading" x={g.left} y={12}>نمره از ۲۰</text>
    {[0,4,8,12,16,20].map(v=>{const y=height-g.bottom-v/20*(height-g.top-g.bottom);return <g key={v}><line x1={g.left} x2={width-g.right} y1={y} y2={y} stroke="#e1e6ef"/><text x={g.left-9} y={y+4} textAnchor="end" className="score-axis-label">{number(v)}</text></g>})}
    {primary.area&&<path d={primary.area} fill="#dce8ff" fillOpacity=".5" aria-hidden="true"/>}
    {withComparison&&comparison.points.length>1&&<path className="score-comparison-line" d={comparison.path} fill="none" stroke="#8795aa" strokeWidth="2" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" aria-hidden="true"/>}
    {primary.points.length>1&&<path className="score-trend-line" d={primary.path} fill="none" stroke="#1c61ec" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" aria-hidden="true"/>}
    {rows.map((r,i)=>(i%labelStep===0||i===rows.length-1)&&<text key={r.id||i} x={g.left+(rows.length<2?(width-g.left-g.right)/2:i/(rows.length-1)*(width-g.left-g.right))} y={height-g.bottom+22} textAnchor="middle" className="score-axis-label">{number(i+1)}</text>)}
    {primary.points.map(p=><g key={p.key} role="button" tabIndex={0} aria-label={'آزمون '+number(p.index+1)+'، '+p.title+'، '+number(p.value/5)+' از ۲۰'} aria-pressed={active?.key===p.key} className="score-point" onClick={()=>setChosen(p.key)} onFocus={()=>setChosen(p.key)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setChosen(p.key)}}}><title>{p.title+': '+number(p.value/5)+' از ۲۰'}</title><circle className="score-point-hit" cx={p.x} cy={p.y} r={22} fill="transparent"/><circle cx={p.x} cy={p.y} r={active?.key===p.key?6:4.5} fill="#fff" stroke="#1c61ec" strokeWidth="2.5" pointerEvents="none"/></g>)}
    <text x={(width+g.left-g.right)/2} y={height-3} textAnchor="middle" className="score-axis-label">شماره آزمون</text>
   </svg></div>
   <div className="progress-chart-legend"><span><i/>{primaryLabel}</span>{withComparison&&<span><i className="class-average"/>میانگین کلاس</span>}</div>
   {active&&<div className="score-selected-result" role="status" aria-live="polite"><div><small>آزمون {number(active.index+1)}</small><strong>{active.title}</strong></div><div><span>{primaryLabel}: <b>{number(active.value/5)} از ۲۰</b></span>{withComparison&&scoreValue(rows[active.index].classAverage)!==null&&<span>میانگین کلاس: <b>{number(scoreValue(rows[active.index].classAverage)!/5)} از ۲۰</b></span>}</div></div>}
   <p className="score-chart-note">برای دیدن جزئیات، نقطه را لمس کنید. خط فقط نتایج ثبت‌شده را وصل می‌کند؛ آزمون بدون نتیجه، نمرهٔ صفر محسوب نمی‌شود.</p>
  </>:<div className="progress-chart-empty"><TrendingUp size={28}/><p>پس از ثبت نتیجه آزمون، نمودار نمرات نمایش داده می‌شود.</p></div>}
  {showData&&<details><summary>نمایش داده‌های نمودار</summary><table><thead><tr><th>شماره</th><th>آزمون</th><th>{primaryLabel}</th>{withComparison&&<th>میانگین کلاس</th>}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.id||i}><td>{number(i+1)}</td><td>{r.title}</td><td>{scoreValue(r.average)===null?'بدون نتیجه':number(scoreValue(r.average)!/5)+' از ۲۰'}</td>{withComparison&&<td>{scoreValue(r.classAverage)===null?'بدون نتیجه':number(scoreValue(r.classAverage)!/5)+' از ۲۰'}</td>}</tr>)}</tbody></table></details>}
 </div>;
}
