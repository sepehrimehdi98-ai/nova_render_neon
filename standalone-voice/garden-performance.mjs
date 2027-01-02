import {writeFile,mkdir} from 'node:fs/promises';import {createServer} from 'vite';import {chromium} from 'playwright';import assert from 'node:assert/strict';
const dir='garden-screens';await mkdir(dir,{recursive:true});const server=await createServer({server:{host:'127.0.0.1',port:4178,strictPort:true}});await server.listen();const browser=await chromium.launch({args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const report=[],shots={};
const modes=[{count:24000,dpr:.6},{count:12000,dpr:.65},{count:6000,dpr:.72},{count:3000,dpr:.8}];
const path=(tier,bench)=>'http://127.0.0.1:4178/garden-gallery.html?mode=original&count='+tier.count+'&dpr='+tier.dpr+'&bench='+Number(bench);
async function visible(page,shot){return page.evaluate(async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const a=ctx.getImageData(0,0,c.width,c.height).data;let colored=0,center=0,bright=0,brightTeal=0;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){let i=4*(y*c.width+x);const max=Math.max(a[i],a[i+1],a[i+2]),min=Math.min(a[i],a[i+1],a[i+2]);const isCenter=x>c.width*.2&&x<c.width*.8&&y>c.height*.2&&y<c.height*.8;if(max-min>18&&max>42){colored++;if(isCenter)center++;}if(isCenter&&max>190&&min>65){bright++;if(a[i+1]>a[i]+12&&a[i+2]>a[i]+7)brightTeal++;}}return {colored,center,bright,brightTeal,area:c.width*c.height};},shot.toString('base64'));}
try{
 for(const tier of modes){
  const page=await browser.newPage({viewport:{width:720,height:540},deviceScaleFactor:1});
  const errs=[];page.on('pageerror',e=>errs.push(String(e)));page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text().slice(0,400))});
  try{
   await page.goto(path(tier,true));await page.waitForFunction(()=>Number(document.querySelector('canvas').dataset.frames)>4,{},{timeout:30000});
   await page.evaluate(()=>window.setGarden('speaking',.82));await page.waitForTimeout(600);
   await page.evaluate(()=>window.startBenchmark());await page.waitForTimeout(3000);const stats=await page.evaluate(()=>window.finishBenchmark());
   const field=page.locator('.field');const shot=await field.screenshot({timeout:40000});const px=await visible(page,shot);
   const still=await page.screenshot({timeout:40000});shots[tier.count]=still;const data=await page.locator('canvas').evaluate(e=>({...e.dataset}));
   assert.ok(px.center>400&&px.bright>50,JSON.stringify(px));assert.ok(Number(data.energy)>.35);assert.deepEqual(errs,[]);
   const row={...stats,px,data};report.push(row);console.log('PERF',JSON.stringify(row));await page.evaluate(()=>window.disposeGarden());
  }catch(e){report.push({...tier,error:String(e),errors:errs});console.log('FAIL',tier,String(e));}
  finally{await page.close();}
 }
 const good=report.filter(x=>!x.error);assert.ok(good.length>0);
 const baseline=good[0];const choices=good.filter(x=>x.px.brightTeal>=baseline.px.brightTeal*.45&&x.px.center>=baseline.px.center*.55);
 const fastest=(choices.length?choices:good).sort((a,b)=>b.actualFps-a.actualFps)[0];
 await writeFile(dir+'/baseline-'+baseline.count+'.png',shots[baseline.count]);if(fastest.count!==baseline.count)await writeFile(dir+'/selected-'+fastest.count+'.png',shots[fastest.count]);
 await writeFile(dir+'/metrics.json',JSON.stringify({report,fastest:fastest.count,decision:'Software renderer only; cannot establish real device FPS'},null,2));
 const page=await browser.newPage({viewport:{width:720,height:540},deviceScaleFactor:1,recordVideo:{dir,size:{width:720,height:540}}});
 await page.goto(path(fastest,false));await page.waitForFunction(()=>Number(document.querySelector('canvas').dataset.frames)>2,{},{timeout:25000});await page.evaluate(()=>window.setGarden('listening',.2));await page.waitForTimeout(900);await page.evaluate(()=>window.setGarden('thinking',0));await page.waitForTimeout(900);await page.evaluate(()=>window.setGarden('speaking',.82));await page.waitForTimeout(1000);await page.evaluate(()=>window.setGarden('listening',0));await page.waitForTimeout(700);await page.evaluate(()=>window.disposeGarden());const video=page.video();await page.close();if(video)await video.saveAs(dir+'/selected-'+fastest.count+'-motion.webm');
 console.log('SELECTED',JSON.stringify(fastest));
}finally{await browser.close();await server.close();}
