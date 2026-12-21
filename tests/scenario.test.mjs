import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../apps/simulator/scenario.mjs';

test('generator is deterministic and groups only the documented shared scenario',()=>{
  const settings={seed:12,startMs:1735000000000,frames:5,count:32};
  const readings=generate(settings);
  assert.deepEqual(readings,generate(settings));
  assert.equal(new Set(readings.map(row=>row.eventId)).size,160);
  const critical=readings.filter(row=>row.temperature>=82);
  assert.deepEqual([...new Set(critical.map(row=>row.vehicle))],['AMR-002','AMR-007','AMR-012']);
  assert.equal(new Set(critical.map(row=>row.correlationId)).size,1);
  assert.ok(readings.some(row=>row.schemaVersion===1));
  assert.ok(readings.some(row=>row.schemaVersion===2&&row.firmware));
});

test('tenant runs and separate demonstration runs use separate event identities',()=>{
  const settings={seed:12,startMs:1735000000000,frames:1,count:1};
  const [a]=generate(settings);
  const [b]=generate({...settings,org:'boreal'});
  const [c]=generate({...settings,run:'another'});
  assert.equal(new Set([a.eventId,b.eventId,c.eventId]).size,3);
});
