import PlatformShell from '../PlatformShell';
import PortalEntry from '../PortalEntry';
import {createRoot} from 'react-dom/client';
import LoginPage from './login/page';
import './styles.css';

createRoot(document.getElementById('root')!).render(<PortalEntry
  role="student"
  login={signIn=><LoginPage signIn={signIn}/>}
  loadApp={async()=>{const {default:App}=await import('./App');return <PlatformShell role="student"><App/></PlatformShell>;}}
/>);
