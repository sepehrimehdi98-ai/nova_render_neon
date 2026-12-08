'use strict';
const {createHash}=require('node:crypto');

function rankRows(members,exams,attempts){
 const byStudent=new Map();
 for(const a of attempts){if(a.score==null||!a.submitted_at)continue;if(!byStudent.has(a.user_id))byStudent.set(a.user_id,new Map());byStudent.get(a.user_id).set(a.exam_id,Number(a.score));}
 const total=exams.reduce((sum,e)=>sum+e.weight,0);
 const rows=members.map(member=>{
  const scores=exams.map(e=>byStudent.get(member.id)?.get(e.id)??null);
  const completed=scores.filter(s=>s!==null).length;
  return {id:member.id,name:member.name,scores,completed,score:total&&completed===exams.length?Math.round(scores.reduce((sum,s,i)=>sum+s*exams[i].weight,0)/total*10)/10:null,rank:null,tier:null};
 });
 rows.sort((a,b)=>(b.score??-1)-(a.score??-1)||b.completed-a.completed||a.name.localeCompare(b.name,'fa')||a.id.localeCompare(b.id));
 let previous=null,rank=null;
 for(const [i,row] of rows.entries()){if(row.score===null)continue;if(row.score!==previous){rank=i+1;previous=row.score}row.rank=rank;row.tier=row.score>=85?'gold':row.score>=70?'silver':'bronze';}
 return rows;
}

function studentStandings(rows,viewerId,courseId){
 const ranked=rows.filter(row=>row.rank!=null);
 const aliases=new Set(),medals=['gold','silver','bronze'];
 const podium=ranked.slice(0,3).map((row,index)=>{
  const self=row.id===viewerId;
  const code=createHash('sha256').update('nova-rival-v1:').update(JSON.stringify([courseId,row.id])).digest('hex').slice(0,8).toUpperCase();
  let label=self?'شما':'رقیب '+code.slice(0,4);
  if(!self&&aliases.has(label))label='رقیب '+code;
  aliases.add(label);
  return {position:index+1,rank:row.rank,label,self,score:row.score,...(self?{medal:medals[index]}:{})};
 });
 const ownIndex=ranked.findIndex(row=>row.id===viewerId);
 if((ownIndex<0||ownIndex>=3)&&rows.some(row=>row.id===viewerId))podium.push({position:ownIndex<0?null:ownIndex+1,rank:ranked[ownIndex]?.rank??null,label:'شما',self:true});
 return podium;
}

async function courseLeague(q,user,course,finishExpired){
 const exams=(await q.all(`SELECT x.id,x.title,x.closes_at,l.weight,COALESCE(s.show_results,1) AS released
  FROM nova_exam_league l JOIN nova_exams x ON x.id=l.exam_id LEFT JOIN nova_exam_settings s ON s.exam_id=x.id
  WHERE x.course_id=? AND x.status='published' ORDER BY x.closes_at,x.id`,[course.id])).map(e=>({...e,weight:Number(e.weight)}));
 const closed=exams.length>0&&exams.every(e=>Date.parse(e.closes_at)<=Date.now());
 const ready=closed&&exams.every(e=>Number(e.released)===1);
 const info={courseId:course.id,courseTitle:course.title,exams:exams.map(e=>({id:e.id,title:e.title,weight:e.weight})),state:!exams.length?'empty':ready?'released':closed?'unreleased':'in_progress'};
 // No student standings before all important exam results are released.
 if(user.role==='student'&&!ready)return {...info,own:null,standings:[]};
 const members=await q.all("SELECT u.id,u.name FROM nova_enrollments n JOIN nova_users u ON u.id=n.user_id WHERE n.course_id=? AND n.status='active' AND u.active=1 AND u.role='student'",[course.id]);
 if(!exams.length)return {...info,rows:[],ranked:0,memberCount:members.length};
 for(const e of exams)if(Date.parse(e.closes_at)<=Date.now())await finishExpired(q,e.id);
 const attempts=await q.all(`SELECT a.user_id,a.exam_id,a.score,a.submitted_at FROM nova_exam_attempts a
  JOIN nova_exams x ON x.id=a.exam_id JOIN nova_exam_league l ON l.exam_id=x.id
  JOIN nova_enrollments n ON n.course_id=x.course_id AND n.user_id=a.user_id AND n.status='active'
  WHERE x.course_id=? AND x.status='published' AND a.submitted_at IS NOT NULL`,[course.id]);
 const rows=rankRows(members,exams,attempts),ranked=closed?rows.filter(x=>x.rank!==null).length:0;
 if(user.role==='student'){
  const own=rows.find(x=>x.id===user.id);
  return {...info,ranked,standings:studentStandings(rows,user.id,course.id),own:own?{rank:own.rank,score:own.score,tier:own.tier,completed:own.completed}:null};
 }
 return {...info,ranked,memberCount:members.length,rows:closed?rows:rows.map(x=>({...x,rank:null,tier:null,score:null}))};
}
module.exports={courseLeague,rankRows,studentStandings};
