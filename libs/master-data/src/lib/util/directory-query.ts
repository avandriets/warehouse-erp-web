import type { PageEvent } from '@angular/material/paginator';
import type { ParamMap } from '@angular/router';

import type { DirectoryQuery } from '../types';

export function directoryQuery(params: ParamMap): DirectoryQuery {
  const limit = Number(params.get('limit') ?? 25);
  const offset = Number(params.get('offset') ?? 0);
  const active = params.get('active');

  return {
    q: params.get('q')?.trim() || undefined,
    active: active === 'all' ? undefined : active !== 'false',
    limit: [10, 25, 50, 100].includes(limit) ? limit : 25,
    offset: Number.isSafeInteger(offset) && offset >= 0 ? offset : 0,
  };
}

export function directoryPageParams(event: PageEvent): { limit: number | null; offset: number | null } {
  return { limit: event.pageSize === 25 ? null : event.pageSize, offset: event.pageIndex * event.pageSize || null };
}

export function sameDirectoryQuery<T extends object>(left: T, right: T): boolean {
  const keys = Object.keys(left) as (keyof T)[];

  return keys.length === Object.keys(right).length && keys.every(key => left[key] === right[key]);
}
