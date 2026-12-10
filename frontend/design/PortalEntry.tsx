import {useEffect,useRef,useState,type ReactNode} from 'react';
import {api,ApiError,type Role,type User} from '../src/live/api';
import {forgetPortalSession,hadPortalSession,rememberPortalSession} from '../src/live/portal-session';
import {PortalErrorPage,type PortalError} from './PortalErrorPage';
import routes from './portal-routes.json';

type Credentials={username:string;password:string};
export type PortalSignIn=(credentials:Credentials)=>Promise<unknown>;
type EntryState = {kind:'loading'|'login'|'app'} | {kind:'error';error:PortalError;operation:'navigation'|'login'} | {kind:'blocked';message:string};

async function entryRequest(path:'/login'|'/me', data?:Credentials) {
  const request = new AbortController();
  // Give the portal gateway time to return a real 504. A client timeout is not an HTTP status.
  const timer = setTimeout(()=>request.abort(),35_000);
  try {
    return await api<{user:User}>(path,data,request.signal);
  } catch (error) {
    if(request.signal.aborted) throw new ApiError(0,'زمان انتظار به پایان رسید. اتصال را بررسی و دوباره تلاش کنید.');
    throw error;
  } finally {clearTimeout(timer);}
}

function identify(error:unknown):PortalError|undefined {
  if(!(error instanceof ApiError)) return;
  if(error.status===403&&error.code==='PORTAL_ACCESS_DENIED') return '403';
  if(error.status===503) return '503';
  if(error.status===504) return '504';
}

function currentRoute(role:Role) {
  let path:string;
  try { path=decodeURIComponent(location.pathname).replace(/\/+$/,'')||'/'; }
  catch { return {path:'',valid:false,exam:false}; }
  const page=new URLSearchParams(location.search).get('page')||'';
  const config:{paths:string[];pages:string[]}=routes[role];
  const valid=config.paths.includes(path)&&(path!=='/'||role==='student'||!page||config.pages.includes(page));
  const exam=role==='student'?path==='/exams':role==='teacher'&&path==='/'&&page==='exams';
  return {path,valid,exam};
}

export default function PortalEntry({role, login, loadApp}:{role:Role;login:(signIn:PortalSignIn)=>ReactNode;loadApp:()=>Promise<ReactNode>}) {
  const [state,setState]=useState<EntryState>({kind:'loading'});
  const [app,setApp]=useState<ReactNode>(null);
  const revision=useRef(0);
  async function enter() {
    const version=++revision.current;
    const route=currentRoute(role);
    if(!route.valid){setState({kind:'error',error:'404',operation:'navigation'});return;}
    if(route.path==='/login'){setState({kind:'login'});return;}
    // Existing student routes distinguish exact paths. Normalize only known aliases.
    if(location.pathname!==route.path){location.replace(route.path+location.search+location.hash);return;}
    setState({kind:'loading'});
    try {
      const session=await entryRequest('/me');
      if(revision.current!==version)return;
      if(session.user?.role!==role||!session.user.id)throw new Error('پاسخ بررسی حساب معتبر نبود.');
      rememberPortalSession(role);
    } catch(error) {
      if(revision.current!==version)return;
      if(error instanceof ApiError&&error.status===401){
        const expired=error.code==='SESSION_REQUIRED'&&hadPortalSession(role);
        // Keep the hint for a later non-exam entry, but never render a status page here.
        if(expired&&!route.exam){
          forgetPortalSession(role);
          setState({kind:'error',error:'session',operation:'navigation'});
        }else setState({kind:'login'});
        return;
      }
      const page=identify(error);
      if(page&&!route.exam)setState({kind:'error',error:page,operation:'navigation'});
      else setState({kind:'blocked',message:error instanceof Error?error.message:'بررسی حساب انجام نشد.'});
      return;
    }
    try {
      const view=await loadApp();
      if(revision.current!==version)return;
      setApp(view);setState({kind:'app'});
    } catch {
      if(revision.current===version)setState({kind:'blocked',message:'صفحه بارگذاری نشد. لطفاً صفحه را تازه‌سازی کنید.'});
    }
  }
  useEffect(()=>{
    // Only document entry, not requests made by a rendered screen.
    void enter();
    return()=>{revision.current++;};
  },[]);
  useEffect(()=>{
    // Re-check restored error pages, but never reload a working screen (especially an exam).
    if(state.kind!=='error'||state.error==='404')return;
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)void enter();};
    window.addEventListener('pageshow',restore);
    return()=>window.removeEventListener('pageshow',restore);
  },[state]);
  const signIn:PortalSignIn=async data=>{
    const version=++revision.current;
    try {
      const session=await entryRequest('/login',data);
      if(session.user?.role!==role||!session.user.id)throw new Error('پاسخ ورود معتبر نبود.');
      rememberPortalSession(role);
      return session;
    } catch(error) {
      const page=identify(error);
      if(revision.current===version&&page&&!currentRoute(role).exam)setState({kind:'error',error:page,operation:'login'});
      throw error;
    }
  };
  if(state.kind==='app')return app;
  if(state.kind==='login')return login(signIn);
  if(state.kind==='error')return <PortalErrorPage error={state.error} onRetry={state.operation==='login'?()=>setState({kind:'login'}):()=>void enter()} />;
  if(state.kind==='blocked')return <main className="nova-entry-inline" dir="rtl"><p role="alert">{state.message}</p><button onClick={()=>void enter()}>تلاش دوباره</button> <a href="/login">بازگشت به ورود</a></main>;
  return <main className="nova-entry-inline" dir="rtl"><p role="status">در حال بررسی حساب…</p></main>;
}
