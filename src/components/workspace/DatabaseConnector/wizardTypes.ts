import type { DbConnection, Mapping, PreviewResponse, RelatedCount, SchemaResponse } from '../../../api/dbConnector';

export interface WizardCtx {
  connection: DbConnection;
  schema: SchemaResponse;
  mapping: Mapping;
  /** Apply an edit. Marks the mapping unsaved and invalidates any preview/approval. */
  edit: (fn: (m: Mapping) => Mapping) => void;
  orgName: string;
  setOrgName: (n: string) => void;
  orgConfirmed: boolean;
  setOrgConfirmed: (v: boolean) => void;
  related: RelatedCount[] | null;
  setRelated: (r: RelatedCount[] | null) => void;
  preview: PreviewResponse | null;
  previewFresh: boolean;
}
