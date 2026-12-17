import type { MsConnection, MsService } from '../../../api/microsoft';

/** The scope object comes from the server; treat every field as possibly missing or the wrong type. */
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function hasScope(service: MsService, conn: MsConnection | null | undefined): boolean {
  const s = obj(conn?.scope);
  if (service === 'sharepoint') return !!str(s.site_id) && !!str(s.drive_id);
  if (service === 'onedrive') return !!str(s.drive_id);
  if (service === 'teams') return Array.isArray(s.channels) && s.channels.length > 0;
  return Array.isArray(s.folder_ids) && s.folder_ids.some((x) => typeof x === 'string' && x);
}

/** One readable line describing the chosen scope, or null when none is chosen. */
export function scopeSummary(service: MsService, conn: MsConnection | null | undefined): string | null {
  if (!hasScope(service, conn)) return null;
  const s = obj(conn?.scope);
  if (service === 'sharepoint') {
    const parts = [str(s.site_name) || 'SharePoint site', str(s.drive_name) || 'Library', str(s.folder_path) || str(s.folder_name)].filter(Boolean);
    return parts.join(' › ');
  }
  if (service === 'onedrive') return ['OneDrive', str(s.folder_path) || str(s.folder_name) || 'whole drive'].join(' › ');
  if (service === 'teams') {
    const n = (s.channels as unknown[]).length;
    const days = typeof s.days_back === 'number' ? s.days_back : null;
    return `${n} channel${n === 1 ? '' : 's'}${days ? ` · last ${days} days` : ''}`;
  }
  const ids = (s.folder_ids as unknown[]).filter((x) => typeof x === 'string');
  const names = Array.isArray(s.folder_names) ? (s.folder_names as unknown[]).filter((x): x is string => typeof x === 'string' && !!x) : [];
  const days = typeof s.days_back === 'number' ? s.days_back : null;
  const mail = names.length ? (names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ')) : `${ids.length} mail folder${ids.length === 1 ? '' : 's'}`;
  return `${mail}${s.include_calendar === true ? ' + calendar' : ''}${days ? ` · last ${days} days` : ''}`;
}

export function scopeOf(conn: MsConnection | null | undefined): Record<string, unknown> { return obj(conn?.scope); }
