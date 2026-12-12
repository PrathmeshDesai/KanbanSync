const GITHUB_API_BASE = 'https://api.github.com';
const OWNER_REPO_REGEX = /^[a-zA-Z0-9._-]+$/;
const GIT_REF_REGEX = /^[a-zA-Z0-9._/-]+$/;
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

interface CacheEntry {
  expiresAt: number;
  data: unknown;
  nextUrl: string | null;
}

const responseCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<{ data: unknown; nextUrl: string | null }>>();

export interface GitHubRepoDetails {
  repoFullName: string;
  repoUrl: string;
  defaultBranch: string;
  description: string | null;
  starsCount: number;
  isPrivate: boolean;
}

export interface GitHubIssueSummary {
  number: number;
  title: string;
  state: 'open' | 'closed';
  url: string;
  labels: string[];
  author: string | null;
}

export interface GitHubPullRequestSummary {
  number: number;
  title: string;
  state: 'open' | 'closed' | 'merged';
  author: string | null;
  url: string;
  headBranch: string;
  baseBranch: string;
  reviewStatus: 'pending' | 'approved' | 'changes_requested';
}

export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  committedAt: string | null;
  url: string;
}

export interface GitHubWorkflowRunSummary {
  id: number;
  workflowName: string;
  status: 'queued' | 'in_progress' | 'completed' | null;
  conclusion: 'success' | 'failure' | 'cancelled' | 'skipped' | 'action_required' | null;
  branch: string | null;
  runUrl: string;
  updatedAt: string | null;
}

export class GitHubApiError extends Error {
  public readonly status: number;
  public readonly isRateLimited: boolean;
  public readonly retryAfterSeconds: number | null;
  public readonly endpoint: string;

  constructor(options: {
    message: string;
    status: number;
    endpoint: string;
    isRateLimited?: boolean;
    retryAfterSeconds?: number | null;
  }) {
    super(options.message);
    this.name = 'GitHubApiError';
    this.status = options.status;
    this.endpoint = options.endpoint;
    this.isRateLimited = options.isRateLimited ?? false;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

function resolveGitHubToken(tokenOverride?: string | null): string | undefined {
  return (
    tokenOverride?.trim() ||
    process.env.GITHUB_PUBLIC_READ_TOKEN?.trim() ||
    process.env.GITHUB_TOKEN?.trim() ||
    undefined
  );
}

function buildHeaders(tokenOverride?: string | null): Record<string, string> {
  const token = resolveGitHubToken(tokenOverride);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'KanbanSync-Backend',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

function parseNextLink(linkHeader: string | null): string | null {
  if (!linkHeader) {
    return null;
  }

  for (const part of linkHeader.split(',')) {
    const match = part.trim().match(/^<([^>]+)>;\s*rel="next"$/);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

function parseRateLimitRetrySeconds(headers: Headers): number | null {
  const retryAfter = headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.ceil(seconds);
    }
  }

  const resetEpoch = headers.get('x-ratelimit-reset');
  if (resetEpoch) {
    const resetSeconds = Number(resetEpoch);
    if (Number.isFinite(resetSeconds)) {
      const diff = Math.ceil(resetSeconds - Date.now() / 1000);
      return diff > 0 ? diff : 0;
    }
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function requestGitHubRaw(
  endpointOrUrl: string,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<{ data: unknown; nextUrl: string | null }> {
  const url = endpointOrUrl.startsWith('http')
    ? endpointOrUrl
    : `${GITHUB_API_BASE}${endpointOrUrl}`;

  const token = resolveGitHubToken(tokenOverride);
  const tokenTag = token ? token.slice(-6) : 'anon';
  const cacheKey = `${tokenTag}:${url}`;

  if (!forceRefresh) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { data: cached.data, nextUrl: cached.nextUrl };
    }

    const existingFlight = inFlightRequests.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }
  }

  const runRequest = async (): Promise<{ data: unknown; nextUrl: string | null }> => {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: buildHeaders(tokenOverride),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network failure';
      throw new GitHubApiError({
        message: `Unable to reach GitHub API at ${endpointOrUrl}: ${reason}`,
        status: 503,
        endpoint: endpointOrUrl,
      });
    }

    const rawText = await response.text();
    let parsedBody: unknown = null;

    if (rawText) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = rawText;
      }
    }

    if (!response.ok) {
      const remaining = response.headers.get('x-ratelimit-remaining');
      const apiMessage =
        isRecord(parsedBody) && typeof parsedBody.message === 'string'
          ? parsedBody.message
          : response.statusText || 'Unknown GitHub API error';

      const isRateLimited =
        response.status === 429 ||
        (response.status === 403 &&
          (remaining === '0' || /rate limit|secondary rate limit/i.test(apiMessage)));

      const retryAfterSeconds = isRateLimited
        ? parseRateLimitRetrySeconds(response.headers)
        : null;
      const retryHint =
        retryAfterSeconds !== null ? ` (retry after ~${retryAfterSeconds}s)` : '';

      throw new GitHubApiError({
        message: isRateLimited
          ? `GitHub API rate limit exceeded${retryHint}: ${apiMessage}`
          : `GitHub API error (${response.status}) at ${endpointOrUrl}: ${apiMessage}`,
        status: isRateLimited ? 429 : response.status,
        endpoint: endpointOrUrl,
        isRateLimited,
        retryAfterSeconds,
      });
    }

    const result = {
      data: parsedBody,
      nextUrl: parseNextLink(response.headers.get('link')),
    };

    responseCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: result.data,
      nextUrl: result.nextUrl,
    });

    return result;
  };

  const promise = runRequest().finally(() => {
    inFlightRequests.delete(cacheKey);
  });

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

async function fetchAllPages(
  initialEndpoint: string,
  maxPages = 5,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<unknown[]> {
  const results: unknown[] = [];
  let nextUrl: string | null = initialEndpoint;
  let pageCount = 0;

  while (nextUrl && pageCount < maxPages) {
    const page = await requestGitHubRaw(nextUrl, tokenOverride, forceRefresh);
    if (!Array.isArray(page.data)) {
      throw new GitHubApiError({
        message: `Unexpected GitHub API response shape at ${nextUrl}: expected an array`,
        status: 502,
        endpoint: nextUrl,
      });
    }
    results.push(...page.data);
    nextUrl = page.nextUrl;
    pageCount += 1;
  }

  return results;
}

export function splitRepoFullName(repoFullName: string): { owner: string; repo: string } {
  if (typeof repoFullName !== 'string') {
    throw new GitHubApiError({
      message: 'Repository name must be a string in "owner/repo" format.',
      status: 400,
      endpoint: 'validation',
    });
  }

  const trimmed = repoFullName.trim().replace(/\.git$/i, '');
  const parts = trimmed.split('/').filter(Boolean);
  const [owner, repo] = parts;

  if (
    parts.length !== 2 ||
    !owner ||
    !repo ||
    !OWNER_REPO_REGEX.test(owner) ||
    !OWNER_REPO_REGEX.test(repo)
  ) {
    throw new GitHubApiError({
      message: `Invalid repository format "${repoFullName}". Expected valid "owner/repo".`,
      status: 400,
      endpoint: 'validation',
    });
  }

  return { owner, repo };
}

export function assertValidPositiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new GitHubApiError({
      message: `Invalid ${label} "${value}". Expected a positive integer.`,
      status: 400,
      endpoint: 'validation',
    });
  }
  return value;
}

export function assertValidGitRef(ref: string, label = 'branch or SHA'): string {
  const trimmed = ref.trim();
  if (
    !trimmed ||
    trimmed.length > 255 ||
    trimmed.includes('..') ||
    trimmed.startsWith('/') ||
    trimmed.endsWith('/') ||
    !GIT_REF_REGEX.test(trimmed)
  ) {
    throw new GitHubApiError({
      message: `Invalid ${label} "${ref}".`,
      status: 400,
      endpoint: 'validation',
    });
  }
  return trimmed;
}

function parseIssueRecord(item: Record<string, unknown>): GitHubIssueSummary | null {
  if (
    typeof item.number !== 'number' ||
    typeof item.title !== 'string' ||
    typeof item.html_url !== 'string'
  ) {
    return null;
  }

  const labels = Array.isArray(item.labels)
    ? item.labels
        .map((label) => {
          if (typeof label === 'string') return label;
          if (isRecord(label) && typeof label.name === 'string') return label.name;
          return '';
        })
        .filter(Boolean)
    : [];

  const author =
    isRecord(item.user) && typeof item.user.login === 'string' ? item.user.login : null;

  return {
    number: item.number,
    title: item.title,
    state: item.state === 'closed' ? 'closed' : 'open',
    url: item.html_url,
    labels,
    author,
  };
}

export async function fetchRepositoryInfo(
  repoFullName: string,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<GitHubRepoDetails> {
  const { owner, repo } = splitRepoFullName(repoFullName);
  const endpoint = `/repos/${owner}/${repo}`;
  const { data } = await requestGitHubRaw(endpoint, tokenOverride, forceRefresh);

  if (
    !isRecord(data) ||
    typeof data.full_name !== 'string' ||
    typeof data.html_url !== 'string' ||
    typeof data.default_branch !== 'string'
  ) {
    throw new GitHubApiError({
      message: `Malformed repository payload returned from ${endpoint}`,
      status: 502,
      endpoint,
    });
  }

  return {
    repoFullName: data.full_name,
    repoUrl: data.html_url,
    defaultBranch: data.default_branch,
    description: typeof data.description === 'string' ? data.description : null,
    starsCount: typeof data.stargazers_count === 'number' ? data.stargazers_count : 0,
    isPrivate: Boolean(data.private),
  };
}

export async function fetchRepositoryIssues(
  repoFullName: string,
  state: 'open' | 'closed' | 'all' = 'open',
  maxPages = 5,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<GitHubIssueSummary[]> {
  const { owner, repo } = splitRepoFullName(repoFullName);
  const rawItems = await fetchAllPages(
    `/repos/${owner}/${repo}/issues?state=${state}&per_page=100`,
    maxPages,
    tokenOverride,
    forceRefresh
  );

  const issues: GitHubIssueSummary[] = [];

  for (const item of rawItems) {
    if (!isRecord(item) || item.pull_request !== undefined) {
      continue;
    }

    const parsed = parseIssueRecord(item);
    if (parsed) {
      issues.push(parsed);
    }
  }

  return issues;
}

export async function fetchIssueByNumber(
  repoFullName: string,
  issueNumber: number,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<GitHubIssueSummary> {
  const { owner, repo } = splitRepoFullName(repoFullName);
  const validIssueNumber = assertValidPositiveInt(issueNumber, 'issue number');
  const endpoint = `/repos/${owner}/${repo}/issues/${validIssueNumber}`;
  const { data } = await requestGitHubRaw(endpoint, tokenOverride, forceRefresh);

  if (!isRecord(data)) {
    throw new GitHubApiError({
      message: `Malformed issue payload returned from ${endpoint}`,
      status: 502,
      endpoint,
    });
  }

  if (data.pull_request !== undefined) {
    throw new GitHubApiError({
      message: `#${validIssueNumber} in ${repoFullName} is a Pull Request, not an Issue.`,
      status: 400,
      endpoint,
    });
  }

  const parsed = parseIssueRecord(data);
  if (!parsed) {
    throw new GitHubApiError({
      message: `Malformed issue fields returned from ${endpoint}`,
      status: 502,
      endpoint,
    });
  }

  return parsed;
}

function computePullRequestReviewStatus(
  rawReviews: unknown[]
): GitHubPullRequestSummary['reviewStatus'] {
  const latestByReviewer = new Map<string, 'APPROVED' | 'CHANGES_REQUESTED' | 'DISMISSED'>();
  let anonymousIndex = 0;

  for (const review of rawReviews) {
    if (!isRecord(review) || typeof review.state !== 'string') {
      continue;
    }

    const normalizedState = review.state.toUpperCase();
    if (
      normalizedState !== 'APPROVED' &&
      normalizedState !== 'CHANGES_REQUESTED' &&
      normalizedState !== 'DISMISSED'
    ) {
      continue;
    }

    const reviewerKey =
      isRecord(review.user) && typeof review.user.login === 'string'
        ? review.user.login.toLowerCase()
        : `anonymous_${anonymousIndex++}`;

    latestByReviewer.set(reviewerKey, normalizedState);
  }

  let hasApproval = false;
  for (const decision of latestByReviewer.values()) {
    if (decision === 'CHANGES_REQUESTED') {
      return 'changes_requested';
    }
    if (decision === 'APPROVED') {
      hasApproval = true;
    }
  }

  return hasApproval ? 'approved' : 'pending';
}

export async function fetchPullRequestDetails(
  repoFullName: string,
  prNumber: number,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<GitHubPullRequestSummary> {
  const { owner, repo } = splitRepoFullName(repoFullName);
  const validPrNumber = assertValidPositiveInt(prNumber, 'pull request number');
  const prEndpoint = `/repos/${owner}/${repo}/pulls/${validPrNumber}`;

  const [prResponse, rawReviews] = await Promise.all([
    requestGitHubRaw(prEndpoint, tokenOverride, forceRefresh),
    fetchAllPages(`${prEndpoint}/reviews?per_page=100`, 3, tokenOverride, forceRefresh),
  ]);

  const pr = prResponse.data;
  if (
    !isRecord(pr) ||
    typeof pr.number !== 'number' ||
    typeof pr.title !== 'string' ||
    typeof pr.html_url !== 'string' ||
    !isRecord(pr.head) ||
    typeof pr.head.ref !== 'string' ||
    !isRecord(pr.base) ||
    typeof pr.base.ref !== 'string'
  ) {
    throw new GitHubApiError({
      message: `Malformed pull request payload returned from ${prEndpoint}`,
      status: 502,
      endpoint: prEndpoint,
    });
  }

  const state: GitHubPullRequestSummary['state'] =
    pr.merged === true ? 'merged' : pr.state === 'closed' ? 'closed' : 'open';

  const author = isRecord(pr.user) && typeof pr.user.login === 'string' ? pr.user.login : null;

  return {
    number: pr.number,
    title: pr.title,
    state,
    author,
    url: pr.html_url,
    headBranch: pr.head.ref,
    baseBranch: pr.base.ref,
    reviewStatus: computePullRequestReviewStatus(rawReviews),
  };
}

export async function fetchRepositoryCommits(
  repoFullName: string,
  shaOrBranch?: string,
  maxPages = 2,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<GitHubCommitSummary[]> {
  const { owner, repo } = splitRepoFullName(repoFullName);
  const validRef =
    shaOrBranch !== undefined && shaOrBranch !== ''
      ? assertValidGitRef(shaOrBranch, 'branch or SHA')
      : undefined;

  const query = validRef
    ? `?sha=${encodeURIComponent(validRef)}&per_page=100`
    : '?per_page=100';

  const rawCommits = await fetchAllPages(
    `/repos/${owner}/${repo}/commits${query}`,
    maxPages,
    tokenOverride,
    forceRefresh
  );
  const commits: GitHubCommitSummary[] = [];

  for (const entry of rawCommits) {
    if (
      !isRecord(entry) ||
      typeof entry.sha !== 'string' ||
      typeof entry.html_url !== 'string' ||
      !isRecord(entry.commit) ||
      typeof entry.commit.message !== 'string'
    ) {
      continue;
    }

    const commitAuthor = isRecord(entry.commit.author) ? entry.commit.author : null;
    const firstLine = entry.commit.message.split('\n')[0] ?? entry.commit.message;

    commits.push({
      sha: entry.sha,
      shortSha: entry.sha.slice(0, 7),
      message: firstLine,
      author: typeof commitAuthor?.name === 'string' ? commitAuthor.name : 'Unknown',
      committedAt: typeof commitAuthor?.date === 'string' ? commitAuthor.date : null,
      url: entry.html_url,
    });
  }

  return commits;
}

export async function fetchLatestWorkflowRun(
  repoFullName: string,
  branch?: string,
  tokenOverride?: string | null,
  forceRefresh = false
): Promise<GitHubWorkflowRunSummary | null> {
  const { owner, repo } = splitRepoFullName(repoFullName);
  const validBranch =
    branch !== undefined && branch !== '' ? assertValidGitRef(branch, 'branch') : undefined;

  const query = validBranch
    ? `?branch=${encodeURIComponent(validBranch)}&per_page=1`
    : '?per_page=1';

  const endpoint = `/repos/${owner}/${repo}/actions/runs${query}`;
  const { data } = await requestGitHubRaw(endpoint, tokenOverride, forceRefresh);

  if (!isRecord(data) || !Array.isArray(data.workflow_runs)) {
    throw new GitHubApiError({
      message: `Malformed workflow runs payload returned from ${endpoint}`,
      status: 502,
      endpoint,
    });
  }

  const latest = data.workflow_runs[0];
  if (!isRecord(latest) || typeof latest.id !== 'number' || typeof latest.html_url !== 'string') {
    return null;
  }

  const validStatuses = new Set(['queued', 'in_progress', 'completed']);
  const validConclusions = new Set([
    'success',
    'failure',
    'cancelled',
    'skipped',
    'action_required',
  ]);

  return {
    id: latest.id,
    workflowName: typeof latest.name === 'string' ? latest.name : 'Workflow',
    status:
      typeof latest.status === 'string' && validStatuses.has(latest.status)
        ? (latest.status as GitHubWorkflowRunSummary['status'])
        : null,
    conclusion:
      typeof latest.conclusion === 'string' && validConclusions.has(latest.conclusion)
        ? (latest.conclusion as GitHubWorkflowRunSummary['conclusion'])
        : null,
    branch: typeof latest.head_branch === 'string' ? latest.head_branch : null,
    runUrl: latest.html_url,
    updatedAt: typeof latest.updated_at === 'string' ? latest.updated_at : null,
  };
}