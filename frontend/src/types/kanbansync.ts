export type GitHubItemState = 'open' | 'closed' | 'merged';

export type GitHubReviewStatus = 'pending' | 'approved' | 'changes_requested';

export type WorkflowRunStatus = 'queued' | 'in_progress' | 'completed';

export type WorkflowRunConclusion =
  | 'success'
  | 'failure'
  | 'cancelled'
  | 'skipped'
  | 'action_required';

export type EffectiveBoardRole = 'owner' | 'editor' | 'viewer';

export type BoardMemberRole = EffectiveBoardRole | 'admin' | 'member';

export interface IAuthUser {
  _id?: string;
  id?: string;
  username?: string;
  name?: string;
  email: string;
}

export interface IAuthResponse {
  accessToken?: string;
  token?: string;
  user?: IAuthUser;
  message?: string;
}

export interface IBoardMemberUser {
  id?: string;
  _id?: string;
  username: string;
  email: string;
}

export interface IBoardMember {
  userId: string;
  role: BoardMemberRole | string;
  user?: IBoardMemberUser | null;
}

export interface ISanitizedBoardGitHub {
  repoFullName: string | null;
  repoUrl: string | null;
  defaultBranch: string | null;
  description: string | null;
  starsCount: number | null;
  isPrivate: boolean | null;
  hasToken: boolean;
  connectedAt: string | Date | null;
}

export interface IBoard {
  _id: string;
  title: string;
  description?: string;
  ownerId: string;
  members: IBoardMember[];
  github?: ISanitizedBoardGitHub | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface IList {
  _id: string;
  boardId: string;
  title: string;
  position: number;
  wipLimit?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ICardGitHubIssue {
  number: number | null;
  title: string | null;
  state: 'open' | 'closed' | null;
  url: string | null;
}

export interface ICardGitHubPullRequest {
  number: number | null;
  title: string | null;
  state: GitHubItemState | null;
  author: string | null;
  url: string | null;
  reviewStatus: GitHubReviewStatus | string | null;
}

export interface ICardGitHubCommit {
  sha: string;
  message: string;
  author: string | null;
  committedAt: string | Date | null;
  url: string | null;
}

export interface ICardGitHubWorkflow {
  workflowName: string | null;
  status: WorkflowRunStatus | string | null;
  conclusion: WorkflowRunConclusion | string | null;
  runUrl: string | null;
  updatedAt: string | Date | null;
}

export interface ICardGitHubDetails {
  repoFullName: string | null;
  issue: ICardGitHubIssue;
  pullRequest: ICardGitHubPullRequest;
  commits: ICardGitHubCommit[];
  workflow: ICardGitHubWorkflow;
}

export interface ICard {
  _id: string;
  boardId: string;
  listId: string;
  title: string;
  description?: string;
  position: number;
  isBlocked: boolean;
  blockedByCardIds?: string[];
  blockReason?: string;
  startedAt?: string | Date | null;
  completedAt?: string | Date | null;
  dueDate?: string | Date | null;

  // Legacy / top-level GitHub fields
  githubRepo?: string | null;
  githubNumber?: number | null;
  githubUrl?: string | null;
  githubState?: GitHubItemState | null;
  githubBranch?: string | null;

  // Nested GitHub sync metadata
  github: ICardGitHubDetails;

  createdAt?: string;
  updatedAt?: string;
}

export interface UpdateBoardPayload {
  title?: string;
  description?: string;
}

export interface AddBoardMemberPayload {
  identifier: string;
  role: EffectiveBoardRole;
}

export interface UpdateBoardMemberRolePayload {
  role: EffectiveBoardRole;
}

export interface UpdateListPayload {
  title?: string;
  wipLimit?: number | null;
}

export interface UpdateCardPayload {
  title?: string;
  description?: string;
  listId?: string;
  position?: number;
  isBlocked?: boolean;
  blockReason?: string;
  blockedByCardIds?: string[];
  dueDate?: string | Date | null;
}

export interface MoveCardPayload {
  targetListId?: string;
  position?: number;
  prevCardId?: string | null;
  nextCardId?: string | null;
}

export interface MoveCardResult {
  card: ICard;
  wipWarning?: boolean;
  blockedWarning?: boolean;
  unblockedCardIds?: string[];
}

export interface IGitHubIssueSummary {
  number: number;
  title: string;
  state: 'open' | 'closed';
  url: string;
  html_url?: string;
  labels?: string[];
  author?: string | null;
}

export interface CardGitHubUpdatedPayload {
  boardId: string;
  card: ICard;
}

export interface ConnectBoardRepoPayload {
  repoFullName: string;
  githubToken?: string;
}

export interface ImportIssuePayload {
  listId: string;
  issueNumber: number;
  repoFullName?: string;
}

export interface SyncPullRequestPayload {
  prNumber: number;
  repoFullName?: string;
}

export interface SyncCommitsPayload {
  branchOrSha?: string;
  repoFullName?: string;
}

export interface SyncWorkflowPayload {
  branch?: string;
  repoFullName?: string;
}
