import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { demoPassword, origin } from './client.mjs';

const output=new URL('../artifacts/demo/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.goto(origin);
  await page.getByLabel('Password').fill(demoPassword);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:'Operations overview'}).waitFor();
  const screens=[
    ['/fleet','Fleet explorer','fleet-explorer'],
    ['/dependencies?vehicle=AMR-002','Upstream relationships','dependency-explorer'],
    ['/system','Service availability','system-health'],
    ['/simulation','Send a scenario','simulation'],
  ];
  if(process.argv.includes('--search'))screens.push(['/events?q=overtemperature','Event explorer','event-search']);
  for(const [path,heading,file] of screens){
    await page.goto(origin+path);
    await page.getByRole('heading',{name:heading,exact:true}).waitFor();
    if(file==='event-search')await page.getByRole('button',{name:'Drive motor overtemperature',exact:true}).first().waitFor();
    if(file==='dependency-explorer')await page.getByRole('button',{name:/Bulk Storage charging bus/}).click();
    await page.screenshot({path:fileURLToPath(new URL(file+'.png',output)),fullPage:true,animations:'disabled'});
  }
}finally{await browser.close();}
