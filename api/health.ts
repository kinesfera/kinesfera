import { handleHealth, type NodeApiRequest, type NodeApiResponse } from './_lib/aiHandlers.js';

export default async function handler(req: NodeApiRequest, res: NodeApiResponse) {
  await handleHealth(req, res);
}
