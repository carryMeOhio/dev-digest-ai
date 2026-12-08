import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrBriefRecord } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { BriefService } from './service.js';
import { GENERATE_RATE_LIMIT } from './constants.js';

/**
 * Brief module: the persisted, on-demand PR brief.
 *
 *   GET  /pulls/:id/brief           → PrBriefRecord, 404 pr_not_found | brief_not_found
 *   POST /pulls/:id/brief/generate  → one LLM call; 409 brief_in_progress while one runs;
 *                                     a generation failure is a 200 with status:'failed'
 *                                     (nothing is persisted on failure)
 */
export default async function briefRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new BriefService(app.container);

  app.get(
    '/pulls/:id/brief',
    { schema: { params: IdParams, response: { 200: PrBriefRecord } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  app.post(
    '/pulls/:id/brief/generate',
    {
      schema: { params: IdParams, response: { 200: PrBriefRecord } },
      config: { rateLimit: GENERATE_RATE_LIMIT },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.generate(workspaceId, req.params.id, req.log);
    },
  );
}
