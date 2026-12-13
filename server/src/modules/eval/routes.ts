import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CreateEvalRunInput,
  EvalCase,
  EvalCaseInput,
  EvalCaseList,
  EvalCompare,
  EvalCompareQuery,
  EvalDashboard,
  EvalRunDetail,
  EvalRunList,
  EvalRunsQuery,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { EvalCaseService } from './case-service.js';
import { EvalRunService } from './run-service.js';
import { EvalDashboardService } from './dashboard-service.js';
import { EVAL_RUN_RATE_LIMIT } from './constants.js';

const Ok = z.object({ ok: z.literal(true) });
const RunStarted = z.object({ id: z.string() });

/**
 * Eval module: user eval cases, runs, compare, dashboard.
 * Static paths (`/eval-runs/compare`, `/eval/dashboard`) are registered before `:id` ones.
 */
export default async function evalRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const cases = new EvalCaseService(app.container);
  const runs = new EvalRunService(app.container);
  const dashboard = new EvalDashboardService(app.container);

  app.post(
    '/findings/:id/eval-case',
    { schema: { params: IdParams, response: { 201: EvalCase } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const out = await cases.createFromFinding(workspaceId, req.params.id);
      return reply.status(201).send(out);
    },
  );

  app.get(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, response: { 200: EvalCaseList } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return cases.listForAgent(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, body: EvalCaseInput, response: { 201: EvalCase } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const out = await cases.createManual(workspaceId, req.params.id, req.body);
      return reply.status(201).send(out);
    },
  );

  app.get(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return cases.get(workspaceId, req.params.id);
    },
  );

  app.put(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: EvalCaseInput, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return cases.update(workspaceId, req.params.id, req.body);
    },
  );

  app.delete(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: Ok } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return cases.delete(workspaceId, req.params.id);
    },
  );

  app.post(
    '/eval-cases/:id/confirm',
    { schema: { params: IdParams, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return cases.confirm(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-runs',
    {
      schema: {
        params: IdParams,
        body: CreateEvalRunInput.default({}),
        response: { 202: RunStarted },
      },
      config: {
        rateLimit: {
          ...EVAL_RUN_RATE_LIMIT,
          keyGenerator: async (req: { raw?: unknown }) =>
            (await app.container.auth.currentWorkspace(req as never)).id,
        },
      },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const out = await runs.start(workspaceId, req.params.id, req.body ?? {}, req.log);
      return reply.status(202).send(out);
    },
  );

  app.get(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, querystring: EvalRunsQuery, response: { 200: EvalRunList } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return runs.list(workspaceId, req.params.id, req.query.days);
    },
  );

  app.get(
    '/eval-runs/compare',
    { schema: { querystring: EvalCompareQuery, response: { 200: EvalCompare } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return runs.compare(workspaceId, req.query.a, req.query.b);
    },
  );

  app.get(
    '/eval-runs/:id',
    { schema: { params: IdParams, response: { 200: EvalRunDetail } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return runs.get(workspaceId, req.params.id);
    },
  );

  app.get('/eval/dashboard', { schema: { response: { 200: EvalDashboard } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return dashboard.get(workspaceId);
  });
}
