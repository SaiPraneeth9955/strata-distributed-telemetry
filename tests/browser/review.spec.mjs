import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {demoPassword,login,json} from '../../scripts/client.mjs';

const artifacts=new URL('../../artifacts/review/',import.meta.url);
const evidence=new URL('../../docs/evidence/review/',import.meta.url);
await mkdir(artifacts,{recursive:true});await mkdir(evidence,{recursive:true});
async function enter(page,email='engineer@atlas.test'){
  await page.goto('/');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(demoPassword);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Operations overview'})).toBeVisible();
}
async function audit(page,key){
  const {violations}=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  await writeFile(new URL(key+'-axe.json',evidence),JSON.stringify(violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),null,2));
  await page.screenshot({path:fileURLToPath(new URL(key+'.png',artifacts)),animations:'disabled'});
  expect(violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
}
for(const [path,heading,key] of [
  ['/','Operations overview','overview'],['/fleet','Fleet explorer','fleet'],['/incidents','Incident workspace','incidents'],
  ['/dependencies?vehicle=AMR-002','Dependency explorer','dependencies'],
  ['/events?q=overtemperature','Event explorer','events'],['/system','System health','system'],
  ['/simulation','Simulation controls','simulation'],['/admin','User administration','accounts']
]){
  test('reviews '+heading+' on desktop and mobile',async({page})=>{
    await enter(page,path==='/admin'?'admin@atlas.test':undefined);
    await page.goto(path);
    await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
    await expect(page.getByRole('main')).not.toHaveText(/loading account|connecting to strata/i);
    await audit(page,key);
    await page.setViewportSize({width:390,height:844});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({path:fileURLToPath(new URL(key+'-390.png',artifacts)),animations:'disabled'});
  });
}
test('reviews historical investigation and a controlled search error',async({page})=>{
  const {accessToken:token}=await login('engineer@atlas.test');
  const incident=(await json('/incidents',{token})).find(item=>item.vehicle==='AMR-002');
  expect(incident).toBeTruthy();
  await enter(page);
  await page.goto('/incidents/'+incident.id);
  await expect(page.getByRole('heading',{name:'Investigation',exact:true})).toBeVisible();
  await audit(page,'investigation');
  await page.getByRole('link',{name:/Open replay/i}).click();
  await expect(page.getByRole('heading',{name:'Incident replay',exact:true})).toBeVisible();
  await audit(page,'replay');
  await page.route('**/api/events*',route=>route.fulfill({status:503,contentType:'application/json',
    body:JSON.stringify({message:'Search profile is unavailable'})}));
  await page.goto('/events');
  await expect(page.getByRole('alert')).toContainText('Search profile is unavailable');
});

test('administrator creates and disables an account in the console',async({page})=>{
  await enter(page,'admin@atlas.test');
  await page.getByRole('link',{name:'User administration'}).click();
  const suffix=randomUUID().slice(0,8);
  const name='Browser QA '+suffix;
  await page.getByLabel('Name',{exact:true}).fill(name);
  await page.getByLabel('Email',{exact:true}).fill('browserqa-'+suffix+'@atlas.test');
  await page.getByLabel('Initial password').fill('Review-'+randomUUID());
  await page.getByRole('button',{name:'Save account'}).click();
  await expect(page.getByRole('status').filter({hasText:'Account saved.'})).toBeVisible();
  await page.getByRole('button',{name:'Edit '+name}).click();
  await page.getByRole('checkbox',{name:'Account enabled'}).uncheck();
  await page.getByRole('button',{name:'Save account'}).click();
  await expect(page.getByRole('row').filter({hasText:name})).toContainText('Disabled');
});
