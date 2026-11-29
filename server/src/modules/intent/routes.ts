import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrIntentRecord } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { IntentService } from './service.js';
import { REFRESH_RATE_LIMIT } from './constants.js';

/**
 * Intent module — the derived "what did the author mean to do" record.
 *
 *   GET  /pulls/:id/intent          → PrIntentRecord, or 404 intent_not_found
 *   POST /pulls/:id/intent/refresh  → force a recompute; 409 intent_disabled when
 *                                     the setting is off; an LLM failure is a 200
 *                                     with status:'failed'
 */
export default async function intentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new IntentService(app.container);

  app.get(
    '/pulls/:id/intent',
    { schema: { params: IdParams, response: { 200: PrIntentRecord } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  app.post(
    '/pulls/:id/intent/refresh',
    {
      schema: { params: IdParams, response: { 200: PrIntentRecord } },
      config: { rateLimit: REFRESH_RATE_LIMIT },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.refresh(workspaceId, req.params.id);
    },
  );
}
