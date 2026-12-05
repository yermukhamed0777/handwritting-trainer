import assert from 'node:assert/strict';
import test from 'node:test';
import { handlePairing } from '../hosting/pairing.mjs';

function memoryStore() {
  const records = new Map();
  let version = 0;
  return {
    read: async (key) => structuredClone(records.get(key)),
    async write(key, room, revision) {
      if (records.get(key)?.revision !== revision) return false;
      records.set(key, { room: structuredClone(room), revision: ++version });
      return true;
    },
    remove: async (key) => records.delete(key),
  };
}

test('pairing shares ink only with the authorized host and ends on disconnect', async () => {
  const store = memoryStore();
  async function send(action, data, status = 200) {
    const request = new Request(`https://example.test/api/pair/${action}`, {
      method: 'POST',
      headers: { Origin: 'https://example.test', 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const response = await handlePairing(request, action, store);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    return response.json();
  }

  const host = await send('create', {}, 201);
  const tablet = await send('join', { code: host.code });
  await send('join', { code: host.code }, 409);
  await send('status', { code: host.code }, 403);
  const ink = [{ tool: 'pen', color: '#30272a', points: [[.5, .6, .7]] }];
  await send('ink', { ...tablet, ink });
  assert.deepEqual(await send('status', { ...host, version: -1 }), { connected: true, ink, version: 1 });
  assert.deepEqual(await send('status', { ...host, version: 1 }), { connected: true, version: 1 });
  await send('leave', tablet);
  await send('leave', host);
  await send('status', host, 404);
});
