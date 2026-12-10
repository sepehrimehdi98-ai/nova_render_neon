import AdminLogin from './Login';
import PlatformShell from '../PlatformShell';
import PortalEntry from '../PortalEntry';
import {createRoot} from 'react-dom/client';
import './index.css';

createRoot(document.getElementById('root')!).render(<PortalEntry
  role="admin"
  login={signIn=><AdminLogin signIn={signIn} onEnter={()=>location.assign('/')}/>}
  loadApp={async()=>{const {default:App}=await import('./App');return <PlatformShell role="admin"><App/></PlatformShell>;}}
/>);
