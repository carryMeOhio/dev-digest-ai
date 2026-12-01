import { z } from 'zod';
import { AgentList } from '../api/schemas.js';
import { capText } from './format.js';
import { guard } from './tool-errors.js';
import { defineTool, READ_ONLY } from './types.js';

export const listAgents = defineTool({
  name: 'list_agents',
  description:
    'List DevDigest review agents (id, name, model, enabled). Pass an id or name to run_agent_on_pull_request.',
  shape: {},
  annotations: READ_ONLY,
  handler: (_args: z.infer<z.ZodObject<{}>>, { api }) =>
    guard(async () => {
      const agents = await api.get('/agents', AgentList);
      if (agents.length === 0) return { text: 'No agents configured in DevDigest.' };
      const lines = agents.map(
        (a) => `${a.id} · ${a.name} · ${a.model} · ${a.enabled ? 'enabled' : 'disabled'}`,
      );
      return { text: capText(`Agents (${agents.length}):\n${lines.join('\n')}`) };
    }),
});
