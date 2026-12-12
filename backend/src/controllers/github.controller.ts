import crypto from 'crypto';
import { Request, Response } from 'express';
import mongoose, { Schema, Types, model, models } from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { Board, BoardRole, IBoard } from '../models/Board.js';
import { Card } from '../models/Card.js';
import { List } from '../models/List.js';
import { formatBoardWithMembers } from './board.controller.js';
import {
  GitHubApiError,
  assertValidGitRef,
  assertValidPositiveInt,
  fetchIssueByNumber,
  fetchLatestWorkflowRun,
  fetchPullRequestDetails,
  fetchRepositoryCommits,
  fetchRepositoryInfo,
  fetchRepositoryIssues,
  splitRepoFullName,
} from '../services/github.service.js';
import {
  emitBoardCardUpdate,
  emitBoardUpdated,
  emitCardCreated,
  emitCardUpdated,
} from '../socket.js';

type WebhookRequest = Request & { rawBody?: Buffer };

// Lightweight idempotency store for GitHub webhook X-GitHub-Delivery IDs (auto-expires after 7 days)
interface IWebhookDelivery {
  deliveryId: string;
  event: string;
  receivedAt: Date;
}

const webhookDeliverySchema = new Schema<IWebhookDelivery>({
  deliveryId: { type: String, required: true, unique: true },
  event: { type: String, required: true },
  receivedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 },
});

const WebhookDelivery =
  (models.WebhookDelivery as mongoose.Model<IWebhookDelivery>) ||
  model<IWebhookDelivery>('WebhookDelivery', webhookDeliverySchema);

function getSingleParam(value: string | string[] | undefined): string | null {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (Array.isArray(value) && typeof value[0] === 'string' && value[0].trim()) {
    return value[0].trim();
  }
  return null;
}

function getTokenEncryptionKey(): Buffer {
  const rawSecret =
    process.env.GITHUB_TOKEN_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    'kanbansync-fallback-dev-key';
  return crypto.createHash('sha256').update(rawSecret).digest();
}

function encryptToken(plainToken: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getTokenEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptToken(storedToken: string | null | undefined): string | null {
  if (!storedToken) {
    return null;
  }
  if (!storedToken.startsWith('enc:')) {
    return storedToken;
  }

  const parts = storedToken.split(':');
  const [, ivHex, tagHex, dataHex] = parts;
  if (parts.length !== 4 || !ivHex || !tagHex || !dataHex) {
    return null;
  }

  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getTokenEncryptionKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function handleControllerError(
  res: Response,
  error: unknown,
  context: string,
  fallbackMessage: string
): void {
  if (error instanceof GitHubApiError) {
    if (error.isRateLimited && error.retryAfterSeconds !== null) {
      res.setHeader('Retry-After', String(error.retryAfterSeconds));
    }
    res.status(error.status).json({
      error: error.message,
      isRateLimited: error.isRateLimited,
      retryAfterSeconds: error.retryAfterSeconds,
    });
    return;
  }

  console.error(`[GitHubController:${context}]`, error);
  res.status(500).json({ error: fallbackMessage });
}

type BoardAccessResult =
  | { ok: true; board: IBoard; role: BoardRole }
  | { ok: false; status: 403 | 404; error: string };

async function resolveBoardAccess(
  boardId: string,
  userId: string | undefined,
  allowedRoles: BoardRole[] = ['owner', 'editor', 'viewer']
): Promise<BoardAccessResult> {
  if (!userId || !Types.ObjectId.isValid(boardId)) {
    return { ok: false, status: 403, error: 'Access denied to this board' };
  }

  const board = await Board.findById(boardId);
  if (!board) {
    return { ok: false, status: 404, error: 'Board not found' };
  }

  let role: BoardRole | null = null;

  if (board.ownerId.toString() === userId) {
    role = 'owner';
  } else {
    const member = board.members.find((m) => m.userId.toString() === userId);
    if (member && (member.role === 'owner' || member.role === 'editor' || member.role === 'viewer')) {
      role = member.role;
    }
  }

  if (!role) {
    return { ok: false, status: 403, error: 'You do not have access to this board' };
  }

  if (!allowedRoles.includes(role)) {
    return { ok: false, status: 403, error: 'You do not have permission to perform this action' };
  }

  return { ok: true, board, role };
}

export async function connectBoardRepo(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const boardId = getSingleParam(req.params.boardId);
    if (!boardId) {
      res.status(400).json({ error: 'Valid boardId is required' });
      return;
    }

    const access = await resolveBoardAccess(boardId, req.userId, ['owner']);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const { board } = access;
    const { repoFullName, githubToken } = req.body as {
      repoFullName?: string;
      githubToken?: string;
    };

    if (!repoFullName || typeof repoFullName !== 'string') {
      res.status(400).json({ error: 'repoFullName ("owner/repo") is required' });
      return;
    }

    const { owner, repo } = splitRepoFullName(repoFullName);
    const normalizedRepo = `${owner}/${repo}`;

    const plainToken =
      typeof githubToken === 'string' && githubToken.trim()
        ? githubToken.trim()
        : decryptToken(board.github?.githubToken);

    const repoInfo = await fetchRepositoryInfo(normalizedRepo, plainToken);

    board.github = {
      repoFullName: repoInfo.repoFullName,
      repoUrl: repoInfo.repoUrl,
      defaultBranch: repoInfo.defaultBranch,
      description: repoInfo.description,
      starsCount: repoInfo.starsCount,
      isPrivate: repoInfo.isPrivate,
      githubToken: plainToken ? encryptToken(plainToken) : null,
      connectedAt: new Date(),
    };

    await board.save();
    const formattedBoard = await formatBoardWithMembers(board);
    emitBoardUpdated(board._id.toString(), formattedBoard);

    res.status(200).json({
      message: 'Repository connected to board',
      board: formattedBoard,
    });
  } catch (error) {
    handleControllerError(res, error, 'connectBoardRepo', 'Failed to connect repository');
  }
}

export async function getBoardIssues(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const boardId = getSingleParam(req.params.boardId);
    if (!boardId) {
      res.status(400).json({ error: 'Valid boardId is required' });
      return;
    }

    const access = await resolveBoardAccess(boardId, req.userId, ['owner', 'editor', 'viewer']);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const { board } = access;
    const stateParam = req.query.state === undefined ? 'open' : req.query.state;
    if (stateParam !== 'open' && stateParam !== 'closed' && stateParam !== 'all') {
      res.status(400).json({ error: 'Invalid state query. Allowed values: open, closed, all' });
      return;
    }

    const queryRepo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    const rawRepo = queryRepo || board.github?.repoFullName;

    if (!rawRepo) {
      res
        .status(400)
        .json({ error: 'No repository connected to this board and no repo query provided' });
      return;
    }

    const { owner, repo } = splitRepoFullName(rawRepo);
    const repoFullName = `${owner}/${repo}`;

    const forceRefresh = req.query.refresh === 'true';
    const issues = await fetchRepositoryIssues(
      repoFullName,
      stateParam,
      5,
      decryptToken(board.github?.githubToken),
      forceRefresh
    );
    res.status(200).json({ repoFullName, count: issues.length, issues });
  } catch (error) {
    handleControllerError(res, error, 'getBoardIssues', 'Failed to fetch issues');
  }
}

export async function importIssueToCard(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const boardId = getSingleParam(req.params.boardId);
    if (!boardId) {
      res.status(400).json({ error: 'Valid boardId is required' });
      return;
    }

    const access = await resolveBoardAccess(boardId, req.userId, ['owner', 'editor']);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const { board } = access;
    const { listId, issueNumber, repoFullName: explicitRepo } = req.body as {
      listId?: string;
      issueNumber?: number;
      repoFullName?: string;
    };

    if (!listId || typeof issueNumber !== 'number') {
      res.status(400).json({ error: 'listId and numeric issueNumber are required' });
      return;
    }

    const validIssueNumber = assertValidPositiveInt(issueNumber, 'issue number');

    if (!Types.ObjectId.isValid(listId)) {
      res.status(400).json({ error: 'Invalid listId format' });
      return;
    }

    const rawRepo = explicitRepo?.trim() || board.github?.repoFullName;
    if (!rawRepo) {
      res.status(400).json({ error: 'Board does not have a connected GitHub repository' });
      return;
    }

    const { owner, repo } = splitRepoFullName(rawRepo);
    const repoFullName = `${owner}/${repo}`;

    const targetList = await List.findOne({
      _id: new Types.ObjectId(listId),
      boardId: board._id,
    }).lean();

    if (!targetList) {
      res.status(404).json({ error: 'Target list not found on this board' });
      return;
    }

    // Prevent duplicate imports of the same GitHub issue on the same board
    const existingCard = await Card.findOne({
      boardId: board._id,
      $or: [
        { 'github.repoFullName': repoFullName, 'github.issue.number': validIssueNumber },
        { githubRepo: repoFullName, githubNumber: validIssueNumber },
      ],
    })
      .select('_id title listId')
      .lean();

    if (existingCard) {
      res.status(409).json({
        error: `Issue #${validIssueNumber} from ${repoFullName} is already imported on this board`,
        existingCard,
      });
      return;
    }

    const matchedIssue = await fetchIssueByNumber(
      repoFullName,
      validIssueNumber,
      decryptToken(board.github?.githubToken)
    );

    const lastCard = await Card.findOne({ listId: targetList._id })
      .sort({ position: -1 })
      .select('position')
      .lean();
    const nextPosition = typeof lastCard?.position === 'number' ? lastCard.position + 1 : 0;

    const card = await Card.create({
      boardId: board._id,
      listId: targetList._id,
      title: `#${matchedIssue.number} ${matchedIssue.title}`,
      position: nextPosition,
      githubRepo: repoFullName,
      githubNumber: matchedIssue.number,
      githubUrl: matchedIssue.url,
      githubState: matchedIssue.state,
      github: {
        repoFullName,
        issue: {
          number: matchedIssue.number,
          title: matchedIssue.title,
          state: matchedIssue.state,
          url: matchedIssue.url,
        },
        pullRequest: {
          number: null,
          title: null,
          state: null,
          author: null,
          url: null,
          reviewStatus: null,
        },
        commits: [],
        workflow: {
          workflowName: null,
          status: null,
          conclusion: null,
          runUrl: null,
          updatedAt: null,
        },
      },
    });

    emitCardCreated(board._id.toString(), card);
    res.status(201).json({ message: 'GitHub issue imported as card', card });
  } catch (error) {
    handleControllerError(res, error, 'importIssueToCard', 'Failed to import issue');
  }
}

export async function syncCardPullRequest(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const cardId = getSingleParam(req.params.cardId);
    if (!cardId || !Types.ObjectId.isValid(cardId)) {
      res.status(400).json({ error: 'Valid cardId is required' });
      return;
    }

    const { prNumber, repoFullName: explicitRepo } = req.body as {
      prNumber?: number;
      repoFullName?: string;
    };

    if (typeof prNumber !== 'number') {
      res.status(400).json({ error: 'Numeric prNumber is required' });
      return;
    }

    const validPrNumber = assertValidPositiveInt(prNumber, 'pull request number');

    const card = await Card.findById(cardId);
    if (!card) {
      res.status(404).json({ error: 'Card not found' });
      return;
    }

    const access = await resolveBoardAccess(card.boardId.toString(), req.userId, [
      'owner',
      'editor',
    ]);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const { board } = access;
    const rawRepo =
      explicitRepo?.trim() ||
      card.github?.repoFullName ||
      card.githubRepo ||
      board.github?.repoFullName;

    if (!rawRepo) {
      res.status(400).json({ error: 'Unable to determine repoFullName for card' });
      return;
    }

    const { owner, repo } = splitRepoFullName(rawRepo);
    const repoFullName = `${owner}/${repo}`;

    const prSummary = await fetchPullRequestDetails(
      repoFullName,
      validPrNumber,
      decryptToken(board.github?.githubToken)
    );

    card.githubRepo = repoFullName;
    card.githubNumber = prSummary.number;
    card.githubUrl = prSummary.url;
    card.githubState = prSummary.state;

    card.github.repoFullName = repoFullName;
    card.github.pullRequest = {
      number: prSummary.number,
      title: prSummary.title,
      state: prSummary.state,
      author: prSummary.author,
      url: prSummary.url,
      reviewStatus: prSummary.reviewStatus,
    };

    await card.save();
    emitCardUpdated(card.boardId.toString(), card);
    res.status(200).json({ message: 'Pull request synced to card', card });
  } catch (error) {
    handleControllerError(res, error, 'syncCardPullRequest', 'Failed to sync pull request');
  }
}

export async function syncCardCommits(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const cardId = getSingleParam(req.params.cardId);
    if (!cardId || !Types.ObjectId.isValid(cardId)) {
      res.status(400).json({ error: 'Valid cardId is required' });
      return;
    }

    const { branchOrSha, repoFullName: explicitRepo } = req.body as {
      branchOrSha?: string;
      repoFullName?: string;
    };

    if (branchOrSha !== undefined && typeof branchOrSha !== 'string') {
      res.status(400).json({ error: 'branchOrSha must be a string' });
      return;
    }

    const validRef =
      typeof branchOrSha === 'string' && branchOrSha.trim()
        ? assertValidGitRef(branchOrSha, 'branch or SHA')
        : undefined;

    const card = await Card.findById(cardId);
    if (!card) {
      res.status(404).json({ error: 'Card not found' });
      return;
    }

    const access = await resolveBoardAccess(card.boardId.toString(), req.userId, [
      'owner',
      'editor',
    ]);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const { board } = access;
    const rawRepo =
      explicitRepo?.trim() ||
      card.github?.repoFullName ||
      card.githubRepo ||
      board.github?.repoFullName;

    if (!rawRepo) {
      res.status(400).json({ error: 'Unable to determine repoFullName for card' });
      return;
    }

    const { owner, repo } = splitRepoFullName(rawRepo);
    const repoFullName = `${owner}/${repo}`;

    const commits = await fetchRepositoryCommits(
      repoFullName,
      validRef,
      2,
      decryptToken(board.github?.githubToken)
    );

    card.githubRepo = repoFullName;
    card.github.repoFullName = repoFullName;
    card.github.commits = commits.map((c) => ({
      sha: c.sha,
      message: c.message,
      author: c.author,
      committedAt: c.committedAt ? new Date(c.committedAt) : null,
      url: c.url,
    }));

    await card.save();
    emitCardUpdated(card.boardId.toString(), card);
    res.status(200).json({ message: 'Commits synced to card', count: commits.length, card });
  } catch (error) {
    handleControllerError(res, error, 'syncCardCommits', 'Failed to sync commits');
  }
}

export async function syncCardWorkflow(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const cardId = getSingleParam(req.params.cardId);
    if (!cardId || !Types.ObjectId.isValid(cardId)) {
      res.status(400).json({ error: 'Valid cardId is required' });
      return;
    }

    const { branch, repoFullName: explicitRepo } = req.body as {
      branch?: string;
      repoFullName?: string;
    };

    if (branch !== undefined && typeof branch !== 'string') {
      res.status(400).json({ error: 'branch must be a string' });
      return;
    }

    const validBranch =
      typeof branch === 'string' && branch.trim()
        ? assertValidGitRef(branch, 'branch')
        : undefined;

    const card = await Card.findById(cardId);
    if (!card) {
      res.status(404).json({ error: 'Card not found' });
      return;
    }

    const access = await resolveBoardAccess(card.boardId.toString(), req.userId, [
      'owner',
      'editor',
    ]);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const { board } = access;
    const rawRepo =
      explicitRepo?.trim() ||
      card.github?.repoFullName ||
      card.githubRepo ||
      board.github?.repoFullName;

    if (!rawRepo) {
      res.status(400).json({ error: 'Unable to determine repoFullName for card' });
      return;
    }

    const { owner, repo } = splitRepoFullName(rawRepo);
    const repoFullName = `${owner}/${repo}`;

    const latestRun = await fetchLatestWorkflowRun(
      repoFullName,
      validBranch,
      decryptToken(board.github?.githubToken)
    );

    card.githubRepo = repoFullName;
    card.github.repoFullName = repoFullName;
    card.github.workflow = latestRun
      ? {
          workflowName: latestRun.workflowName,
          status: latestRun.status,
          conclusion: latestRun.conclusion,
          runUrl: latestRun.runUrl,
          updatedAt: latestRun.updatedAt ? new Date(latestRun.updatedAt) : null,
        }
      : {
          workflowName: null,
          status: null,
          conclusion: null,
          runUrl: null,
          updatedAt: null,
        };

    await card.save();
    emitCardUpdated(card.boardId.toString(), card);
    res.status(200).json({
      message: 'Latest workflow run synced to card',
      workflow: card.github.workflow,
      card,
    });
  } catch (error) {
    handleControllerError(res, error, 'syncCardWorkflow', 'Failed to sync workflow run');
  }
}

function verifyGitHubSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined
): boolean {
  const secret = process.env.GITHUB_WEBHOOK_SECRET?.trim();
  if (!secret || !rawBody || !signatureHeader) {
    return false;
  }

  const expectedSignature =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  const sigBuffer = Buffer.from(signatureHeader, 'utf8');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

  if (sigBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
}

async function updateAndBroadcastCards(
  filter: Record<string, unknown>,
  update: Record<string, unknown>
): Promise<void> {
  const result = await Card.updateMany(filter, update);
  if (result.modifiedCount > 0) {
    const updatedCards = await Card.find(filter).lean();
    for (const card of updatedCards) {
      emitBoardCardUpdate(card.boardId.toString(), card);
    }
  }
}

export async function handleGitHubWebhook(req: WebhookRequest, res: Response): Promise<void> {
  try {
    const signature = req.header('x-hub-signature-256');
    const event = req.header('x-github-event') ?? 'unknown';
    const deliveryId = req.header('x-github-delivery')?.trim();

    if (!verifyGitHubSignature(req.rawBody, signature)) {
      res.status(401).json({ error: 'Invalid or missing webhook signature' });
      return;
    }

    // Duplicate webhook delivery protection via X-GitHub-Delivery
    if (deliveryId) {
      try {
        await WebhookDelivery.create({ deliveryId, event });
      } catch (err) {
        const isDuplicateKey =
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: number }).code === 11000;

        if (isDuplicateKey) {
          res.status(200).json({
            received: true,
            duplicate: true,
            deliveryId,
            event,
          });
          return;
        }
        throw err;
      }
    }

    const payload = req.body as {
      action?: string;
      repository?: { full_name?: string };
      issue?: { number?: number; title?: string; state?: string };
      pull_request?: {
        number?: number;
        title?: string;
        state?: string;
        merged?: boolean;
        html_url?: string;
        user?: { login?: string };
      };
      workflow_run?: {
        name?: string;
        status?: string;
        conclusion?: string | null;
        head_branch?: string | null;
        html_url?: string;
        updated_at?: string;
        pull_requests?: Array<{ number?: number }>;
      };
    };

    const repoFullName = payload.repository?.full_name;
    const supportedEvents = new Set([
      'ping',
      'issues',
      'pull_request',
      'pull_request_review',
      'workflow_run',
    ]);

    if (!supportedEvents.has(event)) {
      res.status(202).json({
        received: true,
        ignored: true,
        reason: `Unsupported GitHub event "${event}"`,
      });
      return;
    }

    if (event === 'ping') {
      res.status(200).json({ received: true, event: 'ping' });
      return;
    }

    if (event === 'issues' && payload.issue?.number && repoFullName) {
      const state: 'open' | 'closed' = payload.issue.state === 'closed' ? 'closed' : 'open';
      await updateAndBroadcastCards(
        { 'github.repoFullName': repoFullName, 'github.issue.number': payload.issue.number },
        {
          $set: {
            githubState: state,
            'github.issue.state': state,
            'github.issue.title': payload.issue.title ?? null,
          },
        }
      );
    }

    if (event === 'pull_request' && payload.pull_request?.number && repoFullName) {
      const prState = payload.pull_request.merged
        ? 'merged'
        : payload.pull_request.state === 'closed'
          ? 'closed'
          : 'open';

      await updateAndBroadcastCards(
        {
          'github.repoFullName': repoFullName,
          'github.pullRequest.number': payload.pull_request.number,
        },
        {
          $set: {
            githubState: prState,
            'github.pullRequest.state': prState,
            'github.pullRequest.title': payload.pull_request.title ?? null,
            'github.pullRequest.author': payload.pull_request.user?.login ?? null,
            'github.pullRequest.url': payload.pull_request.html_url ?? null,
          },
        }
      );
    }

    if (event === 'pull_request_review' && payload.pull_request?.number && repoFullName) {
      const board = await Board.findOne({ 'github.repoFullName': repoFullName }).lean();
      const prDetails = await fetchPullRequestDetails(
        repoFullName,
        payload.pull_request.number,
        decryptToken(board?.github?.githubToken)
      );

      await updateAndBroadcastCards(
        {
          'github.repoFullName': repoFullName,
          'github.pullRequest.number': payload.pull_request.number,
        },
        {
          $set: {
            'github.pullRequest.reviewStatus': prDetails.reviewStatus,
          },
        }
      );
    }

    if (event === 'workflow_run' && payload.workflow_run && repoFullName) {
      const validStatuses = new Set(['queued', 'in_progress', 'completed']);
      const validConclusions = new Set([
        'success',
        'failure',
        'cancelled',
        'skipped',
        'action_required',
      ]);

      const status =
        payload.workflow_run.status && validStatuses.has(payload.workflow_run.status)
          ? payload.workflow_run.status
          : null;
      const conclusion =
        payload.workflow_run.conclusion && validConclusions.has(payload.workflow_run.conclusion)
          ? payload.workflow_run.conclusion
          : null;

      // Target only cards linked to the run's PRs, branch, or already tracking this workflow
      const prNumbers = (payload.workflow_run.pull_requests ?? [])
        .map((pr) => pr.number)
        .filter((num): num is number => typeof num === 'number');

      const targetFilters: Record<string, unknown>[] = [];
      if (prNumbers.length > 0) {
        targetFilters.push({ 'github.pullRequest.number': { $in: prNumbers } });
      }
      if (payload.workflow_run.head_branch) {
        targetFilters.push({ githubBranch: payload.workflow_run.head_branch });
      }
      if (payload.workflow_run.name) {
        targetFilters.push({ 'github.workflow.workflowName': payload.workflow_run.name });
      }

      if (targetFilters.length > 0) {
        await updateAndBroadcastCards(
          {
            'github.repoFullName': repoFullName,
            $or: targetFilters,
          },
          {
            $set: {
              'github.workflow': {
                workflowName: payload.workflow_run.name ?? 'Workflow',
                status,
                conclusion,
                runUrl: payload.workflow_run.html_url ?? null,
                updatedAt: payload.workflow_run.updated_at
                  ? new Date(payload.workflow_run.updated_at)
                  : new Date(),
              },
            },
          }
        );
      }
    }

    res.status(200).json({
      received: true,
      deliveryId: deliveryId ?? null,
      event,
      action: payload.action ?? null,
    });
  } catch (error) {
    handleControllerError(res, error, 'handleGitHubWebhook', 'Webhook processing failed');
  }
}