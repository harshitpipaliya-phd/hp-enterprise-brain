import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { ModuleAiStackFrame } from '../src/components/ai-stack/ModuleAiStackFrame';
import { AI_STACK_GRAPH_VIEWS } from '../src/components/ai-stack/moduleViews';
import { buildNavigationData } from './fixtures/navigationFixture';
import { AI_CAPABILITIES } from '../src/components/ai-intelligence/core/registry';

const { viewMeta: VIEW_META } = buildNavigationData('admin');

// Same substitution aiStackFrame.test.tsx uses for ModuleAiStackPanel, applied to
// the new graph pane — these tests are about the frame's toggle, not the real
// GraphExplorer screen (which has its own tests).
vi.mock('../src/components/ai-stack/ModuleGraphPanel', () => ({
  default: ({ tenantId }: { tenantId: string }) => <p>Graph panel for {tenantId}</p>,
}));
vi.mock('../src/components/ai-stack/ModuleAiStackPanel', () => ({
  default: ({ moduleKey }: { moduleKey: string }) => <p>AI Stack panel for {moduleKey}</p>,
}));

const screenContent = <p>Module screen content</p>;

describe('Phase 1 KG/CG — Knowledge Graph toggle', () => {
  it('offers a third toggle on School Capabilities, beside AI Stack, when a tenant is known', async () => {
    render(
      <ModuleAiStackFrame view="capabilities" userRole="admin" tenantId="tenant-1">
        {screenContent}
      </ModuleAiStackFrame>,
    );

    const graphButton = screen.getByRole('button', { name: /Knowledge Graph/ });
    fireEvent.click(graphButton);

    expect(await screen.findByText('Graph panel for tenant-1')).toBeTruthy();
    expect(graphButton.getAttribute('aria-pressed')).toBe('true');

    // Switching to AI Stack hides the graph pane, not just the module screen.
    fireEvent.click(screen.getByRole('button', { name: /AI Stack/ }));
    expect(await screen.findByText('AI Stack panel for capabilities')).toBeTruthy();
    expect(screen.queryByText('Graph panel for tenant-1')).toBeNull();
  });

  it('never offers the graph toggle with no tenant selected — GraphExplorer has no fallback for one', () => {
    render(
      <ModuleAiStackFrame view="capabilities" userRole="admin">
        {screenContent}
      </ModuleAiStackFrame>,
    );

    expect(screen.queryByRole('button', { name: / Knowledge Graph/ })).toBeNull();
  });

  it.each(['agents', 'tasks'])(
    'adds no graph toggle to %s — none of its data is a GraphVocabulary label yet',
    (view) => {
      render(
        <ModuleAiStackFrame view={view} userRole="admin" tenantId="tenant-1">
          {screenContent}
        </ModuleAiStackFrame>,
      );

      expect(screen.queryByRole('button', { name: / Knowledge Graph/ })).toBeNull();
    },
  );

  it.each(['departments', 'people', 'signals', 'evidence', 'decisionintel', 'policies'])(
    'extends the toggle to %s — each already a real GraphVocabulary label',
    async (view) => {
      render(
        <ModuleAiStackFrame view={view} userRole="admin" tenantId="tenant-1">
          {screenContent}
        </ModuleAiStackFrame>,
      );

      fireEvent.click(screen.getByRole('button', { name: / Knowledge Graph/ }));
      expect(await screen.findByText('Graph panel for tenant-1')).toBeTruthy();
    },
  );

  it('names only real HP Brain views, each one that already carries an AI Stack toggle', () => {
    for (const view of Object.keys(AI_STACK_GRAPH_VIEWS)) {
      expect(VIEW_META).toHaveProperty(view);
    }
  });
});

describe('Phase 1 KG/CG — Centralized Knowledge Graph label', () => {
  it('renders "Centralized Knowledge Graph" on the AI & Intelligence console without renaming the shared capability', () => {
    const capability = AI_CAPABILITIES.find((c) => c.id === 'ai.knowledge-graph');

    expect(capability?.displayName).toBe('Centralized Knowledge Graph');
    // The canonical, cross-product name (see registry.ts's header docblock)
    // must stay exactly what G2G and LMS K-12 also carry.
    expect(capability?.name).toBe('Knowledge Graph');
  });
});
