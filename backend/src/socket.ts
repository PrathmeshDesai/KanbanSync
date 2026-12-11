import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';

let io: Server | null = null;

export const initSocket = (httpServer: HttpServer): Server => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.on('connection', (socket: Socket) => {
    socket.on('join-board', (boardId: string) => {
      if (typeof boardId === 'string' && boardId.trim()) {
        socket.join(`board:${boardId.trim()}`);
      }
    });

    socket.on('leave-board', (boardId: string) => {
      if (typeof boardId === 'string' && boardId.trim()) {
        socket.leave(`board:${boardId.trim()}`);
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