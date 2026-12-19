import fs from 'node:fs';
import { parse as parseYaml } from 'yaml';
import type {
  CiExport,
  CiExportInput,
  CiFile,
  CiInstallation,
  CiRefreshResult,
  CiRun,
  CiTabData,
  GitHubClient,
  Verdict,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, ConfigError } from '../../platform/errors.js';
import { activeSkills } from '../reviews/skills.js';
import {
  ARTIFACT_NAME,
  CI_BRANCH,
  MAX_ARTIFACT_BYTES,
  MAX_WORKFLOW_BYTES,
  PR_BODY,
  PR_TITLE,
  RUNNER_BUILD_COMMAND,
  RUNNER_BUNDLE_URL,
  RUNS_LIST_LIMIT,
  TAB_RUNS_LIMIT,
} from './constants.js';
import { generateFiles, workflowPath } from './generate.js';
import { toIngestRecord } from './ingest.js';
import {
  CiRepository,
  type CiRunListRow,
  type InstallationWithLastRun,
  type RepoRow,
} from './repository.js';

export type ReadRunnerBundle = () => string;

const defaultReadBundle: ReadRunnerBundle = () => fs.readFileSync(RUNNER_BUNDLE_URL, 'utf8');

function toInstallation(r: InstallationWithLastRun): CiInstallation {
  const i = r.installation;
  return {
    id: i.id,
    agent_id: i.agentId,
    repo: i.repo,
    target_type: i.targetType,
    installed_at: i.installedAt.toISOString(),
    status: i.status,
    agent_version: i.agentVersion,
    triggers: i.triggers as CiInstallation['triggers'],
    post_as: i.postAs as CiInstallation['post_as'],
    last_run_status: r.lastRunStatus,
    last_run_at: r.lastRunAt ? r.lastRunAt.toISOString() : null,
  };
}

function toRun(r: CiRunListRow): CiRun {
  return {
    id: r.id,
    ci_installation_id: r.ciInstallationId,
    pr_number: r.prNumber,
    ran_at: r.ranAt ? r.ranAt.toISOString() : null,
    status: r.status,
    findings_count: r.findingsCount,
    cost_usd: r.costUsd,
    github_url: r.githubUrl,
    source: r.source,
    agent: r.agentName,
    duration_s: r.durationMs === null ? null : r.durationMs / 1000,
    verdict: r.verdict as Verdict | null,
    repo: r.repo,
  };
}

export class CiService {
  private repo: CiRepository;

  constructor(
    private container: Container,
    private readRunnerBundle: ReadRunnerBundle = defaultReadBundle,
  ) {
    this.repo = new CiRepository(container.db);
  }

  /** Shared guard + file generation. No GitHub call, no DB write. */
  private async prepare(workspaceId: string, agentId: string, input: CiExportInput) {
    const agent = await this.container.agentsRepo.getById(workspaceId, agentId);
    if (!agent) throw new AppError('agent_not_found', 'Agent not found', 404);
    const repo = await this.repo.findRepoByFullName(workspaceId, input.repo);
    if (!repo) throw new AppError('repo_not_found', 'Repository not found', 404);
    if (agent.provider !== 'openrouter') {
      throw new AppError(
        'provider_not_supported',
        'CI export supports OpenRouter agents only',
        422,
      );
    }

    let bundle: string;
    try {
      bundle = this.readRunnerBundle();
    } catch {
      throw new AppError(
        'runner_bundle_missing',
        `Runner bundle not built. Run: ${RUNNER_BUILD_COMMAND}`,
        500,
      );
    }

    const links = activeSkills(await this.container.agentsRepo.linkedSkills(agent.id));
    const files = generateFiles({
      agent,
      skills: links.map((l) => ({ name: l.skill.name, body: l.skill.body })),
      runnerBundle: bundle,
      triggers: input.triggers,
      postAs: input.post_as,
    });
    return { agent, repo, files };
  }

  async preview(workspaceId: string, agentId: string, input: CiExportInput): Promise<CiFile[]> {
    return (await this.prepare(workspaceId, agentId, input)).files;
  }

  private async githubClient(): Promise<GitHubClient> {
    try {
      return await this.container.github();
    } catch (err) {
      if (err instanceof ConfigError) {
        throw new AppError(
          'github_token_missing',
          'GITHUB_TOKEN is not configured. Add it in Settings',
          400,
        );
      }
      throw err;
    }
  }

  async install(workspaceId: string, agentId: string, input: CiExportInput): Promise<CiExport> {
    const { agent, repo, files: generated } = await this.prepare(workspaceId, agentId, input);
    const wfPath = workflowPath(agent.name);

    if (input.workflow !== undefined) {
      if (Buffer.byteLength(input.workflow, 'utf8') > MAX_WORKFLOW_BYTES) {
        throw new AppError('invalid_workflow', 'Workflow is larger than 64 KB', 422);
      }
      try {
        parseYaml(input.workflow);
      } catch {
        throw new AppError('invalid_workflow', 'Workflow is not valid YAML', 422);
      }
    }
    const files = generated.map((f) =>
      f.path === wfPath && input.workflow !== undefined ? { ...f, contents: input.workflow } : f,
    );

    const github = await this.githubClient();
    const ref = { owner: repo.owner, name: repo.name };
    let prUrl: string | null;
    try {
      const existing = await github.findOpenPr(ref, CI_BRANCH);
      await github.commitFiles(ref, {
        branch: CI_BRANCH,
        base: repo.defaultBranch,
        message: PR_TITLE,
        files: files.map((f) => ({ path: f.path, contents: f.contents })),
        resetToBase: !existing,
      });
      prUrl = existing
        ? existing.url
        : (
            await github.openPullRequest(ref, {
              title: PR_TITLE,
              head: CI_BRANCH,
              base: repo.defaultBranch,
              body: PR_BODY,
            })
          ).url;
    } catch (err) {
      throw new AppError('github_error', err instanceof Error ? err.message : 'GitHub error', 502);
    }

    const row = await this.repo.upsertInstallation({
      agentId: agent.id,
      repo: input.repo,
      workflowFile: wfPath,
      agentVersion: agent.version,
      triggers: input.triggers,
      postAs: input.post_as,
    });
    const existingRows = await this.repo.listInstallations(workspaceId, agent.id);
    const withRun = existingRows.find((r) => r.installation.id === row.id) ?? {
      installation: row,
      lastRunStatus: null,
      lastRunAt: null,
    };
    return { installation: toInstallation(withRun), files, pr_url: prUrl };
  }

  async tab(workspaceId: string, agentId: string): Promise<CiTabData> {
    const agent = await this.container.agentsRepo.getById(workspaceId, agentId);
    if (!agent) throw new AppError('agent_not_found', 'Agent not found', 404);
    const [installs, runs] = await Promise.all([
      this.repo.listInstallations(workspaceId, agentId),
      this.repo.listRuns(workspaceId, { agentId, limit: TAB_RUNS_LIMIT }),
    ]);
    return { installations: installs.map(toInstallation), runs: runs.map(toRun) };
  }

  async runs(workspaceId: string): Promise<CiRun[]> {
    const rows = await this.repo.listRuns(workspaceId, { limit: RUNS_LIST_LIMIT });
    return rows.map(toRun);
  }

  /** Pull completed workflow runs back from GitHub. Zero LLM calls. */
  async refresh(workspaceId: string): Promise<CiRefreshResult> {
    const github = await this.githubClient();
    const installations = await this.repo.listGhaInstallations(workspaceId);
    let ingested = 0;
    try {
      for (const inst of installations) {
        if (!inst.workflowFile) continue;
        const [owner, name] = inst.repo.split('/');
        if (!owner || !name) continue;
        const ref = { owner, name };
        const runs = await github.listWorkflowRuns(ref, inst.workflowFile);
        const known = await this.repo.existingRunIds(runs.map((r) => String(r.id)));
        const fresh = runs
          .filter((r) => !known.has(String(r.id)))
          .sort((a, b) => Date.parse(a.ranAt) - Date.parse(b.ranAt));
        for (const run of fresh) {
          const artifact = await github.getRunArtifact(ref, run.id, ARTIFACT_NAME, {
            maxBytes: MAX_ARTIFACT_BYTES,
          });
          const record = toIngestRecord(run, artifact);
          if (await this.repo.ingestRun({ installation: inst, run, record })) ingested++;
        }
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('github_error', err instanceof Error ? err.message : 'GitHub error', 502);
    }
    return { ingested };
  }
}

export type { RepoRow };
