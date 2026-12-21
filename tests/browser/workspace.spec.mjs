import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { demoPassword } from '../../scripts/client.mjs';

const review=process.env.STRATA_CAPTURE_REVIEW==='1';
const artifacts=new URL(review?'../../artifacts/review/':'../../artifacts/demo/',import.meta.url);
const evidence=new URL(review?'../../docs/evidence/review/':'../../docs/evidence/',import.meta.url);
await mkdir(artifacts,{recursive:true});
await mkdir(evidence,{recursive:true});

async function enter(page,email='engineer@atlas.test'){
  await page.goto('/');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(demoPassword);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Operations overview'})).toBeVisible();
  await expect(page.getByText('32',{exact:true}).or(page.getByText('8',{exact:true})).first()).toBeVisible({timeout:12000});
}
async function capture(page,name){
  await page.screenshot({path:new URL(name+'.png',artifacts).pathname.replace(/^\/(?=[A-Z]:)/i,''),fullPage:true,animations:'disabled'});
}
test('operator overview, keyboard command search and fleet inspection',async({page})=>{
  await enter(page);
  await expect(page.getByRole('heading',{name:'Facility view'})).toBeVisible();
  for(const width of [1366,1440,1920,1024,390]){
    await page.setViewportSize({width,height:900});
    const dimensions=await page.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));
    expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport);
    await capture(page,'overview-'+width);
  }
  await page.setViewportSize({width:1440,height:1000});
  const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  await writeFile(new URL('axe-overview.json',evidence),JSON.stringify({violations:audit.violations},null,2));
  expect(audit.violations.map(issue=>issue.id)).toEqual([]);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button',{name:'Fleet explorer',exact:true}).click();
  await page.getByRole('textbox',{name:'Filter fleet'}).fill('AMR-002');
  await page.getByRole('link',{name:'AMR-002',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Telemetry history'})).toBeVisible();
  await capture(page,'fleet-detail');
});
test('seeded incident renders stable historical evidence and operable playback',async({page})=>{
  await enter(page);
  await page.getByRole('navigation').getByRole('link',{name:'Incidents',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Incident workspace'})).toBeVisible();
  await capture(page,'incident-queue');
  await page.getByRole('link',{name:'Drive motor overtemperature'}).first().click();
  await expect(page.getByRole('heading',{name:'Incident timeline'})).toBeVisible();
  await capture(page,'incident-detail');
  await page.getByRole('link',{name:'Open replay'}).click();
  await expect(page.getByRole('heading',{name:'Incident replay'})).toBeVisible();
  await page.getByRole('slider',{name:/Recorded timestamps/}).press('End');
  await expect(page.getByRole('heading',{name:'Recorded state'})).toBeVisible();
  await page.getByRole('button',{name:'Restart'}).click();
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
  await page.getByRole('button',{name:'Pause'}).click();
  await capture(page,'incident-replay');
});
test('viewer cannot send simulations from the console',async({page})=>{
  await enter(page,'viewer@atlas.test');
  await page.getByRole('navigation').getByRole('link',{name:'Simulation'}).click();
  await expect(page.getByRole('button',{name:'Motor overtemperature'})).toBeDisabled();
});
test('3D canvas and map fallback share the fleet context',async({page})=>{
  await enter(page);
  await page.getByRole('button',{name:'3D',exact:true}).click();
  await expect(page.locator('.three canvas')).toBeVisible();
  await page.getByRole('button',{name:'Reset camera'}).click();
  await expect(page.locator('.three canvas')).toBeVisible();
  await capture(page,'facility-3d');
  await page.getByRole('button',{name:'Map',exact:true}).click();
  await expect(page.getByRole('group',{name:/Facility floor plan/})).toBeVisible();
});
test('unavailable WebGL returns to the accessible facility map',async({page})=>{
  await page.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      return kind.startsWith('webgl')?null:Reflect.apply(original,this,[kind,...args]);
    };
  });
  await enter(page);
  await page.getByRole('button',{name:'3D',exact:true}).click();
  await expect(page.getByText('WebGL is unavailable. The facility map remains available.')).toBeVisible();
  await expect(page.getByRole('group',{name:/Facility floor plan/})).toBeVisible();
});
