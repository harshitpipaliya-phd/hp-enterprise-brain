import type { NavigationItem } from '../../src/api/navigation';
import { deriveFromTree, breadcrumbsFor, type NavigationData } from '../../src/shell/navigationData';
import { defaultNavTree } from '../../src/shell/defaultNavigation';

/** Test data: the same default menu the app falls back to. */

export const buildNavTree = defaultNavTree;

/** A fully-resolved NavigationData value, as if useNavigationFetch had already settled, for wrapping a render in NavigationDataContext.Provider. */
export function buildNavigationData(role: string | null): NavigationData {
  const tree = buildNavTree(role);
  const { viewMeta, navViews, platformServices } = deriveFromTree(tree);

  return {
    loading: false,
    tree,
    navViews,
    viewMeta,
    platformServices,
    breadcrumbsFor: (view, orgName) => breadcrumbsFor(view, viewMeta, orgName),
  };
}
