import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { setFlowerLight } from '../three/flowerLight';
import { buildLightProp, droopGeometry, findVaseRim } from '../three/smallPropMesh';

function flowerInVase(): THREE.Group {
  const root = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial();
  const add = (name: string, g: THREE.BufferGeometry, y: number, m: THREE.Material = stemMat) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.position.y = y;
    root.add(mesh);
  };
  add('Vase', new THREE.CylinderGeometry(0.02, 0.02, 0.07, 64, 40), 0.035, new THREE.MeshStandardMaterial());
  add('Stem', new THREE.CylinderGeometry(0.002, 0.002, 0.07, 8, 20), 0.105);
  add('Petal', new THREE.SphereGeometry(0.02, 12, 12), 0.16);
  return root;
}

test('a small prop becomes one mesh per material with fewer triangles and the same outline', async () => {
  await new Promise((r) => setTimeout(r, 100)); // simplifier start-up
  const root = flowerInVase();
  const light = buildLightProp(root);
  assert.equal(light?.parts.length, 2);
  const vase = light!.parts[0].geometry;
  assert.ok(vase.index!.count < 64 * 40 * 6);
  vase.computeBoundingBox();
  assert.ok(Math.abs(vase.boundingBox!.max.y - 0.07) < 1e-4);
  assert.ok(Math.abs(vase.boundingBox!.max.x - 0.02) < 2e-4);
});

test('the flower nods towards +X while the vase stays put', () => {
  const root = flowerInVase();
  const rim = findVaseRim(root)!;
  assert.ok(Math.abs(rim.y - 0.07) < 1e-6);
  const [vase, flower] = buildLightProp(root)!.parts.map((p) => droopGeometry(p.geometry, rim, 60));
  assert.ok(vase.boundingBox!.max.x < 0.0205);
  assert.ok(flower.boundingBox!.max.x > 0.04);
  assert.ok(flower.boundingBox!.max.y < 0.18);
  root.getObjectByName('Vase')!.name = 'Cup';
  assert.equal(findVaseRim(root), null);
});

test('the light on the flower leaves the vase alone and can be changed', () => {
  const root = flowerInVase();
  const rim = findVaseRim(root)!;
  const [vase, flower] = buildLightProp(root)!.parts.map(({ geometry }) => {
    const bent = droopGeometry(geometry, rim, 60);
    setFlowerLight(bent, geometry, rim, 0.9);
    setFlowerLight(bent, geometry, rim, 0.5);
    assert.equal(geometry.getAttribute('flowerLight'), undefined);
    return Array.from(bent.getAttribute('flowerLight').array);
  });
  assert.ok(vase.every((v) => v === 0));
  assert.ok(flower.filter((v) => v === 0.5).length > flower.length * 0.8);
});
