/** CI export constants (no user-facing copy; the client owns that). */

export const GENERATOR_VERSION = '1';
export const CI_BRANCH = 'devdigest/ci';
export const PR_TITLE = 'Add DevDigest CI review';
export const PR_BODY =
  'Adds a DevDigest review agent to GitHub Actions.\n\n' +
  'Add the `OPENROUTER_API_KEY` repository secret before merging; `GITHUB_TOKEN` is provided by Actions.';
export const MAX_WORKFLOW_BYTES = 65536;
export const MAX_ARTIFACT_BYTES = 1_048_576;
export const ARTIFACT_NAME = 'devdigest-result';
export const RUNNER_BUNDLE_URL = new URL('../../../../agent-runner/dist/index.js', import.meta.url);
export const RUNNER_BUILD_COMMAND = 'cd agent-runner && pnpm build';

export const CI_ERROR_CODES = [
  'runner_bundle_missing',
  'provider_not_supported',
  'github_token_missing',
  'github_error',
] as const;

export const TAB_RUNS_LIMIT = 20;
export const RUNS_LIST_LIMIT = 100;
