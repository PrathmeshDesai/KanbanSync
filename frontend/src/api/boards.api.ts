import { apiClient } from './client';
import type {
  ConnectBoardRepoPayload,
  IBoard,
  ICard,
  IGitHubIssueSummary,
  IList,
  ImportIssuePayload,
  SyncCommitsPayload,
  SyncPullRequestPayload,
  SyncWorkflowPayload,
  UpdateCardPayload,
} from '../types/kanbansync';

export interface CreateBoardPayload {
  title: string;
}

export interface CreateListPayload {
  boardId: string;
  title: string;
  position?: number;
}

export interface CreateCardPayload {
  boardId?: string;
  listId: string;
  title: string;
  description?: string;
  position?: number;
}

export interface MoveCardPayload {
  listId: string;
  position: number;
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
    const { data } = await apiClient.get<
      {
        board?: IBoard;
        lists?: IList[];
        cards?: ICard[];
      } & Partial<IBoard>
    >(`/boards/${boardId}`);

    return {
      board: data.board ?? (data as IBoard),
      lists: data.lists ?? [],
      cards: data.cards ?? [],
    };
  },

  async createBoard(payload: CreateBoardPayload): Promise<IBoard> {
    const { data } = await apiClient.post<IBoard | { board: IBoard }>('/boards', payload);
    return 'board' in data && data.board ? data.board : (data as IBoard);
  },

  async createList({ boardId, ...body }: CreateListPayload): Promise<IList> {
    const { data } = await apiClient.post<IList | { list: IList }>(
      `/boards/${boardId}/lists`,
      body
    );
    return 'list' in data && data.list ? data.list : (data as IList);
  },

  async createCard({ listId, ...body }: CreateCardPayload): Promise<ICard> {
    const { data } = await apiClient.post<ICard | { card: ICard }>(
      `/lists/${listId}/cards`,
      body
    );
    return 'card' in data && data.card ? data.card : (data as ICard);
  },

  async updateCard(cardId: string, payload: UpdateCardPayload): Promise<ICard> {
    const { data } = await apiClient.patch<ICard | { card: ICard }>(`/cards/${cardId}`, payload);
    return 'card' in data && data.card ? data.card : (data as ICard);
  },

  async moveCard(cardId: string, payload: MoveCardPayload): Promise<ICard> {
    const { data } = await apiClient.patch<ICard | { card: ICard }>(
      `/cards/${cardId}/move`,
      payload
    );
    return 'card' in data && data.card ? data.card : (data as ICard);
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

  async listRepoIssues(boardId: string): Promise<IGitHubIssueSummary[]> {
    const { data } = await apiClient.get<
      IGitHubIssueSummary[] | { issues: IGitHubIssueSummary[] }
    >(`/boards/${boardId}/github/issues`);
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