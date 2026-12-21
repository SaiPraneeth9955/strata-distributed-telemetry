import { readFile } from 'node:fs/promises';
const env=Object.fromEntries((await readFile(new URL('../.env',import.meta.url),'utf8')).split(/\r?\n/)
  .filter(line=>line.includes('=')).map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1)]));
export const origin=process.env.STRATA_URL??'http://127.0.0.1:'+(env.STRATA_PORT??8080);
export const demoPassword=process.env.DEMO_PASSWORD??env.DEMO_PASSWORD;
export const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function request(path,{token,body,method='GET',headers={},...options}={}){
  return fetch(origin+'/api'+path,{...options,method,headers:{
    ...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers
  },body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});
}
export async function json(path,options){
  const response=await request(path,options);
  if(!response.ok)throw new Error(path+' returned '+response.status+' '+await response.text());
  return response.json();
}
export const login=email=>json('/auth/login',{method:'POST',body:{email,password:demoPassword}});
export const ingest=(org,body)=>json('/ingest/'+org,{token:env.INGEST_TOKEN,method:'POST',body});
export const ingestResponse=(org,body)=>request('/ingest/'+org,{token:env.INGEST_TOKEN,method:'POST',body});
export async function until(check,{timeout=30000,interval=350}={}){
  const started=performance.now();
  while(performance.now()-started<timeout){
    const value=await check();
    if(value)return value;
    await sleep(interval);
  }
  throw new Error('Condition did not become true within '+timeout+' ms');
}
