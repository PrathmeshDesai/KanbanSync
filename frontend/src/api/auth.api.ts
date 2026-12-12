import { apiClient, tokenStorage } from './client';
import type { IAuthResponse, IAuthUser } from '../types/kanbansync';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface SignupPayload {
  username: string;
  email: string;
  password: string;
}

function extractToken(data: IAuthResponse): string | null {
  return data.accessToken ?? data.token ?? null;
}

export const authApi = {
  async login(credentials: LoginCredentials): Promise<IAuthResponse> {
    const { data } = await apiClient.post<IAuthResponse>('/auth/login', credentials);
    const token = extractToken(data);
    if (token) {
      tokenStorage.set(token);
    }
    return data;
  },

  async signup(payload: SignupPayload): Promise<IAuthResponse> {
    const { data } = await apiClient.post<IAuthResponse>('/auth/signup', payload);
    const token = extractToken(data);
    if (token) {
      tokenStorage.set(token);
    }
    return data;
  },

  async me(): Promise<IAuthUser> {
    const { data } = await apiClient.get<{ user?: IAuthUser } & IAuthUser>('/auth/me');
    return data.user ?? data;
  },

  logout(): void {
    tokenStorage.clear();
  },
};
