// Candidate integration; invoke only after a user presses Read Aloud.
export type VoiceRole = 'student' | 'teacher';
export function voiceChunks(raw: string): string[] {
  const clean = raw.replace(/```[\s\S]*?```/g,' نمونه کد در متن پاسخ قابل مشاهده است. ')
    .replace(/https?:\/\/\S+/g,' ').replace(/\r?\n/g,' ').trim();
  const chunks: string[] = []; let chunk = '';
  for (const word of clean.split(/\s+/)) {
    if (!word) continue;
    if (word.length > 100) throw Error('متن صوتی نامعتبر است.');
    if (chunk.length + word.length + 1 > 100) { chunks.push(chunk); chunk = ''; }
    chunk += (chunk ? ' ' : '') + word;
    if (/[.!؟؛]$/.test(word)) { chunks.push(chunk); chunk = ''; }
  }
  if (chunk) chunks.push(chunk);
  return chunks.filter(x => /[آ-ی]/.test(x));
}
export async function playNovaVoice(role: VoiceRole, raw: string, signal: AbortSignal, onAudio?: (audio: HTMLAudioElement | null)=>void) {
  if (role !== 'student' && role !== 'teacher') throw Error('دسترسی مجاز نیست.');
  for (const text of voiceChunks(raw)) {
    if (signal.aborted) return;
    const response = await fetch(`/api/platform/portal/${role}/voice/synthesize`, {method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},body:JSON.stringify({text}),signal,redirect:'error'});
    if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'audio/wav') throw Error(response.status === 429 ? 'صوت مشغول است؛ متن پاسخ در دسترس است.' : 'صوت در دسترس نیست؛ متن پاسخ را بخوانید.');
    const blob = await response.blob(); if (blob.size > 2880044) throw Error('صوت نامعتبر است.');
    const url = URL.createObjectURL(blob); const audio = new Audio(url); onAudio?.(audio);
    try { await new Promise<void>((resolve,reject) => {
      const finish = () => {signal.removeEventListener('abort',cancel);audio.onended=null;audio.onerror=null;resolve();};
      const cancel = () => {audio.pause();finish();};
      audio.onended=finish; audio.onerror=()=>{signal.removeEventListener('abort',cancel);reject(Error('پخش صوت ناموفق بود.'));};
      signal.addEventListener('abort',cancel,{once:true}); if(signal.aborted){cancel();return;}
      audio.play().catch(e=>{signal.removeEventListener('abort',cancel);reject(e);});
    }); } finally { audio.pause();audio.src='';URL.revokeObjectURL(url);onAudio?.(null); }
  }
}
