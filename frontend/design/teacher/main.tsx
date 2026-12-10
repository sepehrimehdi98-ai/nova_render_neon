import {createRoot} from 'react-dom/client';
import Login from './Login';
import PortalEntry from '../PortalEntry';
import PlatformShell from '../PlatformShell';
import './index.css';

createRoot(document.getElementById('root')!).render(<PortalEntry
  role="teacher"
  login={signIn=><Login signIn={signIn} onLogin={()=>location.assign('/')}/>}
  loadApp={async()=>{const {Dashboard}=await import('./App');return <PlatformShell role="teacher"><Dashboard/></PlatformShell>;}}
/>);
