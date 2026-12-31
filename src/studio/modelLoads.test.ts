import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadIntoHost } from './modelLoads';

function host() {
  const models = new Set<string>();
  return { models, hasModel: (id: string) => models.has(id) };
}

test('a model is read once, and again when the engine was replaced', async () => {
  let current = host();
  let reads = 0;
  const load = async (h: ReturnType<typeof host>) => {
    reads++;
    h.models.add('chair');
  };
  await loadIntoHost('chair', () => current, load);
  await loadIntoHost('chair', () => current, load);
  assert.equal(reads, 1);
  current = host();
  await loadIntoHost('chair', () => current, load);
  assert.equal(reads, 2);
  assert.ok(current.hasModel('chair'));
});

test('an engine replaced during the read gets the model too, even if that read failed', async () => {
  for (const fails of [false, true]) {
    let current = host();
    const first = current;
    await loadIntoHost('chair', () => current, async (h) => {
      if (h === first) {
        current = host();
        if (fails) throw new Error('disposed');
      }
      h.models.add('chair');
    });
    assert.ok(current !== first && current.hasModel('chair'));
  }
});

test('a real failure is reported, and the next try reads again', async () => {
  const only = host();
  await assert.rejects(loadIntoHost('chair', () => only, async () => { throw new Error('broken'); }), /broken/);
  await loadIntoHost('chair', () => only, async (h) => h.models.add('chair'));
  assert.ok(only.hasModel('chair'));
});
