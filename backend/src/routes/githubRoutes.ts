import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  connectBoardRepo,
  getBoardIssues,
  importIssueToCard,
  syncCardPullRequest,
  syncCardCommits,
  syncCardWorkflow,
  handleGitHubWebhook,
} from '../controllers/github.controller.js';

export const githubRouter = Router();

// Public webhook endpoint (authenticated via HMAC SHA-256 signature inside handleGitHubWebhook)
githubRouter.post('/github/webhook', handleGitHubWebhook);

// Authenticated board-level GitHub routes
githubRouter.post('/boards/:boardId/github/connect', requireAuth, connectBoardRepo);
githubRouter.get('/boards/:boardId/github/issues', requireAuth, getBoardIssues);
githubRouter.post('/boards/:boardId/github/import-issue', requireAuth, importIssueToCard);

// Authenticated card-level GitHub sync routes
githubRouter.post('/cards/:cardId/github/pull-request', requireAuth, syncCardPullRequest);
githubRouter.post('/cards/:cardId/github/commits', requireAuth, syncCardCommits);
githubRouter.post('/cards/:cardId/github/workflow', requireAuth, syncCardWorkflow);