import {writeFile,mkdir} from 'node:fs/promises';import {createServer} from 'vite';import {chromium} from 'playwright';import assert from 'node:assert/strict';
const dir='garden-screens';await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:4178,strictPort:true}});await server.listen();const browser=await chromium.launch({args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];const report=[];
try{
 for(const mode of ['original','white','optical']){
  const page=await browser.newPage({viewport:{width:720,height:540},deviceScaleFactor:1,recordVideo:{dir,size:{width:720,height:540}}});
  page.on('pageerror',e=>errors.push(mode+': '+e));page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',mode,m.text().slice(0,800))});page.on('requestfailed',r=>console.log('REQUEST',r.url(),r.failure()));
  try{
   await page.goto('http://127.0.0.1:4178/garden-gallery.html?mode='+mode);
   await page.waitForFunction(()=>typeof window.setGarden==='function'&&Number(document.querySelector('canvas').dataset.frames)>2,{},{timeout:25000});
   const field=page.locator('.field');await page.waitForTimeout(600);
   for(const [phase,energy] of [['listening',.18],['thinking',.9],['preparing_audio',0],['speaking',.82],['listening',0]]){
    await page.evaluate(([p,l])=>window.setGarden(p,l),[phase,energy]);
    await page.waitForTimeout(750);
    const shot=await field.screenshot();const px=await page.evaluate(async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const a=ctx.getImageData(0,0,c.width,c.height).data;let count=0,center=0;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){let i=4*(y*c.width+x);const max=Math.max(a[i],a[i+1],a[i+2]),min=Math.min(a[i],a[i+1],a[i+2]);if(max-min>18&&max>42){count++;if(x>c.width*.2&&x<c.width*.8&&y>c.height*.2&&y<c.height*.8)center++;}}return {count,center,area:c.width*c.height};},shot.toString('base64'));
    assert.ok(px.count>400&&px.center>180,mode+' '+phase+' '+JSON.stringify(px));
    const data=await page.locator('canvas').evaluate(e=>({...e.dataset}));
    assert.ok(phase==='thinking'?Number(data.energy)<.25:phase==='speaking'?Number(data.energy)>.35:true,mode+' '+phase+' energy '+data.energy);
    await page.screenshot({path:dir+'/'+mode+'-'+phase+'-'+energy+'.png'});report.push({mode,phase,energy,px,data});console.log('VISIBLE',JSON.stringify(report[report.length-1]));
   }
   await page.evaluate(()=>window.disposeGarden());
  }catch(e){errors.push(mode+': '+e);await page.screenshot({path:dir+'/'+mode+'-failure.png'}).catch(()=>{});}
  finally{const v=page.video();await page.close();if(v)await v.saveAs(dir+'/'+mode+'-motion.webm');}
 }
 await writeFile(dir+'/metrics.json',JSON.stringify({report,errors},null,2));
 if(errors.length){console.log('ERRORS',errors);throw new Error('one or more variants failed');}
}finally{await browser.close();await server.close();}
