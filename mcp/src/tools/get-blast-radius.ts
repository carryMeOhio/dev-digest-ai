import { z } from 'zod';
import { READ_ONLY, defineTool } from './types.js';

/** Placeholder: will be implemented on top of repo-intel. */
export const getBlastRadius = defineTool({
  name: 'get_blast_radius',
  description:
    "Not implemented yet. Will show code affected by a PR's changes; currently always returns an error.",
  shape: {
    repo: z.string().describe('GitHub repo as "owner/name"'),
    pr_number: z.number().int().positive(),
  },
  annotations: READ_ONLY,
  handler: async () => ({
    text: 'get_blast_radius is not implemented yet. Use get_findings for review results.',
    isError: true,
  }),
});
