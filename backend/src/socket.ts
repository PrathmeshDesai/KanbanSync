import { Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Server, Socket } from 'socket.io';
import { Board } from './models/Board.js';

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

type JoinAck = (response: { ok: boolean; error?: string }) => void;

let io: Server | null = null;

function extractHandshakeToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.trim();
  }

  const authHeader = socket.handshake.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return token;
  }

  return null;
}

export const initSocket = (httpServer: HttpServer): Server => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use((socket: AuthenticatedSocket, next) => {
    const token = extractHandshakeToken(socket);
    if (!token) {
      return next(new Error('Unauthorized: Authentication token is missing'));
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return next(new Error('Server configuration error'));
    }

    try {
      const decoded = jwt.verify(token, secret);
      if (
        typeof decoded !== 'object' ||
        decoded === null ||
        typeof decoded.userId !== 'string' ||
        !decoded.userId.trim()
      ) {
        return next(new Error('Unauthorized: Invalid token payload'));
      }

      socket.userId = decoded.userId;
      return next();
    } catch {
      return next(new Error('Unauthorized: Invalid or expired token'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    if (socket.userId) {
      void socket.join(`user:${socket.userId}`);
    }

    socket.on('join-board', async (boardId: unknown, ack?: JoinAck) => {
      const reply = (payload: { ok: boolean; error?: string }) => {
        if (typeof ack === 'function') {
          ack(payload);
        }
      };

      if (typeof boardId !== 'string' || !boardId.trim()) {
        reply({ ok: false, error: 'Valid boardId is required' });
        socket.emit('board:error', { boardId, error: 'Valid boardId is required' });
        return;
      }

      const cleanBoardId = boardId.trim();
      if (!mongoose.Types.ObjectId.isValid(cleanBoardId)) {
        reply({ ok: false, error: 'Invalid boardId' });
        socket.emit('board:error', { boardId: cleanBoardId, error: 'Invalid boardId' });
        return;
      }

      if (!socket.userId) {
        reply({ ok: false, error: 'Unauthorized' });
        socket.emit('board:error', { boardId: cleanBoardId, error: 'Unauthorized' });
        return;
      }

      try {
        const board = await Board.findById(cleanBoardId).select('ownerId members').lean();
        if (!board) {
          reply({ ok: false, error: 'Board not found' });
          socket.emit('board:error', { boardId: cleanBoardId, error: 'Board not found' });
          return;
        }

        const isOwner = board.ownerId.toString() === socket.userId;
        const isMember = board.members.some((m) => m.userId.toString() === socket.userId);
        if (!isOwner && !isMember) {
          reply({ ok: false, error: 'Forbidden: You do not have access to this board' });
          socket.emit('board:error', {
            boardId: cleanBoardId,
            error: 'Forbidden: You do not have access to this board',
          });
          return;
        }

        await socket.join(`board:${cleanBoardId}`);
        reply({ ok: true });
      } catch (err) {
        console.error('Socket join-board error:', err);
        reply({ ok: false, error: 'Failed to join board room' });
        socket.emit('board:error', { boardId: cleanBoardId, error: 'Failed to join board room' });
      }
    });

    socket.on('leave-board', (boardId: unknown) => {
      if (typeof boardId === 'string' && boardId.trim()) {
        void socket.leave(`board:${boardId.trim()}`);
      }
    });
  });

  return io;
};

export const emitBoardCardUpdate = (boardId: string, card: unknown): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('card:github-updated', {
    boardId,
    card,
  });
};

export const emitCardCreated = (boardId: string, card: unknown): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('card:created', { boardId, card });
};

export const emitCardUpdated = (boardId: string, card: unknown): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('card:updated', { boardId, card });
};

export const emitCardMoved = (
  boardId: string,
  payload: { card: unknown; unblockedCardIds?: string[] }
): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('card:moved', { boardId, ...payload });
};

export const emitCardDeleted = (
  boardId: string,
  payload: { cardId: string; unblockedCardIds?: string[] }
): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('card:deleted', { boardId, ...payload });
};

export const emitListCreated = (boardId: string, list: unknown): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('list:created', { boardId, list });
};

export const emitListUpdated = (boardId: string, list: unknown): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('list:updated', { boardId, list });
};

export const emitListMoved = (
  boardId: string,
  payload: { list?: unknown; lists?: unknown[] }
): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('list:moved', { boardId, ...payload });
};

export const emitListDeleted = (boardId: string, listId: string): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('list:deleted', { boardId, listId });
};

export const emitBoardUpdated = (boardId: string, board: unknown): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('board:updated', { boardId, board });
};

export const emitBoardDeleted = (boardId: string): void => {
  if (!io) return;
  io.to(`board:${boardId}`).emit('board:deleted', { boardId });
};

export const emitBoardMemberRemoved = (boardId: string, removedUserId: string): void => {
  if (!io) return;
  io.to(`user:${removedUserId}`).emit('board:member-removed', {
    boardId,
    removedUserId,
  });
  io.in(`user:${removedUserId}`).socketsLeave(`board:${boardId}`);
};
