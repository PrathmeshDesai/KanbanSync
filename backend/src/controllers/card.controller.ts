import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { Card } from '../models/Card.js';
import { List } from '../models/List.js';
import { Board } from '../models/Board.js';
import {
  emitCardCreated,
  emitCardDeleted,
  emitCardMoved,
  emitCardUpdated,
} from '../socket.js';
import mongoose from 'mongoose';

const REPO_FULL_NAME_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const COMMIT_SHA_REGEX = /^[a-fA-F0-9]{7,40}$/;

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isValidGitHubUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https:\/\/github\.com\/.+/i.test(value.trim());
}

function isDoneListTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  return normalized === 'done' || normalized === 'completed';
}

function isActiveListTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  return normalized === 'in progress' || normalized === 'doing' || normalized === 'active';
}

async function wouldCreateDependencyCycle(
  boardId: mongoose.Types.ObjectId,
  targetCardId: string,
  proposedBlockerIds: string[]
): Promise<boolean> {
  if (proposedBlockerIds.length === 0) {
    return false;
  }

  const boardCards = await Card.find({ boardId })
    .select('_id blockedByCardIds')
    .lean();

  const adjacency = new Map<string, string[]>();
  for (const c of boardCards) {
    const idStr = c._id.toString();
    const blockers = (c.blockedByCardIds ?? []).map((b) => b.toString());
    adjacency.set(idStr, idStr === targetCardId ? proposedBlockerIds : blockers);
  }

  const visited = new Set<string>();
  const stack = [...proposedBlockerIds];

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === targetCardId) {
      return true;
    }
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);

    const nextBlockers = adjacency.get(current) ?? [];
    for (const nextId of nextBlockers) {
      if (!visited.has(nextId)) {
        stack.push(nextId);
      }
    }
  }

  return false;
}

async function syncDependentCardsAfterCompletion(
  boardId: mongoose.Types.ObjectId,
  completedCardId: mongoose.Types.ObjectId
): Promise<string[]> {
  const boardLists = await List.find({ boardId }).select('_id title').lean();
  const doneListIds = new Set(
    boardLists.filter((l) => isDoneListTitle(l.title)).map((l) => l._id.toString())
  );

  const dependents = await Card.find({
    boardId,
    blockedByCardIds: completedCardId,
  });

  const unblockedIds: string[] = [];

  for (const dep of dependents) {
    const remainingBlockers = (dep.blockedByCardIds ?? []).filter((blockerId) => {
      const blockerStr = blockerId.toString();
      if (blockerStr === completedCardId.toString()) {
        return false;
      }
      return true;
    });

    const remainingCards =
      remainingBlockers.length > 0
        ? await Card.find({ _id: { $in: remainingBlockers } })
            .select('listId')
            .lean()
        : [];

    const hasUnfinishedBlocker = remainingCards.some(
      (c) => !doneListIds.has(c.listId.toString())
    );

    if (!hasUnfinishedBlocker && !dep.blockReason?.trim()) {
      dep.isBlocked = false;
      await dep.save();
      unblockedIds.push(dep._id.toString());
    }
  }

  return unblockedIds;
}

export async function createCard(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const listId = req.params?.listId;
    if (typeof listId !== 'string' || !mongoose.Types.ObjectId.isValid(listId)) {
      return res.status(400).json({
        error: 'Please give the valid List ID',
      });
    }

    const rawTitle = req.body?.title;
    if (typeof rawTitle !== 'string' || !rawTitle.trim()) {
      return res.status(400).json({
        error: 'Please provide a valid card title',
      });
    }

    const list = await List.findById(listId);
    if (!list) {
      return res.status(404).json({
        error: 'List Not Found',
      });
    }

    const board = await Board.findById(list.boardId);
    if (!board) {
      return res.status(404).json({
        error: 'Board Not Found',
      });
    }

    const isOwner = board.ownerId.toString() === req.userId;
    const member = board.members.find((m) => m.userId.toString() === req.userId);
    const canEdit = isOwner || member?.role === 'owner' || member?.role === 'editor';

    if (!canEdit) {
      return res.status(403).json({
        error: 'You do not have permission to create cards in this board',
      });
    }

    const existingCardCount = await Card.countDocuments({ listId: list._id });
    const wipWarning =
      typeof list.wipLimit === 'number' && list.wipLimit > 0
        ? existingCardCount + 1 > list.wipLimit
        : false;

    const lastCard = await Card.findOne({ listId: list._id })
      .sort({
        position: -1,
      })
      .lean();

    const nextPosition = lastCard ? lastCard.position + 100 : 100;

    const card = await Card.create({
      boardId: list.boardId,
      listId: list._id,
      title: rawTitle.trim(),
      position: nextPosition,
    });

    emitCardCreated(list.boardId.toString(), card);

    return res.status(201).json({
      card,
      wipWarning,
    });
  } catch (error) {
    console.error('Error creating card:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function getCardsByBoards(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const boardId = req.params?.boardId;
    if (typeof boardId !== 'string' || !mongoose.Types.ObjectId.isValid(boardId)) {
      return res.status(400).json({
        error: 'Board Id is Invalid',
      });
    }

    const board = await Board.findById(boardId);
    if (!board) {
      return res.status(404).json({
        error: 'Board Not Found',
      });
    }

    const isOwner = board.ownerId.toString() === req.userId;
    const member = board.members.find((m) => m.userId.toString() === req.userId);
    const canView = isOwner || Boolean(member);

    if (!canView) {
      return res.status(403).json({
        error: 'You do not have permission to view cards on this board',
      });
    }

    const cards = await Card.find({ boardId }).sort({
      listId: 1,
      position: 1,
    });

    return res.status(200).json({
      cards,
    });
  } catch (error) {
    console.error('Error fetching cards:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function updateCard(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const cardId = req.params?.cardId;
    if (typeof cardId !== 'string' || !mongoose.Types.ObjectId.isValid(cardId)) {
      return res.status(400).json({
        error: 'Please enter a valid Card Id',
      });
    }

    const card = await Card.findById(cardId);
    if (!card) {
      return res.status(404).json({
        error: 'Card Not Found',
      });
    }

    const board = await Board.findById(card.boardId);
    if (!board) {
      return res.status(404).json({
        error: 'Board Not Found',
      });
    }

    const isOwner = board.ownerId.toString() === req.userId;
    const member = board.members.find((m) => m.userId.toString() === req.userId);
    const canEdit = isOwner || member?.role === 'owner' || member?.role === 'editor';

    if (!canEdit) {
      return res.status(403).json({
        error: 'You do not have permission to update cards on this board',
      });
    }

    const body = req.body ?? {};
    const explicitIsBlocked = body.isBlocked !== undefined;

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        return res.status(400).json({ error: 'Card title must be a non-empty string' });
      }
      card.title = body.title.trim();
    }

    if (body.description !== undefined) {
      if (typeof body.description !== 'string') {
        return res.status(400).json({ error: 'Card description must be a string' });
      }
      card.description = body.description.trim();
    }

    if (body.dueDate !== undefined) {
      if (body.dueDate === null) {
        card.dueDate = null;
      } else {
        const parsedDate = new Date(body.dueDate);
        if (Number.isNaN(parsedDate.getTime())) {
          return res.status(400).json({ error: 'Invalid dueDate' });
        }
        card.dueDate = parsedDate;
      }
    }

    if (explicitIsBlocked) {
      if (typeof body.isBlocked !== 'boolean') {
        return res.status(400).json({ error: 'isBlocked must be a boolean' });
      }
      card.isBlocked = body.isBlocked;
    }

    if (body.blockReason !== undefined) {
      if (typeof body.blockReason !== 'string') {
        return res.status(400).json({ error: 'blockReason must be a string' });
      }
      card.blockReason = body.blockReason.trim();
    }

    if (body.blockedByCardIds !== undefined) {
      if (!Array.isArray(body.blockedByCardIds)) {
        return res.status(400).json({ error: 'blockedByCardIds must be an array of card IDs' });
      }

      const uniqueIds: string[] = [];
      for (const rawId of body.blockedByCardIds) {
        if (typeof rawId !== 'string' || !mongoose.Types.ObjectId.isValid(rawId)) {
          return res.status(400).json({ error: `Invalid blocker card ID: ${String(rawId)}` });
        }
        if (rawId === cardId) {
          return res.status(400).json({ error: 'A card cannot block itself' });
        }
        if (!uniqueIds.includes(rawId)) {
          uniqueIds.push(rawId);
        }
      }

      if (uniqueIds.length > 0) {
        const blockerObjectIds = uniqueIds.map((id) => new mongoose.Types.ObjectId(id));
        const matchingCards = await Card.find({
          _id: { $in: blockerObjectIds },
          boardId: card.boardId,
        })
          .select('_id')
          .lean();

        if (matchingCards.length !== uniqueIds.length) {
          return res.status(400).json({
            error: 'All blockedByCardIds must exist on the same board',
          });
        }

        const hasCycle = await wouldCreateDependencyCycle(card.boardId, cardId, uniqueIds);
        if (hasCycle) {
          return res.status(400).json({
            error: 'Circular dependency detected in blockedByCardIds',
          });
        }

        card.blockedByCardIds = blockerObjectIds;
        if (!explicitIsBlocked) {
          card.isBlocked = true;
        }
      } else {
        card.blockedByCardIds = [];
        if (!explicitIsBlocked && !card.blockReason?.trim()) {
          card.isBlocked = false;
        }
      }
    }

    if (!card.isBlocked && (card.blockedByCardIds?.length ?? 0) === 0 && body.blockReason === undefined) {
      card.blockReason = '';
    }

    // --- GitHub Legacy / Quick Fields Validation ---
    if (body.githubRepo !== undefined) {
      if (body.githubRepo === null) {
        card.githubRepo = null;
        card.github.repoFullName = null;
      } else if (
        typeof body.githubRepo !== 'string' ||
        !REPO_FULL_NAME_REGEX.test(body.githubRepo.trim())
      ) {
        return res.status(400).json({
          error: 'githubRepo must be in "owner/repo" format',
        });
      } else {
        const normalizedRepo = body.githubRepo.trim();
        card.githubRepo = normalizedRepo;
        card.github.repoFullName = normalizedRepo;
      }
    }

    if (body.githubNumber !== undefined) {
      if (body.githubNumber === null) {
        card.githubNumber = null;
      } else if (!isPositiveInt(body.githubNumber)) {
        return res.status(400).json({
          error: 'githubNumber must be a positive integer',
        });
      } else {
        card.githubNumber = body.githubNumber;
      }
    }

    if (body.githubUrl !== undefined) {
      if (body.githubUrl === null) {
        card.githubUrl = null;
      } else if (!isValidGitHubUrl(body.githubUrl)) {
        return res.status(400).json({
          error: 'githubUrl must be a valid https://github.com/ URL',
        });
      } else {
        card.githubUrl = body.githubUrl.trim();
      }
    }

    if (body.githubState !== undefined) {
      if (body.githubState === null) {
        card.githubState = null;
      } else if (!['open', 'closed', 'merged'].includes(body.githubState)) {
        return res.status(400).json({
          error: 'githubState must be one of: open, closed, merged, or null',
        });
      } else {
        card.githubState = body.githubState;
      }
    }

    // --- GitHub Nested Object Validation (Issue, PR, Commits, Workflow) ---
    if (body.github !== undefined) {
      if (typeof body.github !== 'object' || body.github === null || Array.isArray(body.github)) {
        return res.status(400).json({ error: 'github must be an object' });
      }

      const gh = body.github as Record<string, unknown>;

      if (gh.repoFullName !== undefined) {
        if (gh.repoFullName === null) {
          card.github.repoFullName = null;
          card.githubRepo = null;
        } else if (
          typeof gh.repoFullName !== 'string' ||
          !REPO_FULL_NAME_REGEX.test(gh.repoFullName.trim())
        ) {
          return res.status(400).json({
            error: 'github.repoFullName must be in "owner/repo" format',
          });
        } else {
          const normalizedRepo = gh.repoFullName.trim();
          card.github.repoFullName = normalizedRepo;
          card.githubRepo = normalizedRepo;
        }
      }

      if (gh.issue !== undefined) {
        if (typeof gh.issue !== 'object' || gh.issue === null || Array.isArray(gh.issue)) {
          return res.status(400).json({ error: 'github.issue must be an object' });
        }
        const issue = gh.issue as Record<string, unknown>;

        if (issue.number !== undefined) {
          if (issue.number !== null && !isPositiveInt(issue.number)) {
            return res.status(400).json({ error: 'github.issue.number must be a positive integer' });
          }
          card.github.issue.number = issue.number as number | null;
        }
        if (issue.title !== undefined) {
          if (issue.title !== null && typeof issue.title !== 'string') {
            return res.status(400).json({ error: 'github.issue.title must be a string or null' });
          }
          card.github.issue.title = typeof issue.title === 'string' ? issue.title.trim() : null;
        }
        if (issue.state !== undefined) {
          if (issue.state !== null && !['open', 'closed'].includes(String(issue.state))) {
            return res.status(400).json({ error: 'github.issue.state must be open, closed, or null' });
          }
          card.github.issue.state = issue.state as 'open' | 'closed' | null;
        }
        if (issue.url !== undefined) {
          if (issue.url !== null && !isValidGitHubUrl(issue.url)) {
            return res.status(400).json({ error: 'github.issue.url must be a valid GitHub URL or null' });
          }
          card.github.issue.url = typeof issue.url === 'string' ? issue.url.trim() : null;
        }
      }

      if (gh.pullRequest !== undefined) {
        if (
          typeof gh.pullRequest !== 'object' ||
          gh.pullRequest === null ||
          Array.isArray(gh.pullRequest)
        ) {
          return res.status(400).json({ error: 'github.pullRequest must be an object' });
        }
        const pr = gh.pullRequest as Record<string, unknown>;

        if (pr.number !== undefined) {
          if (pr.number !== null && !isPositiveInt(pr.number)) {
            return res.status(400).json({
              error: 'github.pullRequest.number must be a positive integer',
            });
          }
          card.github.pullRequest.number = pr.number as number | null;
        }
        if (pr.title !== undefined) {
          if (pr.title !== null && typeof pr.title !== 'string') {
            return res.status(400).json({ error: 'github.pullRequest.title must be a string or null' });
          }
          card.github.pullRequest.title = typeof pr.title === 'string' ? pr.title.trim() : null;
        }
        if (pr.state !== undefined) {
          if (pr.state !== null && !['open', 'closed', 'merged'].includes(String(pr.state))) {
            return res.status(400).json({
              error: 'github.pullRequest.state must be open, closed, merged, or null',
            });
          }
          card.github.pullRequest.state = pr.state as 'open' | 'closed' | 'merged' | null;
        }
        if (pr.author !== undefined) {
          if (pr.author !== null && typeof pr.author !== 'string') {
            return res.status(400).json({ error: 'github.pullRequest.author must be a string or null' });
          }
          card.github.pullRequest.author = typeof pr.author === 'string' ? pr.author.trim() : null;
        }
        if (pr.url !== undefined) {
          if (pr.url !== null && !isValidGitHubUrl(pr.url)) {
            return res.status(400).json({
              error: 'github.pullRequest.url must be a valid GitHub URL or null',
            });
          }
          card.github.pullRequest.url = typeof pr.url === 'string' ? pr.url.trim() : null;
        }
        if (pr.reviewStatus !== undefined) {
          if (
            pr.reviewStatus !== null &&
            !['pending', 'approved', 'changes_requested'].includes(String(pr.reviewStatus))
          ) {
            return res.status(400).json({
              error:
                'github.pullRequest.reviewStatus must be pending, approved, changes_requested, or null',
            });
          }
          card.github.pullRequest.reviewStatus = pr.reviewStatus as
            | 'pending'
            | 'approved'
            | 'changes_requested'
            | null;
        }
      }

      if (gh.commits !== undefined) {
        if (!Array.isArray(gh.commits)) {
          return res.status(400).json({ error: 'github.commits must be an array' });
        }
        const validatedCommits = [];
        for (const item of gh.commits) {
          if (typeof item !== 'object' || item === null || Array.isArray(item)) {
            return res.status(400).json({ error: 'Each commit entry must be an object' });
          }
          const c = item as Record<string, unknown>;
          if (typeof c.sha !== 'string' || !COMMIT_SHA_REGEX.test(c.sha.trim())) {
            return res.status(400).json({
              error: 'Each commit must include a valid 7-40 character hex sha',
            });
          }
          if (typeof c.message !== 'string' || !c.message.trim()) {
            return res.status(400).json({ error: 'Each commit must include a non-empty message' });
          }
          if (typeof c.author !== 'string' || !c.author.trim()) {
            return res.status(400).json({ error: 'Each commit must include an author' });
          }
          if (!isValidGitHubUrl(c.url)) {
            return res.status(400).json({
              error: 'Each commit must include a valid https://github.com/ url',
            });
          }
          let committedAt: Date | null = null;
          if (c.committedAt !== undefined && c.committedAt !== null) {
            const parsed = new Date(String(c.committedAt));
            if (Number.isNaN(parsed.getTime())) {
              return res.status(400).json({ error: 'Invalid commit committedAt date' });
            }
            committedAt = parsed;
          }
          validatedCommits.push({
            sha: c.sha.trim().toLowerCase(),
            message: c.message.trim(),
            author: c.author.trim(),
            committedAt,
            url: c.url.trim(),
          });
        }
        card.github.commits = validatedCommits;
      }

      if (gh.workflow !== undefined) {
        if (
          typeof gh.workflow !== 'object' ||
          gh.workflow === null ||
          Array.isArray(gh.workflow)
        ) {
          return res.status(400).json({ error: 'github.workflow must be an object' });
        }
        const wf = gh.workflow as Record<string, unknown>;

        if (wf.workflowName !== undefined) {
          if (wf.workflowName !== null && typeof wf.workflowName !== 'string') {
            return res.status(400).json({ error: 'github.workflow.workflowName must be a string or null' });
          }
          card.github.workflow.workflowName =
            typeof wf.workflowName === 'string' ? wf.workflowName.trim() : null;
        }
        if (wf.status !== undefined) {
          if (
            wf.status !== null &&
            !['queued', 'in_progress', 'completed'].includes(String(wf.status))
          ) {
            return res.status(400).json({
              error: 'github.workflow.status must be queued, in_progress, completed, or null',
            });
          }
          card.github.workflow.status = wf.status as
            | 'queued'
            | 'in_progress'
            | 'completed'
            | null;
        }
        if (wf.conclusion !== undefined) {
          if (
            wf.conclusion !== null &&
            !['success', 'failure', 'cancelled', 'skipped', 'action_required'].includes(
              String(wf.conclusion)
            )
          ) {
            return res.status(400).json({
              error:
                'github.workflow.conclusion must be success, failure, cancelled, skipped, action_required, or null',
            });
          }
          card.github.workflow.conclusion = wf.conclusion as
            | 'success'
            | 'failure'
            | 'cancelled'
            | 'skipped'
            | 'action_required'
            | null;
        }
        if (wf.runUrl !== undefined) {
          if (wf.runUrl !== null && !isValidGitHubUrl(wf.runUrl)) {
            return res.status(400).json({
              error: 'github.workflow.runUrl must be a valid GitHub URL or null',
            });
          }
          card.github.workflow.runUrl = typeof wf.runUrl === 'string' ? wf.runUrl.trim() : null;
        }
        if (wf.updatedAt !== undefined) {
          if (wf.updatedAt === null) {
            card.github.workflow.updatedAt = null;
          } else {
            const parsed = new Date(String(wf.updatedAt));
            if (Number.isNaN(parsed.getTime())) {
              return res.status(400).json({ error: 'Invalid github.workflow.updatedAt date' });
            }
            card.github.workflow.updatedAt = parsed;
          }
        }
      }
    }

    await card.save();
    emitCardUpdated(card.boardId.toString(), card);

    return res.status(200).json({
      card,
    });
  } catch (error) {
    console.error('Error updating card:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function moveCard(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const cardId = req.params?.cardId;
    if (typeof cardId !== 'string' || !mongoose.Types.ObjectId.isValid(cardId)) {
      return res.status(400).json({
        error: 'Card ID is not valid',
      });
    }

    const card = await Card.findById(cardId);
    if (!card) {
      return res.status(404).json({
        error: 'Card not found',
      });
    }

    const board = await Board.findById(card.boardId);
    if (!board) {
      return res.status(404).json({
        error: 'Board not found',
      });
    }

    const isOwner = board.ownerId.toString() === req.userId;
    const member = board.members.find((m) => m.userId.toString() === req.userId);
    const canEdit = isOwner || member?.role === 'owner' || member?.role === 'editor';

    if (!canEdit) {
      return res.status(403).json({
        error: 'You do not have permission to move cards in this board',
      });
    }

    const body = req.body ?? {};
    const rawTargetListId =
      body.targetListId !== undefined ? body.targetListId : card.listId.toString();

    if (typeof rawTargetListId !== 'string' || !mongoose.Types.ObjectId.isValid(rawTargetListId)) {
      return res.status(400).json({
        error: 'Invalid targetListId',
      });
    }

    const targetList = await List.findById(rawTargetListId);
    if (!targetList) {
      return res.status(404).json({
        error: 'Target list not found',
      });
    }

    if (targetList.boardId.toString() !== card.boardId.toString()) {
      return res.status(400).json({
        error: 'Target list belongs to a different board',
      });
    }

    const isCrossListMove = card.listId.toString() !== targetList._id.toString();

    const hasPrev = Object.prototype.hasOwnProperty.call(body, 'prevCardId');
    const hasNext = Object.prototype.hasOwnProperty.call(body, 'nextCardId');
    const hasPosition = Object.prototype.hasOwnProperty.call(body, 'position');

    let newPosition: number | undefined;
    let wipWarning = false;

    if (isCrossListMove && typeof targetList.wipLimit === 'number' && targetList.wipLimit > 0) {
      const currentCardCount = await Card.countDocuments({ listId: targetList._id });
      if (currentCardCount + 1 > targetList.wipLimit) {
        wipWarning = true;
      }
    }

    const isDoneColumn = isDoneListTitle(targetList.title);
    const isActiveColumn = isActiveListTitle(targetList.title);

    const hasUnfinishedBlockers =
      (card.blockedByCardIds?.length ?? 0) > 0
        ? (await Card.countDocuments({
            _id: { $in: card.blockedByCardIds },
            listId: {
              $nin: (
                await List.find({ boardId: card.boardId }).select('_id title').lean()
              )
                .filter((l) => isDoneListTitle(l.title))
                .map((l) => l._id),
            },
          })) > 0
        : false;

    const blockedWarning =
      isCrossListMove &&
      (isActiveColumn || isDoneColumn) &&
      (Boolean(card.isBlocked) || hasUnfinishedBlockers);

    const applyMoveTimestamps = () => {
      if (!isCrossListMove) return;
      const now = new Date();
      if ((isActiveColumn || isDoneColumn) && !card.startedAt) {
        card.startedAt = now;
      }
      if (isDoneColumn && !card.completedAt) {
        card.completedAt = now;
      } else if (!isDoneColumn) {
        card.completedAt = null;
      }
    };

    if (hasPosition) {
      const rawPos = body.position;
      if (typeof rawPos !== 'number' || !Number.isFinite(rawPos)) {
        return res.status(400).json({
          error: 'position must be a finite number',
        });
      }
      newPosition = rawPos;
    } else if (hasPrev || hasNext) {
      const rawPrevId = body.prevCardId ?? null;
      const rawNextId = body.nextCardId ?? null;

      if (
        rawPrevId !== null &&
        (typeof rawPrevId !== 'string' || !mongoose.Types.ObjectId.isValid(rawPrevId))
      ) {
        return res.status(400).json({ error: 'Invalid prevCardId' });
      }
      if (
        rawNextId !== null &&
        (typeof rawNextId !== 'string' || !mongoose.Types.ObjectId.isValid(rawNextId))
      ) {
        return res.status(400).json({ error: 'Invalid nextCardId' });
      }
      if (rawPrevId === cardId || rawNextId === cardId) {
        return res.status(400).json({ error: 'Neighbor card cannot be the moving card itself' });
      }
      if (rawPrevId === null && rawNextId === null) {
        return res.status(400).json({ error: 'Provide at least one of prevCardId or nextCardId' });
      }

      const candidateCards = await Card.find({
        listId: targetList._id,
        _id: { $ne: card._id },
      })
        .sort({ position: 1 })
        .lean();

      const prevCard = rawPrevId
        ? candidateCards.find((c) => c._id.toString() === rawPrevId)
        : undefined;
      const nextCard = rawNextId
        ? candidateCards.find((c) => c._id.toString() === rawNextId)
        : undefined;

      if (rawPrevId && !prevCard) {
        return res.status(400).json({ error: 'prevCardId not found in target list' });
      }
      if (rawNextId && !nextCard) {
        return res.status(400).json({ error: 'nextCardId not found in target list' });
      }

      if (prevCard && nextCard) {
        if (prevCard.position >= nextCard.position) {
          return res.status(400).json({ error: 'Invalid neighbor order for moving card' });
        }

        const gap = nextCard.position - prevCard.position;
        if (gap < 0.001) {
          const allCardsInTarget = await Card.find({ listId: targetList._id }).sort({
            position: 1,
          });
          const orderedWithoutSelf = allCardsInTarget.filter(
            (c) => c._id.toString() !== card._id.toString()
          );
          const prevIndex = orderedWithoutSelf.findIndex(
            (c) => c._id.toString() === rawPrevId
          );
          const targetIndex = prevIndex + 1;
          orderedWithoutSelf.splice(targetIndex, 0, card);

          applyMoveTimestamps();

          await Promise.all(
            orderedWithoutSelf.map((item, idx) => {
              item.listId = targetList._id;
              item.position = (idx + 1) * 100;
              return item.save();
            })
          );

          const unblockedCardIds =
            isCrossListMove && isDoneColumn
              ? await syncDependentCardsAfterCompletion(card.boardId, card._id)
              : [];

          const updatedMoved = await Card.findById(card._id);
          emitCardMoved(card.boardId.toString(), {
            card: updatedMoved,
            unblockedCardIds,
          });
          return res.status(200).json({
            card: updatedMoved,
            wipWarning,
            blockedWarning,
            unblockedCardIds,
          });
        }

        newPosition = (prevCard.position + nextCard.position) / 2;
      } else if (prevCard) {
        newPosition = prevCard.position + 100;
      } else if (nextCard) {
        newPosition = nextCard.position - 100;
      }
    } else {
      const lastCardInTarget = await Card.findOne({
        listId: targetList._id,
        _id: { $ne: card._id },
      })
        .sort({ position: -1 })
        .lean();
      newPosition = lastCardInTarget ? lastCardInTarget.position + 100 : 100;
    }

    if (newPosition === undefined || !Number.isFinite(newPosition)) {
      return res.status(400).json({ error: 'Could not compute valid position' });
    }

    applyMoveTimestamps();

    card.listId = targetList._id;
    card.position = newPosition;
    await card.save();

    const unblockedCardIds =
      isCrossListMove && isDoneColumn
        ? await syncDependentCardsAfterCompletion(card.boardId, card._id)
        : [];

    emitCardMoved(card.boardId.toString(), {
      card,
      unblockedCardIds,
    });

    return res.status(200).json({
      card,
      wipWarning,
      blockedWarning,
      unblockedCardIds,
    });
  } catch (error) {
    console.error('Error moving card:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function deleteCard(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const cardId = req.params?.cardId;
    if (typeof cardId !== 'string' || !mongoose.Types.ObjectId.isValid(cardId)) {
      return res.status(400).json({
        error: 'Please enter a valid Card Id',
      });
    }

    const card = await Card.findById(cardId);
    if (!card) {
      return res.status(404).json({
        error: 'Card Not Found',
      });
    }

    const board = await Board.findById(card.boardId);
    if (!board) {
      return res.status(404).json({
        error: 'Board not found',
      });
    }

    const isOwner = board.ownerId.toString() === req.userId;
    const member = board.members.find((m) => m.userId.toString() === req.userId);
    const canEdit = isOwner || member?.role === 'owner' || member?.role === 'editor';

    if (!canEdit) {
      return res.status(403).json({
        error: 'You do not have permission to delete cards on this board',
      });
    }

    await Card.updateMany(
      { boardId: card.boardId, blockedByCardIds: card._id },
      { $pull: { blockedByCardIds: card._id } }
    );

    await Card.updateMany(
      {
        boardId: card.boardId,
        isBlocked: true,
        blockedByCardIds: { $size: 0 },
        $or: [{ blockReason: { $exists: false } }, { blockReason: '' }],
      },
      { $set: { isBlocked: false } }
    );

    await Card.findByIdAndDelete(card._id);
    emitCardDeleted(card.boardId.toString(), {
      cardId: card._id.toString(),
    });

    return res.status(200).json({
      message: 'Card deleted successfully',
      deletedCardId: card._id,
    });
  } catch (error) {
    console.error('Error deleting card:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}