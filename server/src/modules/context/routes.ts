import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  ContextAttachments,
  ContextAttachmentsUpdate,
  ContextDocContent,
  ContextDocList,
  ContextDocQuery,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ProjectContextService } from './service.js';

/**
 * Project-context module (no LLM calls):
 *   GET  /repos/:id/context/docs           → tracked Markdown docs
 *   GET  /repos/:id/context/docs/content   → one doc's content (?path=)
 *   POST /repos/:id/context/rescan         → force a fresh scan
 *   GET|PUT /agents/:id/context/:repoId    → attached docs for an agent
 *   GET|PUT /skills/:id/context/:repoId    → attached docs for a skill
 */
const OwnerRepoParams = z.object({ id: z.string().uuid(), repoId: z.string().uuid() });

export default async function contextRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ProjectContextService(app.container);

  app.get(
    '/repos/:id/context/docs',
    { schema: { params: IdParams, response: { 200: ContextDocList } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.list(workspaceId, req.params.id);
    },
  );

  app.get(
    '/repos/:id/context/docs/content',
    {
      schema: { params: IdParams, querystring: ContextDocQuery, response: { 200: ContextDocContent } },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.content(workspaceId, req.params.id, req.query.path);
    },
  );

  app.post(
    '/repos/:id/context/rescan',
    { schema: { params: IdParams, response: { 200: ContextDocList } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.rescan(workspaceId, req.params.id);
    },
  );

  app.get(
    '/agents/:id/context/:repoId',
    { schema: { params: OwnerRepoParams, response: { 200: ContextAttachments } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getAgentAttachments(workspaceId, req.params.id, req.params.repoId);
    },
  );

  app.put(
    '/agents/:id/context/:repoId',
    {
      schema: {
        params: OwnerRepoParams,
        body: ContextAttachmentsUpdate,
        response: { 200: ContextAttachments },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.setAgentAttachments(workspaceId, req.params.id, req.params.repoId, req.body.paths);
    },
  );

  app.get(
    '/skills/:id/context/:repoId',
    { schema: { params: OwnerRepoParams, response: { 200: ContextAttachments } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getSkillAttachments(workspaceId, req.params.id, req.params.repoId);
    },
  );

  app.put(
    '/skills/:id/context/:repoId',
    {
      schema: {
        params: OwnerRepoParams,
        body: ContextAttachmentsUpdate,
        response: { 200: ContextAttachments },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.setSkillAttachments(workspaceId, req.params.id, req.params.repoId, req.body.paths);
    },
  );
}
