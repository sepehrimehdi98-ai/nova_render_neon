import {useEffect,useId,useRef} from 'react';
import {LoginBrand} from './LoginBrand';
import './portal-error-page.css';

export type PortalError='404'|'403'|'503'|'504'|'session';

const copy = {
  '404': {number:'404', short:'PAGE NOT FOUND', reason:'صفحه پیدا نشد', title:'این صفحه دیگر اینجا نیست', text:'ممکن است پیوند تغییر کرده باشد یا نشانی درست نباشد.', primary:'بازگشت به خانه', secondary:'صفحهٔ ورود'},
  '403': {number:'403', short:'ACCESS RESTRICTED', reason:'دسترسی محدود است', title:'این صفحه برای حساب شما نیست', text:'از پنل متناسب با حساب خود وارد شوید. اگر انتظار دسترسی دارید، با مدیر سامانه هماهنگ کنید.', primary:'بازگشت به ورود', secondary:'بازگشت به خانه'},
  '503': {number:'503', short:'SERVICE UNAVAILABLE', reason:'سرویس موقتاً در دسترس نیست', title:'نووا فعلاً پاسخ نمی‌دهد', text:'ممکن است سرویس در حال راه‌اندازی باشد. کمی بعد دوباره تلاش کنید.', primary:'تلاش دوباره', secondary:'صفحهٔ ورود'},
  '504': {number:'504', short:'GATEWAY TIMEOUT', reason:'پاسخ سرویس دیر رسید', title:'دریافت پاسخ بیش از حد طول کشید', text:'نووا به‌موقع از سرور پاسخ نگرفت. چند لحظه صبر کنید و دوباره تلاش کنید.', primary:'تلاش دوباره', secondary:'صفحهٔ ورود'},
  session: {number:'401', short:'SESSION EXPIRED', reason:'نشست به پایان رسیده', title:'دوباره وارد نووا شوید', text:'مدت اعتبار ورود شما به پایان رسیده است. برای ادامه، دوباره وارد حساب شوید.', primary:'ورود دوباره', secondary:null},
} as const;

export function PortalErrorPage({error,onRetry}:{error:PortalError;onRetry:()=>void}) {
  const view=copy[error];
  const title=useRef<HTMLHeadingElement>(null);
  const titleId=useId(),gradientId=useId(),maskId=useId(),patternId=useId();
  useEffect(()=>{
    const previous=document.title;
    document.title=view.title+' | نووا';
    title.current?.focus({preventScroll:true});
    return()=>{document.title=previous;};
  },[view.title]);
  return <main className="nova-status" data-portal-error={error} dir="rtl" aria-labelledby={titleId}>
    <div className="nova-status-shell">
      <header className="nova-status-bar"><LoginBrand/><span>سامانهٔ یادگیری</span></header>
      <section className="nova-status-card">
        <div className="nova-status-copy">
          <span className="nova-status-pill">{view.reason}</span>
          <h1 id={titleId} ref={title} tabIndex={-1}>{view.title}</h1>
          <p>{view.text}</p>
          <div className="nova-status-actions">
            {error==='503'||error==='504'?<button className="nova-status-primary" type="button" onClick={onRetry}>{view.primary}</button>:
              <a className="nova-status-primary" href={error==='404'?'/':'/login'}>{view.primary}</a>}
            {view.secondary&&<a className="nova-status-secondary" href={error==='403'?'/':'/login'}>{view.secondary}</a>}
          </div>
        </div>
        <div className="nova-status-art" dir="ltr" aria-hidden="true">
          <svg viewBox="0 0 500 500" fill="none" focusable="false">
            <defs>
              <pattern id={patternId} width="31" height="31" patternUnits="userSpaceOnUse"><path d="M31 0H0V31" stroke="currentColor" opacity=".21"/></pattern>
              <radialGradient id={gradientId}><stop stopColor="#fff"/><stop offset="1" stopColor="#000"/></radialGradient>
              <mask id={maskId}><rect width="500" height="500" fill={'url(#'+gradientId+')'}/></mask>
            </defs>
            <rect width="500" height="500" fill={'url(#'+patternId+')'} mask={'url(#'+maskId+')'}/>
            <circle cx="250" cy="250" r="152" stroke="currentColor" opacity=".31"/>
            <circle cx="250" cy="250" r="185" stroke="currentColor" opacity=".23" strokeDasharray="2 8"/>
            <ellipse cx="250" cy="250" rx="211" ry="81" transform="rotate(-31 250 250)" stroke="currentColor" opacity=".70"/>
            <ellipse cx="250" cy="250" rx="211" ry="81" transform="rotate(33 250 250)" stroke="currentColor" opacity=".24"/>
            <circle cx="400" cy="146" r="6" fill="currentColor"/><circle cx="400" cy="146" r="12" stroke="currentColor" opacity=".41"/>
            <circle cx="109" cy="363" r="4" fill="currentColor" opacity=".7"/>
            <path d="M84 160v18m-9-9h18m320 150v18m-9-9h18" stroke="currentColor" opacity=".35"/>
          </svg>
          <div className="nova-status-code"><strong>{view.number}</strong><span>{view.short}</span></div>
          <span className="nova-status-art-label">NOVA / STATUS</span>
        </div>
      </section>
      <footer dir="ltr">Novextech · Nova</footer>
    </div>
  </main>;
}
