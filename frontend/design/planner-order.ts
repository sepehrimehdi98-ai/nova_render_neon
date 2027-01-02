export type PlanOrderRow={id:string;source?:string;position?:number|null;starts_at?:string};
export function mergePlannerOrder(all:PlanOrderRow[],visibleIds:string[]):string[]{
 const full=all.filter(p=>p.source==='personal').slice().sort((a,b)=>(a.position??100000)-(b.position??100000)||String(a.starts_at||'').localeCompare(String(b.starts_at||''))).map(p=>p.id);
 const known=new Set(full),set=new Set(visibleIds);
 if(set.size!==visibleIds.length||visibleIds.some(id=>!known.has(id)))return [];
 let i=0;return full.map(id=>set.has(id)?visibleIds[i++]:id);
}
