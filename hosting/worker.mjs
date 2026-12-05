// The Sites build bundles pairing.mjs and prepends static assets.
async function cleanExpired(bucket) {
  const { objects } = await bucket.list({ prefix: 'pair/', limit: 100, include: ['customMetadata'] });
  const expired = objects.filter((object) => Number(object.customMetadata?.expires) <= Date.now());
  if (expired.length) await bucket.delete(expired.map((object) => object.key));
}

function roomStore(bucket, ctx) {
  return {
    async read(key) {
      const object = await bucket.get(key);
      return object && { room: await object.json(), revision: object.httpEtag };
    },
    async write(key, room, revision) {
      const onlyIf = revision ? { 'If-Match': revision } : { 'If-None-Match': '*' };
      const saved = await bucket.put(key, JSON.stringify(room), {
        onlyIf: new Headers(onlyIf),
        customMetadata: { expires: String(room.expires) },
      });
      if (saved && !revision) ctx.waitUntil(cleanExpired(bucket).catch(() => {}));
      return !!saved;
    },
    remove: (key) => bucket.delete(key),
  };
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if ((request.method === 'GET' || request.method === 'HEAD') && Object.hasOwn(assets, pathname)) {
      const { type, body } = assets[pathname];
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: {
          'Content-Type': type,
          'Cache-Control': pathname.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const match = /^\/api\/pair\/(create|join|ink|status|leave)$/.exec(pathname);
    if (!match) return jsonError('Page not found.', 404);
    if (!env.BUCKET) return jsonError('Pairing storage is temporarily unavailable.', 503);
    return handlePairing(request, match[1], roomStore(env.BUCKET, ctx));
  },
};
