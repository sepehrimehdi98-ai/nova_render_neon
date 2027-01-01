'use strict';
const {createHash}=require('node:crypto');
/** Volatile LRU only for a verified backend, exact approved speech, same session.
 * No persistent user audio, no cross-session reuse, no bypass of trial quotas. */
class VoiceCache{
 constructor({maxBytes=6*1024*1024,maxEntries=48,ttl=10*60*1000,now=Date.now}={}){this.maxBytes=maxBytes;this.maxEntries=maxEntries;this.ttl=ttl;this.now=now;this.bytes=0;this.entries=new Map();}
 key(scope,text){return createHash('sha256').update(scope).update('\0').update(text).digest('hex');}
 drop(k){const e=this.entries.get(k);if(e){this.entries.delete(k);this.bytes-=e.wav.length;}}
 purge(){const n=this.now();for(const [k,e] of this.entries)if(e.expires<=n)this.drop(k);}
 get(scope,text){this.purge();const k=this.key(scope,text),e=this.entries.get(k);if(!e||e.scope!==scope)return null;this.entries.delete(k);this.entries.set(k,e);return Buffer.from(e.wav);}
 set(scope,text,wav){this.purge();if(!Buffer.isBuffer(wav)||wav.length>Math.min(this.maxBytes,768*1024)||wav.length<4844)return false;const k=this.key(scope,text);this.drop(k);while(this.entries.size>=this.maxEntries||this.bytes+wav.length>this.maxBytes){const next=this.entries.keys().next();if(next.done)return false;this.drop(next.value);}const e={scope,wav:Buffer.from(wav),expires:this.now()+this.ttl};this.entries.set(k,e);this.bytes+=wav.length;return true;}
 clearScope(scope){for(const [k,e] of this.entries)if(e.scope===scope)this.drop(k);}
}
module.exports={VoiceCache};
