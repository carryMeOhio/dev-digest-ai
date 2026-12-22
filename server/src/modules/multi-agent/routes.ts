import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AgentEstimates, MultiAgentRun, MultiAgentRunRequest } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { MultiAgentService } from './service.js';
import { START_RATE_LIMIT } from './constants.js';

/**
 * Multi-agent review module.
 *   POST /pulls/:id/multi-agent-run   start 2-10 agents under one multi-run (409 if one is active)
 *   GET  /multi-agent-runs/:id        one multi-run with columns + disagreement groups
 *   GET  /pulls/:id/multi-agent       latest multi-run of a PR (or null)
 *   GET  /pulls/:id/agent-estimates   per-agent time/cost estimates
 */
export default async function multiAgentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new MultiAgentService(app.container);

  app.post(
    '/pulls/:id/multi-agent-run',
    {
      schema: { params: IdParams, body: MultiAgentRunRequest, response: { 200: MultiAgentRun } },
      config: { rateLimit: START_RATE_LIMIT },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.start(workspaceId, req.params.id, req.body.agent_ids, req.log);
    },
  );

  app.get(
    '/multi-agent-runs/:id',
    { schema: { params: IdParams, response: { 200: MultiAgentRun } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  app.get(
    '/pulls/:id/multi-agent',
    { schema: { params: IdParams, response: { 200: MultiAgentRun.nullable() } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.latest(workspaceId, req.params.id);
    },
  );

  app.get(
    '/pulls/:id/agent-estimates',
    { schema: { params: IdParams, response: { 200: AgentEstimates } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.estimates(workspaceId, req.params.id);
    },
  );
}
