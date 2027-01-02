import type {OrbState} from './vendor/voiceorbs/lib/orb-state';
export function mapAuraPhase(phase:string):OrbState{
 switch(phase){case 'loading':case 'preparing_audio':return 'connecting';case 'transcribing':case 'thinking':return 'thinking';case 'listening':return 'listening';case 'speaking':return 'speaking';case 'unavailable':return 'error';default:return 'idle';}
}
export function auraLevel(phase:string,level:number){return (phase==='listening'||phase==='speaking')&&Number.isFinite(level)?Math.max(0,Math.min(1,level)):0;}
export function auraSize(width:number,height:number,viewportWidth:number,viewportHeight:number){return Math.max(2,Math.floor(Math.min(width,height,viewportWidth<600?282:340,viewportHeight*.38)));}
