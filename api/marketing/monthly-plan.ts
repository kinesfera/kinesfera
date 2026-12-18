import {
  handleGenerateMonthlyPlan,
  type NodeApiRequest,
  type NodeApiResponse
} from '../_lib/aiHandlers.js';

export default async function handler(req: NodeApiRequest, res: NodeApiResponse) {
  await handleGenerateMonthlyPlan(req, res);
}
