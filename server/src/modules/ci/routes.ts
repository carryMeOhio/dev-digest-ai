import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CiExport,
  CiExportInput,
  CiFile,
  CiRefreshResult,
  CiRun,
  CiTabData,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { CiService } from './service.js';

/**
 * CI module: export an agent to GitHub Actions and ingest results back.
 *
 *   POST /agents/:id/export-ci/preview  → CiFile[] (no GitHub call, no write)
 *   POST /agents/:id/export-ci          → CiExport (opens/updates the devdigest/ci PR)
 *   GET  /agents/:id/ci                 → CiTabData
 *   GET  /ci/runs                       → CiRun[] (latest 100)
 *   POST /ci/runs/refresh               → CiRefreshResult
 */
export default async function ciRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new CiService(app.container);

  app.post(
    '/agents/:id/export-ci/preview',
    {
      schema: { params: IdParams, body: CiExportInput, response: { 200: z.array(CiFile) } },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.preview(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/agents/:id/export-ci',
    { schema: { params: IdParams, body: CiExportInput, response: { 200: CiExport } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.install(workspaceId, req.params.id, req.body);
    },
  );

  app.get(
    '/agents/:id/ci',
    { schema: { params: IdParams, response: { 200: CiTabData } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.tab(workspaceId, req.params.id);
    },
  );

  app.get('/ci/runs', { schema: { response: { 200: z.array(CiRun) } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.runs(workspaceId);
  });

  app.post(
    '/ci/runs/refresh',
    { schema: { response: { 200: CiRefreshResult } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.refresh(workspaceId);
    },
  );
}
