import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  createList,
  getListsByBoardId,
  updateList,
  moveList,
  deleteList,
} from '../controllers/list.controller.js';

export const listRouter = Router();

listRouter.use(requireAuth);

listRouter.post('/boards/:boardId/lists', createList);
listRouter.get('/boards/:boardId/lists', getListsByBoardId);

listRouter.patch('/lists/:listId', updateList);
listRouter.patch('/lists/:listId/move', moveList);
listRouter.delete('/lists/:listId', deleteList);