// /api/hockey on Netlify: the broom hockey top 10 (see ../hockey-board.mjs),
// kept in a Netlify Blobs store. Locally, build.mjs --serve answers /api/hockey
// itself with a stand-in store.
import { getStore } from '@netlify/blobs';
import { handle } from '../hockey-board.mjs';

const KEY = 'top10';

export default async (req) => {
  const blobs = getStore({ name: 'hockey', consistency: 'strong' });
  return handle(req, {
    async load() {
      const got = await blobs.getWithMetadata(KEY, { type: 'json' });
      return got && { data: got.data, etag: got.etag };
    },
    async save(data, etag) {
      const { modified } = await blobs.setJSON(KEY, data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
      return modified;
    },
  });
};

export const config = { path: '/api/hockey' };
