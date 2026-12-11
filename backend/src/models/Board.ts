import mongoose, { Schema, models, model, Document, Types } from 'mongoose';

export type BoardRole = 'owner' | 'editor' | 'viewer';

export interface IBoardMember {
  userId: Types.ObjectId;
  role: BoardRole;
}

export interface IBoardGitHubConfig {
  repoFullName: string | null;
  repoUrl: string | null;
  defaultBranch: string | null;
  description: string | null;
  starsCount: number;
  isPrivate: boolean;
  githubToken?: string | null;
  connectedAt: Date | null;
}

export interface IBoard extends Document {
  title: string;
  description?: string;
  ownerId: Types.ObjectId;
  members: IBoardMember[];
  github: IBoardGitHubConfig;
}

const boardMemberSchema = new Schema<IBoardMember>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['owner', 'editor', 'viewer'],
      default: 'editor',
      required: true,
    },
  },
  {
    _id: false,
  }
);

const boardGitHubSchema = new Schema<IBoardGitHubConfig>(
  {
    repoFullName: {
      type: String,
      trim: true,
      default: null,
    },
    repoUrl: {
      type: String,
      trim: true,
      default: null,
    },
    defaultBranch: {
      type: String,
      trim: true,
      default: null,
    },
    description: {
      type: String,
      trim: true,
      default: null,
    },
    starsCount: {
      type: Number,
      default: 0,
    },
    isPrivate: {
      type: Boolean,
      default: false,
    },
    githubToken: {
      type: String,
      trim: true,
      default: null,
    },
    connectedAt: {
      type: Date,
      default: null,
    },
  },
  {
    _id: false,
  }
);

const boardSchema = new Schema<IBoard>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    members: {
      type: [boardMemberSchema],
      default: [],
    },
    github: {
      type: boardGitHubSchema,
      default: () => ({
        repoFullName: null,
        repoUrl: null,
        defaultBranch: null,
        description: null,
        starsCount: 0,
        isPrivate: false,
        githubToken: null,
        connectedAt: null,
      }),
    },
  },
  {
    timestamps: true,
  }
);

export const Board: mongoose.Model<IBoard> =
  (models.Board as mongoose.Model<IBoard>) || model<IBoard>('Board', boardSchema);