const fs=require('node:fs');const path=require('node:path');
const target=process.argv[2]?path.resolve(process.argv[2],'python'):path.join(__dirname,'../backend/dist/python');fs.mkdirSync(target,{recursive:true});
const {gzipSync}=require('node:zlib');
const source=path.join(__dirname,'../frontend/node_modules/pyodide');
for(const name of fs.readdirSync(source)){if(/\.(wasm|zip|js|mjs|json)$/.test(name)&&!name.includes('package'))fs.copyFileSync(path.join(source,name),path.join(target,name));}
for(const name of fs.readdirSync(target)){if(!/\.(wasm|js|mjs|json)$/.test(name))continue;const raw=fs.readFileSync(path.join(target,name)),compressed=gzipSync(raw,{level:9});if(compressed.length<raw.length*.9)fs.writeFileSync(path.join(target,name+'.gz'),compressed);}
const version=JSON.parse(fs.readFileSync(path.join(source,'package.json'),'utf8')).version;const versioned=path.join(target,version);fs.mkdirSync(versioned,{recursive:true});for(const name of fs.readdirSync(target)){const file=path.join(target,name);if(fs.statSync(file).isFile())fs.copyFileSync(file,path.join(versioned,name));}
console.log('Offline Python assets copied, versioned and compressed.');

const fastSource=path.join(__dirname,'../frontend/node_modules/@micropython/micropython-webassembly-pyscript'),fastVersion=JSON.parse(fs.readFileSync(path.join(fastSource,'package.json'),'utf8')).version,fastTarget=path.join(target,'fast',fastVersion);fs.mkdirSync(fastTarget,{recursive:true});
for(const name of ['micropython.mjs','micropython.wasm']){const raw=fs.readFileSync(path.join(fastSource,name));fs.writeFileSync(path.join(fastTarget,name),raw);fs.writeFileSync(path.join(fastTarget,name+'.gz'),gzipSync(raw,{level:9}));}
console.log('Lightweight MicroPython assets copied.');
