import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const user = vi.hoisted(() => ({ current: null }));
vi.mock('stores/useUserQuery', () => ({ useUserInfo: () => user.current }));
vi.mock('stores/serverStore', () => ({ useProjectLimits: () => ({}) }));
vi.mock('features/project/hooks/queries/useProjectChoices', () => ({
  useProjectChoicesQuery: () => ({ data: undefined }),
}));
vi.mock('features/project/components/modals/OpenProjectModal', () => ({
  default: () => null,
}));
vi.mock('features/project/components/modals/NewProjectModal', () => ({
  default: () => null,
}));
vi.mock('./load-example', () => ({ LoadExampleButton: () => null }));

import { useProjectStore } from 'features/project/stores/projectStore';
import RecentProjects from './RecentProjects';

const stored = new Map();

describe('RecentProjects', () => {
  beforeEach(() => {
    stored.clear();
    // Node's own global localStorage is undefined under vitest
    vi.stubGlobal('localStorage', {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    });
    user.current = null;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    useProjectStore.setState({
      isFetching: false,
      recentProjects: ['/projects/a'],
      fetchInfo: vi.fn(async () => ({})),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('saves the project for a user who loaded after the first render', async () => {
    const { rerender } = render(<RecentProjects />);
    user.current = { id: 'user-1' };
    rerender(<RecentProjects />);

    await userEvent.click(screen.getByText('/projects/a'));

    await waitFor(() => expect(stored.size).toBe(1));
    expect([...stored.keys()]).toEqual(['cea-projects-user-1']);
  });
});
