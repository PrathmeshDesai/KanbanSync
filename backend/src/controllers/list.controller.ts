import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { List } from '../models/List.js';
import { Board } from '../models/Board.js';
import { Card } from '../models/Card.js';
import {
  emitListCreated,
  emitListDeleted,
  emitListMoved,
  emitListUpdated,
} from '../socket.js';
import mongoose from 'mongoose';

function parseWipLimit(rawWipLimit: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (rawWipLimit === null || rawWipLimit === 0) {
    return { ok: true, value: null };
  }
  if (typeof rawWipLimit !== 'number' || !Number.isInteger(rawWipLimit) || rawWipLimit < 1) {
    return { ok: false, error: 'wipLimit must be a positive integer, 0, or null' };
  }
  return { ok: true, value: rawWipLimit };
}

export async function createList(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or signup',
      });
    }

    const rawBoardId = req.params?.boardId;
    if (typeof rawBoardId !== 'string' || !mongoose.Types.ObjectId.isValid(rawBoardId)) {
      return res.status(400).json({ error: 'Invalid board ID' });
    }
    const boardId = new mongoose.Types.ObjectId(rawBoardId);

    const title = req.body?.title;
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        error: 'Please enter title correctly',
      });
    }

    let wipLimit: number | null = null;
    if (req.body?.wipLimit !== undefined) {
      const parsedWip = parseWipLimit(req.body.wipLimit);
      if (!parsedWip.ok) {
        return res.status(400).json({ error: parsedWip.error });
      }
      wipLimit = parsedWip.value;
    }

    const board = await Board.findById(boardId);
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
        error: 'You do not have permission to create a list in this board',
      });
    }

    const lastList = await List.findOne({ boardId }).sort({ position: -1 }).lean();
    const nextPosition = lastList ? lastList.position + 100 : 100;

    const list = await List.create({
      boardId,
      title: title.trim(),
      position: nextPosition,
      wipLimit,
    });

    emitListCreated(boardId.toString(), list);

    return res.status(201).json({ list });
  } catch (error) {
    console.error('Error creating list:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function getListsByBoardId(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or signup',
      });
    }

    const rawBoardId = req.params?.boardId;
    if (typeof rawBoardId !== 'string' || !mongoose.Types.ObjectId.isValid(rawBoardId)) {
      return res.status(400).json({ error: 'Invalid board ID' });
    }
    const boardId = new mongoose.Types.ObjectId(rawBoardId);

    const board = await Board.findById(boardId);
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
        error: 'You do not have permission to view lists in this board',
      });
    }

    const lists = await List.find({ boardId }).sort({
      position: 1,
    });

    return res.status(200).json({
      lists,
    });
  } catch (error) {
    console.error('Error fetching lists:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function updateList(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or signup',
      });
    }

    const listId = req.params?.listId;
    if (typeof listId !== 'string' || !mongoose.Types.ObjectId.isValid(listId)) {
      return res.status(400).json({
        error: 'Invalid list ID',
      });
    }

    const body = req.body ?? {};
    const hasTitle = body.title !== undefined;
    const hasWipLimit = body.wipLimit !== undefined;

    if (!hasTitle && !hasWipLimit) {
      return res.status(400).json({
        error: 'Provide title or wipLimit to update the list',
      });
    }

    if (hasTitle && (typeof body.title !== 'string' || !body.title.trim())) {
      return res.status(400).json({
        error: 'Please enter title correctly',
      });
    }

    let parsedWipValue: number | null | undefined;
    if (hasWipLimit) {
      const parsedWip = parseWipLimit(body.wipLimit);
      if (!parsedWip.ok) {
        return res.status(400).json({
          error: parsedWip.error,
        });
      }
      parsedWipValue = parsedWip.value;
    }

    const list = await List.findById(listId);
    if (!list) {
      return res.status(404).json({
        error: 'List not found',
      });
    }

    const board = await Board.findById(list.boardId);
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
        error: 'you do not have permission to update this list',
      });
    }

    if (hasTitle) {
      list.title = body.title.trim();
    }
    if (hasWipLimit) {
      list.wipLimit = parsedWipValue ?? null;
    }

    await list.save();
    emitListUpdated(list.boardId.toString(), list);
    return res.status(200).json({
      list,
    });
  } catch (error) {
    console.error('Error updating list:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function moveList(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const listId = req.params?.listId;
    if (typeof listId !== 'string' || !mongoose.Types.ObjectId.isValid(listId)) {
      return res.status(400).json({
        error: 'Invalid list ID',
      });
    }

    const list = await List.findById(listId);
    if (!list) {
      return res.status(404).json({
        error: 'List not found',
      });
    }

    const board = await Board.findById(list.boardId);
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
        error: 'You do not have permission to move lists in this board',
      });
    }

    const hasPrev = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'prevListId');
    const hasNext = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'nextListId');
    const hasPosition = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'position');

    let newPosition: number | undefined;

    if (hasPosition) {
      const rawPos = req.body.position;
      if (typeof rawPos !== 'number' || !Number.isFinite(rawPos)) {
        return res.status(400).json({
          error: 'position must be a finite number',
        });
      }
      newPosition = rawPos;
    } else if (hasPrev || hasNext) {
      const rawPrevId = req.body?.prevListId ?? null;
      const rawNextId = req.body?.nextListId ?? null;

      if (
        rawPrevId !== null &&
        (typeof rawPrevId !== 'string' || !mongoose.Types.ObjectId.isValid(rawPrevId))
      ) {
        return res.status(400).json({ error: 'Invalid prevListId' });
      }
      if (
        rawNextId !== null &&
        (typeof rawNextId !== 'string' || !mongoose.Types.ObjectId.isValid(rawNextId))
      ) {
        return res.status(400).json({ error: 'Invalid nextListId' });
      }
      if (rawPrevId === listId || rawNextId === listId) {
        return res.status(400).json({ error: 'Neighbor list cannot be the moving list itself' });
      }
      if (rawPrevId === null && rawNextId === null) {
        return res.status(400).json({ error: 'Provide at least one of prevListId or nextListId' });
      }

      const boardLists = await List.find({
        boardId: list.boardId,
        _id: { $ne: list._id },
      })
        .sort({ position: 1 })
        .lean();

      const prevList = rawPrevId ? boardLists.find((l) => l._id.toString() === rawPrevId) : undefined;
      const nextList = rawNextId ? boardLists.find((l) => l._id.toString() === rawNextId) : undefined;

      if (rawPrevId && !prevList) {
        return res.status(400).json({ error: 'prevListId not found on this board' });
      }
      if (rawNextId && !nextList) {
        return res.status(400).json({ error: 'nextListId not found on this board' });
      }

      if (prevList && nextList) {
        if (prevList.position >= nextList.position) {
          return res.status(400).json({ error: 'Invalid neighbor order for moving list' });
        }

        const gap = nextList.position - prevList.position;
        if (gap < 0.001) {
          const allLists = await List.find({ boardId: list.boardId }).sort({ position: 1 });
          const orderedWithoutSelf = allLists.filter((l) => l._id.toString() !== list._id.toString());
          const prevIndex = orderedWithoutSelf.findIndex((l) => l._id.toString() === rawPrevId);
          const targetIndex = prevIndex + 1;
          orderedWithoutSelf.splice(targetIndex, 0, list);

          await Promise.all(
            orderedWithoutSelf.map((item, idx) => {
              item.position = (idx + 1) * 100;
              return item.save();
            })
          );

          const updatedMoved = await List.findById(list._id);
          const refreshedLists = await List.find({ boardId: list.boardId }).sort({ position: 1 });
          emitListMoved(list.boardId.toString(), { lists: refreshedLists });
          return res.status(200).json({ list: updatedMoved });
        }

        newPosition = (prevList.position + nextList.position) / 2;
      } else if (prevList) {
        newPosition = prevList.position + 100;
      } else if (nextList) {
        newPosition = nextList.position - 100;
      }
    } else {
      return res.status(400).json({
        error: 'Provide position or prevListId / nextListId to move the list',
      });
    }

    if (newPosition === undefined || !Number.isFinite(newPosition)) {
      return res.status(400).json({ error: 'Could not compute valid position' });
    }

    list.position = newPosition;
    await list.save();
    emitListMoved(list.boardId.toString(), { list });

    return res.status(200).json({ list });
  } catch (error) {
    console.error('Error moving list:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function deleteList(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Please Login or Signup',
      });
    }

    const listId = req.params?.listId;
    if (typeof listId !== 'string' || !mongoose.Types.ObjectId.isValid(listId)) {
      return res.status(400).json({
        error: 'Invalid List ID',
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
        error: 'You do not have permission to delete this list',
      });
    }

    const cardsInList = await Card.find({ listId: list._id }).select('_id').lean();
    const cardIdsInList = cardsInList.map((c) => c._id);

    if (cardIdsInList.length > 0) {
      await Card.updateMany(
        { boardId: list.boardId, blockedByCardIds: { $in: cardIdsInList } },
        { $pull: { blockedByCardIds: { $in: cardIdsInList } } }
      );
      await Card.updateMany(
        {
          boardId: list.boardId,
          isBlocked: true,
          blockedByCardIds: { $size: 0 },
          $or: [{ blockReason: { $exists: false } }, { blockReason: '' }],
        },
        { $set: { isBlocked: false } }
      );
    }

    await Card.deleteMany({ listId: list._id });
    await list.deleteOne();
    emitListDeleted(list.boardId.toString(), list._id.toString());

    return res.status(200).json({
      message: 'List deleted successfully',
      deletedListId: list._id,
    });
  } catch (error) {
    console.error('Error deleting list:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}