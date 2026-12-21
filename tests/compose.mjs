import {spawnSync} from 'node:child_process';
const windows=process.platform==='win32';
const program=windows?'wsl':'docker';
const prefix=windows?['-d','Ubuntu-24.04','--exec','docker']:[];
export function compose(args,input){
  const result=spawnSync(program,[...prefix,'compose','-f','compose.yaml','-f','compose.profiles.yaml','--profile','full',...args],
    {encoding:'utf8',input,timeout:120000,maxBuffer:8*1024*1024});
  if(result.error||result.status!==0)throw new Error(result.stderr||result.stdout||result.error?.message||'Docker Compose failed');
  return result.stdout;
}
export function containerNode(service,source){
  return JSON.parse(compose(['exec','-T',service,'node','-'],source));
}
