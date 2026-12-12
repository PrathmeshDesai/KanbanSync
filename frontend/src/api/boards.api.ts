import { apiClient } from './client';
import type {
  AddBoardMemberPayload,
  ConnectBoardRepoPayload,
  IBoard,
  ICard,
  IGitHubIssueSummary,
  IList,
  ImportIssuePayload,
  MoveCardPayload,
  MoveCardResult,
  SyncCommitsPayload,
  SyncPullRequestPayload,
  SyncWorkflowPayload,
  UpdateBoardMemberRolePayload,
  UpdateBoardPayload,
  UpdateCardPayload,
  UpdateListPayload,
} from '../types/kanbansync';

export interface CreateBoardPayload {
  title: string;
  description?: string;
}

export interface CreateListPayload {
  boardId: string;
  title: string;
  wipLimit?: number | null;
}

export interface CreateCardPayload {
  listId: string;
  title: string;
}

export const boardsApi = {
  async listBoards(): Promise<IBoard[]> {
    const { data } = await apiClient.get<IBoard[] | { boards: IBoard[] }>('/boards');
    return Array.isArray(data) ? data : data.boards ?? [];
  },

  async getBoardById(boardId: string): Promise<{
    board: IBoard;
    lists: IList[];
    cards: ICard[];
  }> {
    const [boardRes, listsRes, cardsRes] = await Promise.all([
      apiClient.get<{ board?: IBoard; lists?: IList[]; cards?: ICard[] } & Partial<IBoard>>(
        `/boards/${boardId}`
      ),
      apiClient.get<IList[] | { lists: IList[] }>(`/boards/${boardId}/lists`),
      apiClient.get<ICard[] | { cards: ICard[] }>(`/boards/${boardId}/cards`),
    ]);

    const boardData = boardRes.data;
    const listsData = listsRes.data;
    const cardsData = cardsRes.data;

    return {
      board: boardData.board ?? (boardData as IBoard),
      lists: Array.isArray(listsData) ? listsData : listsData.lists ?? boardData.lists ?? [],
      cards: Array.isArray(cardsData) ? cardsData : cardsData.cards ?? boardData.cards ?? [],
    };
  },

  async createBoard(payload: CreateBoardPayload): Promise<IBoard> {
    const { data } = await apiClient.post<IBoard | { board: IBoard }>('/boards', payload);
    return 'board' in data && data.board ? data.board : (data as IBoard);
  },

  async updateBoard(boardId: string, payload: UpdateBoardPayload): Promise<IBoard> {
    const { data } = await apiClient.patch<IBoard | { board: IBoard }>(
      `/boards/${boardId}`,
      payload
    );
    return 'board' in data && data.board ? data.board : (data as IBoard);
  },

  async deleteBoard(boardId: string): Promise<void> {
    await apiClient.delete(`/boards/${boardId}`);
  },

  async addBoardMember(boardId: string, payload: AddBoardMemberPayload): Promise<IBoard> {
    const { data } = await apiClient.post<IBoard | { board: IBoard }>(
      `/boards/${boardId}/members`,
      payload
    );
    return 'board' in data && data.board ? data.board : (data as IBoard);
  },

  async updateBoardMemberRole(
    boardId: string,
    memberUserId: string,
    payload: UpdateBoardMemberRolePayload
  ): Promise<IBoard> {
    const { data } = await apiClient.patch<IBoard | { board: IBoard }>(
      `/boards/${boardId}/members/${memberUserId}`,
      payload
    );
    return 'board' in data && data.board ? data.board : (data as IBoard);
  },

  async removeBoardMember(boardId: string, memberUserId: string): Promise<IBoard> {
    const { data } = await apiClient.delete<IBoard | { board: IBoard }>(
      `/boards/${boardId}/members/${memberUserId}`
    );
    return 'board' in data && data.board ? data.board : (data as IBoard);
  },

  async createList({ boardId, ...body }: CreateListPayload): Promise<IList> {
    const { data } = await apiClient.post<IList | { list: IList }>(
      `/boards/${boardId}/lists`,
      body
    );
    return 'list' in data && data.list ? data.list : (data as IList);
  },

  async updateList(listId: string, payload: UpdateListPayload): Promise<IList> {
    const { data } = await apiClient.patch<IList | { list: IList }>(`/lists/${listId}`, payload);
    return 'list' in data && data.list ? data.list : (data as IList);
  },

  async deleteList(listId: string): Promise<void> {
    await apiClient.delete(`/lists/${listId}`);
  },

  async createCard({ listId, ...body }: CreateCardPayload): Promise<{ card: ICard; wipWarning: boolean }> {
    const { data } = await apiClient.post<
      ICard | { card: ICard; wipWarning?: boolean }
    >(`/lists/${listId}/cards`, body);
    if ('card' in data && data.card) {
      return { card: data.card, wipWarning: Boolean(data.wipWarning) };
    }
    return { card: data as ICard, wipWarning: false };
  },

  async updateCard(cardId: string, payload: UpdateCardPayload): Promise<ICard> {
    const patchBody: Omit<UpdateCardPayload, 'listId' | 'position'> = {};
    if (payload.title !== undefined) patchBody.title = payload.title;
    if (payload.description !== undefined) patchBody.description = payload.description;
    if (payload.isBlocked !== undefined) patchBody.isBlocked = payload.isBlocked;
    if (payload.blockReason !== undefined) patchBody.blockReason = payload.blockReason;
    if (payload.blockedByCardIds !== undefined) {
      patchBody.blockedByCardIds = payload.blockedByCardIds;
    }
    if (payload.dueDate !== undefined) patchBody.dueDate = payload.dueDate;

    const { data } = await apiClient.patch<ICard | { card: ICard }>(`/cards/${cardId}`, patchBody);
    return 'card' in data && data.card ? data.card : (data as ICard);
  },

  async moveCard(cardId: string, payload: MoveCardPayload): Promise<MoveCardResult> {
    const { data } = await apiClient.patch<
      ICard | { card: ICard; wipWarning?: boolean; blockedWarning?: boolean; unblockedCardIds?: string[] }
    >(`/cards/${cardId}/move`, payload);
    if ('card' in data && data.card) {
      return {
        card: data.card,
        wipWarning: data.wipWarning,
        blockedWarning: data.blockedWarning,
        unblockedCardIds: data.unblockedCardIds,
      };
    }
    return { card: data as ICard };
  },

  async deleteCard(cardId: string): Promise<void> {
    await apiClient.delete(`/cards/${cardId}`);
  },

  // --- GitHub Integration Endpoints ---

  async connectBoardRepo(boardId: string, payload: ConnectBoardRepoPayload): Promise<IBoard> {
    const { data } = await apiClient.post<IBoard | { board: IBoard }>(
      `/boards/${boardId}/github/connect`,
      payload
    );
    return 'board' in data && data.board ? data.board : (data as IBoard);
  },

  async listRepoIssues(
    boardId: string,
    state: 'open' | 'closed' | 'all' = 'open'
  ): Promise<IGitHubIssueSummary[]> {
    const { data } = await apiClient.get<
      IGitHubIssueSummary[] | { issues: IGitHubIssueSummary[] }
    >(`/boards/${boardId}/github/issues`, { params: { state } });
    return Array.isArray(data) ? data : data.issues ?? [];
  },

  async importGitHubIssue(boardId: string, payload: ImportIssuePayload): Promise<ICard> {
    const { data } = await apiClient.post<ICard | { card: ICard }>(
      `/boards/${boardId}/github/import-issue`,
      payload
    );
    return 'card' in data && data.card ? data.card : (data as ICard);
  },

  async syncCardPullRequest(cardId: string, payload: SyncPullRequestPayload): Promise<ICard> {
    const { data } = await apiClient.post<ICard | { card: ICard }>(
      `/cards/${cardId}/github/pull-request`,
      payload
    );
    return 'card' in data && data.card ? data.card : (data as ICard);
  },

  async syncCardCommits(cardId: string, payload: SyncCommitsPayload = {}): Promise<ICard> {
    const { data } = await apiClient.post<ICard | { card: ICard }>(
      `/cards/${cardId}/github/commits`,
      payload
    );
    return 'card' in data && data.card ? data.card : (data as ICard);
  },

  async syncCardWorkflow(cardId: string, payload: SyncWorkflowPayload = {}): Promise<ICard> {
    const { data } = await apiClient.post<ICard | { card: ICard }>(
      `/cards/${cardId}/github/workflow`,
      payload
    );
    return 'card' in data && data.card ? data.card : (data as ICard);
  },
};
