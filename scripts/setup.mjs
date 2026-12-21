import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const makeSecret = () => randomBytes(32).toString('hex');
const template = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const values = ['MYSQL_PASSWORD','MYSQL_ROOT_PASSWORD','JWT_SECRET','INGEST_TOKEN','WORKFLOW_TOKEN'];
const local = template.split(/\r?\n/).map(line => values.includes(line.split('=')[0])
  ? line.split('=')[0] + '=' + makeSecret()
  : line).join('\n');
try {
  await writeFile(new URL('../.env', import.meta.url), local, { flag: 'wx', mode: 0o600 });
  console.log('Created .env with project-local secrets.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Existing .env kept.');
}
