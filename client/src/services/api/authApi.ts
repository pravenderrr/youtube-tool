import { apiRequest } from './apiClient';

export interface AuthUser {
  email: string;
  name: string;
}

export const authApi = {
  login(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
    return apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  me(): Promise<{ user: AuthUser }> {
    return apiRequest('/auth/me');
  },

  changePassword(currentPassword: string, newPassword: string): Promise<{ updated: boolean }> {
    return apiRequest('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
};
