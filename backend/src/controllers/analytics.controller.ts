import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { Board } from '../models/Board.js';
import { List } from '../models/List.js';
import { Card } from '../models/Card.js';
import mongoose from 'mongoose';

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Number((sum / values.length).toFixed(2));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  let rawMedian: number;
  if (sorted.length % 2 === 0) {
    const left = sorted[mid - 1];
    const right = sorted[mid];
    if (left === undefined || right === undefined) return null;
    rawMedian = (left + right) / 2;
  } else {
    const center = sorted[mid];
    if (center === undefined) return null;
    rawMedian = center;
  }

  return Number(rawMedian.toFixed(2));
}

function isDoneTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  return normalized === 'done' || normalized === 'completed';
}

export async function getBoardAnalytics(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const boardIdParam = req.params?.boardId;
    if (typeof boardIdParam !== 'string' || !mongoose.Types.ObjectId.isValid(boardIdParam)) {
      return res.status(400).json({
        error: 'Please provide a valid board ID',
      });
    }

    const rawDays = req.query?.days;
    let windowDays = 14;
    if (rawDays !== undefined) {
      const parsedDays = Number(rawDays);
      if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 90) {
        return res.status(400).json({
          error: 'days query parameter must be an integer between 1 and 90',
        });
      }
      windowDays = parsedDays;
    }

    const boardObjectId = new mongoose.Types.ObjectId(boardIdParam);
    const board = await Board.findById(boardObjectId).lean();
    if (!board) {
      return res.status(404).json({
        error: 'Board not found',
      });
    }

    const isOwner = board.ownerId.toString() === req.userId;
    const member = board.members.find((m) => m.userId.toString() === req.userId);
    const canView = isOwner || Boolean(member);

    if (!canView) {
      return res.status(403).json({
        error: 'You do not have permission to view analytics for this board',
      });
    }

    const [lists, cards] = await Promise.all([
      List.find({ boardId: boardObjectId }).sort({ position: 1 }).lean(),
      Card.find({ boardId: boardObjectId }).lean(),
    ]);

    const doneListIds = new Set(
      lists.filter((l) => isDoneTitle(l.title)).map((l) => l._id.toString())
    );

    const now = Date.now();
    const windowStartMs = now - windowDays * 24 * 60 * 60 * 1000;
    const msPerHour = 1000 * 60 * 60;

    const cycleTimeHours: number[] = [];
    const leadTimeHours: number[] = [];
    let completedInWindowCount = 0;
    let blockedCardsCount = 0;
    let overdueCardsCount = 0;

    const cardsByListId = new Map<string, typeof cards>();
    for (const card of cards) {
      const listKey = card.listId.toString();
      const bucket = cardsByListId.get(listKey) ?? [];
      bucket.push(card);
      cardsByListId.set(listKey, bucket);

      if (card.isBlocked || (card.blockedByCardIds?.length ?? 0) > 0) {
        blockedCardsCount += 1;
      }

      const isCompleted =
        Boolean(card.completedAt) || doneListIds.has(card.listId.toString());

      if (card.dueDate && !isCompleted && new Date(card.dueDate).getTime() < now) {
        overdueCardsCount += 1;
      }

      if (card.completedAt) {
        const completedMs = new Date(card.completedAt).getTime();
        if (completedMs >= windowStartMs) {
          completedInWindowCount += 1;
        }

        if (card.startedAt) {
          const startedMs = new Date(card.startedAt).getTime();
          if (completedMs >= startedMs) {
            cycleTimeHours.push((completedMs - startedMs) / msPerHour);
          }
        }

        if (card.createdAt) {
          const createdMs = new Date(card.createdAt as Date).getTime();
          if (completedMs >= createdMs) {
            leadTimeHours.push((completedMs - createdMs) / msPerHour);
          }
        }
      }
    }

    const listMetrics = lists.map((list) => {
      const count = (cardsByListId.get(list._id.toString()) ?? []).length;
      const wipLimit =
        typeof list.wipLimit === 'number' && list.wipLimit > 0 ? list.wipLimit : null;
      return {
        listId: list._id,
        title: list.title,
        cardCount: count,
        wipLimit,
        isOverWipLimit: wipLimit !== null ? count > wipLimit : false,
      };
    });

    return res.status(200).json({
      boardId: board._id,
      windowDays,
      summary: {
        totalCards: cards.length,
        blockedCardsCount,
        overdueCardsCount,
        throughput: {
          completedCards: completedInWindowCount,
          perDay: Number((completedInWindowCount / windowDays).toFixed(2)),
        },
        cycleTimeHours: {
          sampleSize: cycleTimeHours.length,
          average: average(cycleTimeHours),
          median: median(cycleTimeHours),
        },
        leadTimeHours: {
          sampleSize: leadTimeHours.length,
          average: average(leadTimeHours),
          median: median(leadTimeHours),
        },
      },
      listMetrics,
    });
  } catch (error) {
    console.error('Error fetching board analytics:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}