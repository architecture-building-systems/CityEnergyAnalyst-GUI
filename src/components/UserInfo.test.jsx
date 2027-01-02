import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { COOKIE_NAME } from 'lib/api/axios';
import { useUserInfo } from 'stores/useUserQuery';

import UserInfo from './UserInfo';

vi.mock('stores/useUserQuery', () => ({
  useUserInfo: vi.fn(),
}));

vi.mock('features/auth/components/Login/LoginButton', () => ({
  default: () => <button type="button">Login</button>,
}));

vi.mock('features/auth/components/Login/LoginModal', () => ({
  default: () => <div data-testid="login-modal" />,
}));

vi.mock('features/auth/components/Login/LogoutButton', () => ({
  default: () => <button type="button">Logout</button>,
}));

vi.mock('utils/electron', () => ({
  isElectron: () => false,
  openExternal: vi.fn(),
}));

const clearAllCookies = () => {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim();
    if (name) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    }
  }
};

describe('UserInfo', () => {
  beforeEach(() => {
    clearAllCookies();
    useUserInfo.mockReset();
  });

  it('renders LoginButton and LoginModal when auth cookie is absent', () => {
    useUserInfo.mockReturnValue(null);

    render(<UserInfo />);

    expect(screen.getByRole('button', { name: 'Login' })).toBeInTheDocument();
    expect(screen.getByTestId('login-modal')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Logout' }),
    ).not.toBeInTheDocument();
  });

  it('renders UserInfoCard on initial render when auth cookie is present', () => {
    document.cookie = `${COOKIE_NAME}=token-123; path=/`;
    useUserInfo.mockReturnValue({
      display_name: 'Ada Lovelace',
      pro_user: true,
    });

    render(<UserInfo />);

    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('PRO')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Login' }),
    ).not.toBeInTheDocument();
  });
});
