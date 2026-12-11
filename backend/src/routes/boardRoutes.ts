import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  createBoard,
  getMyBoards,
  getBoardById,
  updateBoard,
  deleteBoard,
} from '../controllers/board.controller.js';
import { getBoardAnalytics } from '../controllers/analytics.controller.js';

export const boardRouter = Router();

boardRouter.use(requireAuth);

boardRouter.post('/', createBoard);
boardRouter.get('/', getMyBoards);
boardRouter.get('/:boardId', getBoardById);
boardRouter.patch('/:boardId', updateBoard);
boardRouter.delete('/:boardId', deleteBoard);
boardRouter.get('/:boardId/analytics' , requireAuth , getBoardAnalytics);