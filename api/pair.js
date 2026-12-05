import { BlobError, BlobPreconditionFailedError, del, get, put } from '@vercel/blob';
import { handlePairing } from '../hosting/pairing.mjs';

const roomStore = {
  async read(key) {
    const result = await get(key, { access: 'private', useCache: false });
    if (result?.statusCode !== 200) return null;
    return { room: await new Response(result.stream).json(), revision: result.blob.etag };
  },

  async write(key, room, revision) {
    try {
      await put(key, JSON.stringify(room), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: !!revision,
        ...(revision ? { ifMatch: revision } : {}),
        ttlDays: 1,
      });
      return true;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError ||
          (!revision && error instanceof BlobError && /already exists/i.test(error.message))) return false;
      throw error;
    }
  },

  remove: (key) => del(key),
};

export default {
  fetch(request) {
    const url = new URL(request.url);
    const action = url.searchParams.get('action') ?? url.pathname.split('/').at(-1);
    return handlePairing(request, action, roomStore);
  },
};
