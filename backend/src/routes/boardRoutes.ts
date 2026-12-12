import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  createBoard,
  getMyBoards,
  getBoardById,
  updateBoard,
  deleteBoard,
  addBoardMember,
  updateBoardMemberRole,
  removeBoardMember,
} from '../controllers/board.controller.js';
import { getBoardAnalytics } from '../controllers/analytics.controller.js';

export const boardRouter = Router();

boardRouter.use(requireAuth);

boardRouter.post('/', createBoard);
boardRouter.get('/', getMyBoards);
boardRouter.get('/:boardId', getBoardById);
boardRouter.patch('/:boardId', updateBoard);
boardRouter.delete('/:boardId', deleteBoard);
boardRouter.post('/:boardId/members', addBoardMember);
boardRouter.patch('/:boardId/members/:memberUserId', updateBoardMemberRole);
boardRouter.delete('/:boardId/members/:memberUserId', removeBoardMember);
boardRouter.get('/:boardId/analytics' , requireAuth , getBoardAnalytics);