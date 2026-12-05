const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const maxBytes = 2 * 1024 * 1024;
const lifetime = 2 * 60 * 60 * 1000;

function randomString(characters, length) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) =>
    characters[byte % characters.length],
  ).join('');
}

const newToken = () => randomString('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', 32);
const jsonError = (error, status) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

async function readJson(request) {
  if (Number(request.headers.get('Content-Length')) > maxBytes || !request.body) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  try {
    const data = JSON.parse(await new Blob(chunks).text());
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

async function createRoom(store) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomString(alphabet, 8);
    const host = newToken();
    const expires = Date.now() + lifetime;
    const room = { host, tablet: null, ink: [], version: 0, expires };
    if (await store.write(`pair/${code}`, room)) {
      return Response.json({ code, token: host }, { status: 201 });
    }
  }
  return jsonError('Pairing is busy. Try again in a moment.', 503);
}

function validInk(ink) {
  return Array.isArray(ink) && ink.every((stroke) => (
    stroke && /^#[a-f0-9]{6}$/i.test(stroke.color) &&
    (stroke.tool === 'pen' || stroke.tool === 'eraser') &&
    Array.isArray(stroke.points) && stroke.points.every((point) =>
      Array.isArray(point) && point.length === 3 &&
      point.every((number) => Number.isFinite(number) && number >= 0 && number <= 1),
    )
  ));
}

async function useRoom(store, action, body) {
  const code = String(body.code ?? '').toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) return jsonError('Enter a valid pairing code.', 400);
  if (action === 'ink' && !validInk(body.ink)) return jsonError('Invalid ink data.', 400);
  const key = `pair/${code}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const object = await store.read(key);
    if (!object) return jsonError('Pairing code not found or expired.', 404);
    const { room, revision } = object;
    if (room.expires <= Date.now()) {
      await store.remove(key);
      return jsonError('Pairing code expired.', 404);
    }
    const role = body.token === room.host ? 'host' : room.tablet && body.token === room.tablet ? 'tablet' : null;
    if (action !== 'join' && !role) return jsonError('This device is no longer paired.', 403);

    let result = {};
    if (action === 'join') {
      if (room.tablet) return jsonError('A tablet is already connected to this code.', 409);
      room.tablet = newToken();
      result = { code, token: room.tablet };
    } else if (action === 'status') {
      result = { connected: !!room.tablet, version: room.version };
      if (role === 'host' && body.version !== room.version) result.ink = room.ink;
      return Response.json(result);
    } else if (action === 'ink' && role === 'tablet') {
      room.ink = body.ink;
      room.version++;
      result = { version: room.version };
    } else if (action === 'leave') {
      if (role === 'host') {
        await store.remove(key);
        return Response.json({});
      }
      room.tablet = null;
    } else {
      return jsonError('Invalid pairing action.', 400);
    }

    const saved = await store.write(key, room, revision);
    if (saved) return Response.json(result);
  }
  return jsonError('This room changed. Try the request again.', 503);
}

export async function handlePairing(request, action, store) {
  if (request.method !== 'POST' || !['create', 'join', 'ink', 'status', 'leave'].includes(action)) {
    return jsonError('Page not found.', 404);
  }
  const origin = request.headers.get('Origin');
  const requestSite = request.headers.get('Sec-Fetch-Site');
  if (requestSite === 'cross-site' || (origin && origin !== new URL(request.url).origin)) {
    return jsonError('Cross-site pairing requests are not accepted.', 403);
  }
  const body = await readJson(request);
  if (!body) return jsonError('Invalid request or request exceeds the size limit.', 400);
  try {
    const response = action === 'create' ? await createRoom(store) : await useRoom(store, action, body);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    console.error('Pairing storage request failed', error?.constructor?.name);
    return jsonError('Could not reach pairing storage. Try again shortly.', 503);
  }
}
