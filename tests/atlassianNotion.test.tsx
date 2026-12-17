import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtlassianConnection, AtlassianState, NotionConnection, NotionState } from '../src/api/atlassianNotion';

const nApi = vi.hoisted(() => ({
  state: vi.fn(),
  saveCredentials: vi.fn(),
  clearCredentials: vi.fn(),
  pages: vi.fn(),
  setScope: vi.fn(),
  sync: vi.fn(),
  disconnect: vi.fn(),
}));

const aApi = vi.hoisted(() => ({
  state: vi.fn(),
  saveCredentials: vi.fn(),
  clearCredentials: vi.fn(),
  connect: vi.fn(),
  confluenceSites: vi.fn(),
  confluenceSpaces: vi.fn(),
  setConfluenceScope: vi.fn(),
  jiraSites: vi.fn(),
  jiraProjects: vi.fn(),
  setJiraScope: vi.fn(),
  sync: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock('../src/api/atlassianNotion', () => ({ notionApi: nApi, atlassianApi: aApi }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import NotionConnector from '../src/components/workspace/DatabaseConnector/NotionConnector';
import ConfluenceConnector from '../src/components/workspace/DatabaseConnector/ConfluenceConnector';
import JiraConnector from '../src/components/workspace/DatabaseConnector/JiraConnector';
import { ApiError } from '../src/api/client';

const notionConn = (o: Partial<NotionConnection> = {}): NotionConnection => ({
  id: 'n1',
  service: 'notion',
  workspace_id: 'ws1',
  workspace_name: 'Acme Notion',
  account_name: 'Brain Bot',
  scope: null,
  status: 'connected',
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: null,
  created_date: null,
  ...o,
});

const notionState = (o: Partial<NotionState> = {}): NotionState => ({
  ready: true,
  configured: true,
  credentials: { source: 'app', can_save: true },
  connection: null,
  ...o,
});

const atlConn = (service: 'confluence' | 'jira', o: Partial<AtlassianConnection> = {}): AtlassianConnection => ({
  id: `a-${service}`,
  service,
  cloud_id: '11111111-1111-4111-8111-111111111111',
  site_url: 'https://acme.atlassian.net',
  account_email: 'admin@acme.test',
  account_name: 'Acme Admin',
  scope: null,
  status: 'connected',
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: null,
  created_date: null,
  ...o,
});

const atlState = (o: Partial<AtlassianState> = {}): AtlassianState => ({
  ready: true,
  configured: true,
  credentials: { source: 'app', client_id: 'atl-app-1', can_save: true },
  redirect_uri: 'http://x/api/v1/atlassian/callback',
  services: { confluence: null, jira: null },
  ...o,
});

const notionItems = Array.from({ length: 22 }, (_, i) => ({
  id: `22222222-2222-4222-8222-${String(i).padStart(12, '0')}`,
  object: (i === 1 ? 'database' : 'page') as 'page' | 'database',
  title: i === 0 ? 'Engineering Handbook' : `Page ${i}`,
  url: 'https://notion.so/x',
  last_edited_time: '2026-12-10T10:00:00.000Z',
  parent_type: 'workspace',
}));

beforeEach(() => {
  Object.values(nApi).forEach((f) => f.mockReset());
  Object.values(aApi).forEach((f) => f.mockReset());
});

describe('NotionConnector', () => {
  it('saves a write-only integration token, never renders it back, and picks up to 20 pages/databases', async () => {
    nApi.state.mockResolvedValue(
      notionState({ configured: false, credentials: { source: null, can_save: true } })
    );
    nApi.saveCredentials.mockResolvedValue(notionState({ connection: notionConn() }));
    nApi.pages.mockResolvedValue({ pages: notionItems });
    nApi.setScope.mockResolvedValue({
      connection: notionConn({ scope: { items: [{ id: notionItems[0].id, type: 'page', title: 'Engineering Handbook' }] } }),
    });

    render(<NotionConnector />);
    expect(await screen.findByText('Connect your Notion integration')).toBeInTheDocument();

    const input = screen.getByLabelText('Integration token');
    expect(input).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show token' }));
    expect(input).toHaveAttribute('type', 'text');

    fireEvent.change(input, { target: { value: 'ntn_secret_value_123' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and connect/ }));

    await waitFor(() => expect(nApi.saveCredentials).toHaveBeenCalledWith('ntn_secret_value_123'));
    expect(await screen.findByText('Acme Notion', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText(/ntn_secret_value_123/)).toBeNull();
    expect(screen.queryByDisplayValue('ntn_secret_value_123')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Choose pages/ }));
    expect(await screen.findByText('0 of 20 selected')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search pages and databases'), { target: { value: 'Handbook' } });
    expect(screen.getByRole('checkbox', { name: 'Engineering Handbook' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Page 5' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Search pages and databases'), { target: { value: '' } });

    for (let i = 0; i < 20; i++) {
      fireEvent.click(screen.getByRole('checkbox', { name: i === 0 ? 'Engineering Handbook' : `Page ${i}` }));
    }
    expect(screen.getByText('20 of 20 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Page 21' })).toBeDisabled();

    for (let i = 1; i < 20; i++) {
      fireEvent.click(screen.getByRole('checkbox', { name: `Page ${i}` }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));
    await waitFor(() =>
      expect(nApi.setScope).toHaveBeenCalledWith([{ id: notionItems[0].id, type: 'page' }])
    );
  });

  it('shows migration notice when ready is false or API returns 409 migration_pending', async () => {
    nApi.state.mockResolvedValue(notionState({ ready: false }));
    const first = render(<NotionConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    first.unmount();

    nApi.state.mockRejectedValue(
      new ApiError('x', {
        status: 409,
        statusText: 'Conflict',
        responseJson: { error: 'migration_pending', message: 'pending' },
      } as never)
    );
    render(<NotionConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });
});

describe('ConfluenceConnector & JiraConnector', () => {
  it('configures shared Atlassian OAuth credentials and starts Confluence OAuth', async () => {
    aApi.state.mockResolvedValue(
      atlState({ configured: false, credentials: { source: null, client_id: null, can_save: true } })
    );
    aApi.saveCredentials.mockResolvedValue(atlState());
    aApi.connect.mockResolvedValue({ url: 'about:blank#atlassian' });

    render(<ConfluenceConnector />);
    expect(await screen.findByText('Connect your Atlassian OAuth app')).toBeInTheDocument();
    expect(screen.getByText('http://x/api/v1/atlassian/callback')).toBeInTheDocument();

    const secret = screen.getByLabelText('Client secret');
    expect(secret).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secret).toHaveAttribute('type', 'text');

    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'cid-99' } });
    fireEvent.change(secret, { target: { value: 'secret-value-99' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));

    await waitFor(() => expect(aApi.saveCredentials).toHaveBeenCalledWith('cid-99', 'secret-value-99'));
    fireEvent.click(await screen.findByRole('button', { name: /Connect Confluence/ }));
    await waitFor(() => expect(aApi.connect).toHaveBeenCalledWith('confluence'));
  });

  it('picks Confluence site and up to 10 spaces, then triggers sync', async () => {
    const spaces = Array.from({ length: 12 }, (_, i) => ({
      id: String(100 + i),
      key: `SP${i}`,
      name: `Space ${i}`,
      type: 'global',
      status: 'current',
    }));
    aApi.state.mockResolvedValue(atlState({ services: { confluence: atlConn('confluence'), jira: null } }));
    aApi.confluenceSites.mockResolvedValue({
      sites: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Acme', url: 'https://acme.atlassian.net', scopes: [] }],
    });
    aApi.confluenceSpaces.mockResolvedValue({ spaces });
    aApi.setConfluenceScope.mockResolvedValue({
      connection: atlConn('confluence', {
        scope: { site_id: '11111111-1111-4111-8111-111111111111', site_name: 'Acme', space_ids: ['100'] },
      }),
    });
    aApi.sync.mockResolvedValue({
      connection: atlConn('confluence', {
        status: 'syncing',
        scope: { site_id: '11111111-1111-4111-8111-111111111111', site_name: 'Acme', space_ids: ['100'] },
      }),
    });

    render(<ConfluenceConnector />);
    fireEvent.click(await screen.findByRole('button', { name: /Choose spaces/ }));
    expect(await screen.findByText('0 of 10 selected')).toBeInTheDocument();

    for (let i = 0; i < 10; i++) {
      fireEvent.click(screen.getByRole('checkbox', { name: `Space ${i}` }));
    }
    expect(screen.getByText('10 of 10 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Space 11' })).toBeDisabled();

    for (let i = 1; i < 10; i++) {
      fireEvent.click(screen.getByRole('checkbox', { name: `Space ${i}` }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));
    await waitFor(() =>
      expect(aApi.setConfluenceScope).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111', ['100'])
    );

    fireEvent.click(await screen.findByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(aApi.sync).toHaveBeenCalledWith('confluence'));
  });

  it('picks Jira projects, confirms disconnect, and renders callback error notices', async () => {
    aApi.state.mockResolvedValue(
      atlState({
        services: {
          confluence: null,
          jira: atlConn('jira', {
            scope: { site_id: '11111111-1111-4111-8111-111111111111', site_name: 'Acme', project_keys: ['ENG'] },
          }),
        },
      })
    );
    aApi.disconnect.mockResolvedValue({ disconnected: true });

    render(<JiraConnector callback={{ status: 'error', reason: 'credentials_rejected' }} />);
    expect(await screen.findByText(/Atlassian rejected the Client ID or secret/)).toBeInTheDocument();
    expect(screen.getByText('1 project · Acme', { selector: 'strong' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    expect(await screen.findByText('Disconnect Jira?')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(aApi.disconnect).toHaveBeenCalledWith('jira'));
  });
});
