import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createNoticeBacking, NOTICE_SHEET_Z } from '../three/noticeSheet';

test('the blank paper behind a notice cannot flicker through its print', () => {
  const backing = createNoticeBacking(0.21, 0.297, (r) => r);
  const front = new THREE.Box3().setFromObject(backing).max.z;
  // Depth step of a 24-bit buffer (near plane 0.05 m) from the far end of the room
  const step = 11 ** 2 / (0.05 * 2 ** 24);
  assert.ok(NOTICE_SHEET_Z - front > step * 4);
  assert.equal(backing.receiveShadow, true);
});
