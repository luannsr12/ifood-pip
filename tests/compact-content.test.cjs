const test=require('node:test');
const assert=require('node:assert/strict');
test('compact courier identity uses first name and only the second initial',()=>{
  const {courierName}=require('../src/compact-content');
  assert.equal(courierName('Mariana Aparecida dos Santos'),'Mariana A.');
  assert.equal(courierName(' Ana S. '),'Ana S.');
  assert.equal(courierName('João'),'João');
  assert.equal(courierName('Érica oliveira'),'Érica O.');
  assert.equal(courierName(''),'');
});
