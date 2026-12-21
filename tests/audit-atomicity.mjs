import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { json, login, request } from '../scripts/client.mjs';

const windows=process.platform==='win32';
const compose=[...(windows?['-d','Ubuntu-24.04','--exec','docker']:[]),'compose','exec','-T','mysql','sh','-c',
  'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysql -uroot --batch --skip-column-names strata'];
function execute(sql){
  const result=spawnSync(windows?'wsl':'docker',compose,{encoding:'utf8',input:sql+'\n'});
  assert.equal(result.status,0,result.stderr);
  return result.stdout.trim();
}
const {accessToken:token}=await login('engineer@atlas.test');
const candidates=await json('/incidents?vehicle=AMR-029',{token});
const target=candidates[0];
assert.ok(target,'Run tests/integration.mjs to create the isolated probe incident');
const path='/incidents/'+target.id;
const before=await json(path,{token});
const probe='strata_audit_'+crypto.randomUUID().replaceAll('-','').slice(0,12);
const marker='strata synthetic '+probe;
const countSql="SELECT COUNT(*) FROM outbox WHERE JSON_UNQUOTE(JSON_EXTRACT(payload,'$.note'))='"+marker+"';";
const outboxBefore=execute(countSql);
assert.equal(outboxBefore,'0');
execute(`DELIMITER //
CREATE TRIGGER ${probe} BEFORE INSERT ON incident_audit FOR EACH ROW
BEGIN
  IF JSON_UNQUOTE(JSON_EXTRACT(NEW.details,'$.note')) = '${marker}' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic audit write failure';
  END IF;
END//
DELIMITER ;`);
try{
  const response=await request(path,{token,method:'PATCH',body:{action:'note',version:target.version,note:marker}});
  assert.equal(response.status,500);
  const after=await json(path,{token});
  assert.equal(after.incident.version,before.incident.version);
  assert.equal(after.timeline.length,before.timeline.length);
  assert.equal(execute(countSql),outboxBefore);
  console.log(JSON.stringify({passed:true,attemptStatus:response.status,version:after.incident.version,
    auditRows:after.timeline.length,outboxMarkerRows:0,incidentId:target.id}));
}finally{
  execute('DROP TRIGGER '+probe+';');
}
