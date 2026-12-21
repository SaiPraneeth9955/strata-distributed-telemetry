import { cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const directory=await mkdtemp(join(tmpdir(),'strata-fresh-'));
const excludes=new Set(['.git','.env','node_modules','dist','test-results','artifacts','__pycache__','playwright-report','.pytest_cache']);
await cp(root,directory,{recursive:true,filter:path=>!relative(root,path).split(sep).some(part=>excludes.has(part))});
console.log(directory);
