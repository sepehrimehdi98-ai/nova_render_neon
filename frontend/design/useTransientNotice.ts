import {useEffect,useState} from 'react';
export function useTransientNotice(duration=8000){const [notice,setNotice]=useState('');useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),duration);return()=>clearTimeout(timer)},[notice,duration]);return [notice,setNotice] as const;}
