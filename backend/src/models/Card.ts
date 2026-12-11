import mongoose, { Schema, model, models, Document, Types } from 'mongoose';

export type GitHubItemState = 'open' | 'closed' | 'merged';
export type GitHubReviewStatus = 'pending' | 'approved' | 'changes_requested';
export type GitHubWorkflowStatus = 'queued' | 'in_progress' | 'completed';
export type GitHubWorkflowConclusion = 'success' | 'failure' | 'cancelled' | 'skipped' | 'action_required';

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
  reviewStatus: GitHubReviewStatus | null;
}

export interface ICardGitHubCommit {
  sha: string;
  message: string;
  author: string;
  committedAt: Date | null;
  url: string;
}

export interface ICardGitHubWorkflow {
  workflowName: string | null;
  status: GitHubWorkflowStatus | null;
  conclusion: GitHubWorkflowConclusion | null;
  runUrl: string | null;
  updatedAt: Date | null;
}

export interface ICardGitHubData {
  repoFullName: string | null;
  issue: ICardGitHubIssue;
  pullRequest: ICardGitHubPullRequest;
  commits: ICardGitHubCommit[];
  workflow: ICardGitHubWorkflow;
}

export interface ICard extends Document {
  boardId: Types.ObjectId;
  listId: Types.ObjectId;
  title: string;
  description?: string;
  position: number;
  isBlocked: boolean;
  blockedByCardIds: Types.ObjectId[];
  blockReason?: string;
  startedAt: Date | null;
  completedAt: Date | null;
  dueDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  // Legacy / quick-link GitHub fields
  githubRepo?: string | null;
  githubNumber?: number | null;
  githubUrl?: string | null;
  githubState?: GitHubItemState | null;
  // Expanded GitHub integration data
  github: ICardGitHubData;
}

const cardGitHubCommitSchema = new Schema<ICardGitHubCommit>(
  {
    sha: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    author: { type: String, required: true, trim: true },
    committedAt: { type: Date, default: null },
    url: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const cardGitHubSchema = new Schema<ICardGitHubData>(
  {
    repoFullName: { type: String, trim: true, default: null },
    issue: {
      number: { type: Number, default: null },
      title: { type: String, trim: true, default: null },
      state: { type: String, enum: ['open', 'closed', null], default: null },
      url: { type: String, trim: true, default: null },
    },
    pullRequest: {
      number: { type: Number, default: null },
      title: { type: String, trim: true, default: null },
      state: { type: String, enum: ['open', 'closed', 'merged', null], default: null },
      author: { type: String, trim: true, default: null },
      url: { type: String, trim: true, default: null },
      reviewStatus: {
        type: String,
        enum: ['pending', 'approved', 'changes_requested', null],
        default: null,
      },
    },
    commits: {
      type: [cardGitHubCommitSchema],
      default: [],
    },
    workflow: {
      workflowName: { type: String, trim: true, default: null },
      status: {
        type: String,
        enum: ['queued', 'in_progress', 'completed', null],
        default: null,
      },
      conclusion: {
        type: String,
        enum: ['success', 'failure', 'cancelled', 'skipped', 'action_required', null],
        default: null,
      },
      runUrl: { type: String, trim: true, default: null },
      updatedAt: { type: Date, default: null },
    },
  },
  { _id: false }
);

const cardSchema = new Schema<ICard>(
  {
    boardId: {
      type: Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
    },
    listId: {
      type: Schema.Types.ObjectId,
      ref: 'List',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    position: {
      type: Number,
      required: true,
    },
    isBlocked: {
      type: Boolean,
      default: false,
    },
    blockedByCardIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Card',
      default: [],
    },
    blockReason: {
      type: String,
      trim: true,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    githubRepo: {
      type: String,
      trim: true,
      default: null,
    },
    githubNumber: {
      type: Number,
      default: null,
    },
    githubUrl: {
      type: String,
      trim: true,
      default: null,
    },
    githubState: {
      type: String,
      enum: ['open', 'closed', 'merged', null],
      default: null,
    },
    github: {
      type: cardGitHubSchema,
      default: () => ({
        repoFullName: null,
        issue: { number: null, title: null, state: null, url: null },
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
      }),
    },
  },
  {
    timestamps: true,
  }
);

cardSchema.index({ listId: 1, position: 1 });
cardSchema.index({ boardId: 1, listId: 1 });
cardSchema.index({ boardId: 1, 'github.repoFullName': 1 });

export const Card: mongoose.Model<ICard> =
  (models.Card as mongoose.Model<ICard>) || model<ICard>('Card', cardSchema);