import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {api,labels,type Row,type User} from './api';
export const Session=createContext<{user:User;courseId:string;setCourseId:(id:string)=>void;notify:(s:string)=>void;refreshUser:()=>Promise<void>;logout:()=>Promise<void>}>({} as never);
export const useSession=()=>useContext(Session);
export function useResource<T=Row>(path:string){const [data,setData]=useState<T|null>(null);const [error,setError]=useState('');const [loading,setLoading]=useState(true);const [version,setVersion]=useState(0);useEffect(()=>{if(path!=='/courses')return;const change=()=>setVersion(v=>v+1);window.addEventListener('nova:courses-changed',change);return()=>window.removeEventListener('nova:courses-changed',change)},[path]);useEffect(()=>{if(!path){setData(null);setLoading(false);setError('');return}const c=new AbortController();setLoading(true);setError('');setData(null);api<T>(path,undefined,c.signal).then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[path,version]);return {data,error,loading,reload:()=>setVersion(v=>v+1),setData};}
export function Panel({title,children,action,className=''}:{title?:string;children:ReactNode;action?:ReactNode;className?:string}){return <section className={'card live-panel '+className}>{title&&<div className="section-top"><h2>{title}</h2>{action}</div>}{children}</section>}
export function State({resource,children}:{resource:{loading:boolean;error:string;reload:()=>void};children:ReactNode}){return resource.loading?<div className="live-empty" role="status"><span className="loader"/>در حال دریافت اطلاعات…</div>:resource.error?<div className="notice error" role="alert">{resource.error}<button className="btn secondary" onClick={resource.reload}>تلاش دوباره</button></div>:<>{children}</>}
export function Action({children,run,className='primary',disabled=false}:{children:ReactNode;run:()=>Promise<unknown>;className?:string;disabled?:boolean}){const [busy,setBusy]=useState(false);const {notify}=useSession();return <button type="button" className={'btn '+className} disabled={busy||disabled} onClick={async()=>{if(busy)return;setBusy(true);try{await run()}catch(e){notify(e instanceof Error?e.message:'عملیات انجام نشد.')}finally{setBusy(false)}}}>{busy?'در حال انجام…':children}</button>}
export function Tag({value}:{value:string}){return <span className={'chip '+(value==='published'||value==='approved'||value==='completed'?'green':value==='rejected'||value==='blocked'?'red':'purple')}>{labels[value]||value}</span>}
export function Empty({children}:{children:ReactNode}){return <div className="live-empty">{children}</div>}
export function Field({label,children}:{label:string;children:ReactNode}){return <label className="live-field"><span>{label}</span>{children}</label>}
export function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const dialog=useRef<HTMLElement>(null),opener=useRef<HTMLElement|null>(typeof document==='undefined'?null:document.activeElement as HTMLElement),closeRef=useRef(onClose);
 closeRef.current=onClose;
 useEffect(()=>{
  const el=dialog.current;if(!el)return;
  const enabled=()=>Array.from(el.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"]')).filter(node=>{
   if(node.tabIndex<0||node.matches(':disabled')||node.closest('[inert],[hidden]')||!node.getClientRects().length)return false;
   const collapsed=node.closest('details:not([open])');if(collapsed&&!collapsed.querySelector('summary')?.contains(node))return false;
   return getComputedStyle(node).visibility!=='hidden';
  });
  const activeModal=()=>Array.from(document.querySelectorAll('.live-modal[role=dialog]')).at(-1)===el&&!document.querySelector('dialog[open]');
  const focusFirst=()=>{(enabled()[0]||el).focus()};
  const onKey=(e:KeyboardEvent)=>{
   if(!activeModal())return;
   if(e.key==='Escape'){e.preventDefault();closeRef.current();return}
   if(e.key!=='Tab')return;
   const nodes=enabled(),first=nodes[0],last=nodes[nodes.length-1],active=document.activeElement;
   if(!first){e.preventDefault();el.focus();return}
   if(!el.contains(active)||!nodes.includes(active as HTMLElement)){e.preventDefault();(e.shiftKey?last:first).focus()}
   else if(e.shiftKey&&active===first){e.preventDefault();last.focus()}
   else if(!e.shiftKey&&active===last){e.preventDefault();first.focus()}
  };
  const keepFocus=(e:FocusEvent)=>{if(activeModal()&&!el.contains(e.target as Node))focusFirst()};
  focusFirst();document.addEventListener('keydown',onKey);document.addEventListener('focusin',keepFocus);
  return()=>{document.removeEventListener('keydown',onKey);document.removeEventListener('focusin',keepFocus);if(opener.current?.isConnected)opener.current.focus()};
 },[]);
 return <div className="live-modal-backdrop"><section ref={dialog} className="card live-modal" role="dialog" aria-modal="true" tabIndex={-1} aria-label={title}><header><h2>{title}</h2><button className="btn ghost" onClick={onClose}>بستن ×</button></header>{children}</section></div>
}
