import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  createCard,
  getCardsByBoards,
  updateCard,
  moveCard,
  deleteCard,
} from '../controllers/card.controller.js';

export const cardRouter = Router();

cardRouter.use(requireAuth);

cardRouter.post('/lists/:listId/cards', createCard);
cardRouter.get('/boards/:boardId/cards', getCardsByBoards);
cardRouter.patch('/cards/:cardId', updateCard);
cardRouter.patch('/cards/:cardId/move', moveCard);
cardRouter.delete('/cards/:cardId', deleteCard);