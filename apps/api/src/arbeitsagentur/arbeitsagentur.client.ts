import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiError } from '../common/api-error';
import type {
  BaDetail,
  BaListing,
  BaSearchResponse,
  BaV6Detail,
  BaV6Listing,
  BaV6SearchResponse,
} from './arbeitsagentur.types';

/** What we ask the search for. `days` is "published in the last N days". */
export interface BaSearch {
  what: string;
  where?: string | undefined;
  days: number;
  page: number;
  size: number;
  /** vz = full-time, tz = part-time, ho = home office possible. */
  workTime?: ('vz' | 'tz' | 'ho')[];
}

/** The key the public job search app sends. It is published in the API's documentation. */
const PUBLIC_API_KEY = 'jobboerse-jobsuche';
const DEFAULT_URL = 'https://rest.arbeitsagentur.de/jobboerse/jobsuche-service';
/**
 * The search address. `/pc/v4/jobs` and then `/pc/v4/app/jobs` started to answer 403 (seen
 * from December 2026); the board's website now uses `/pc/v6/jobs`. Its answer has new field
 * names (`ergebnisliste`, `referenznummer`, ...), so `toListing` maps them back. See
 * https://github.com/bundesAPI/jobsuche-api (openapi.yaml and issue 69).
 */
export const SEARCH_PATH = '/pc/v6/jobs';

/** Turns one v6 search result into the listing shape the app already reads. */
export function toListing(item: BaV6Listing & BaListing): BaListing {
  // An item in the old shape already has `refnr`: keep it as it is.
  if (item.refnr) return item;
  const place = item.stellenlokationen?.[0]?.adresse;
  return {
    refnr: item.referenznummer,
    titel: item.stellenangebotsTitel,
    beruf: item.hauptberuf,
    arbeitgeber: item.firma,
    arbeitsort: place,
    aktuelleVeroeffentlichungsdatum: item.datumErsteVeroeffentlichung,
    modifikationsTimestamp: item.aenderungsdatum,
    externeUrl: item.externeURL,
  };
}

/** The detail answer renamed its fields too; fill the old names from the new ones. */
export function toDetail(detail: BaV6Detail): BaDetail {
  return {
    stellenbeschreibung: detail.stellenbeschreibung ?? detail.stellenangebotsBeschreibung,
    titel: detail.titel ?? detail.stellenangebotsTitel,
    arbeitgeber: detail.arbeitgeber ?? detail.firma,
  };
}

/** Talks to the Federal Employment Agency's job board. Free: no account, no credits. */
@Injectable()
export class ArbeitsagenturClient {
  constructor(private readonly config: ConfigService) {}

  private get baseUrl(): string {
    return (this.config.get<string>('ARBEITSAGENTUR_API_URL') ?? DEFAULT_URL).replace(/\/+$/, '');
  }

  private async get<T>(path: string, params?: URLSearchParams): Promise<T> {
    const query = params?.size ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}${path}${query}`, {
      headers: { 'X-API-Key': PUBLIC_API_KEY, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      // Don't echo the body: the status code is enough to debug.
      throw apiError(
        ServiceUnavailableException,
        'SOURCE_DOWN',
        `The Arbeitsagentur isn't answering right now (${res.status}). Try again in a few minutes.`,
        { source: 'Arbeitsagentur' },
      );
    }
    return (await res.json()) as T;
  }

  async search(query: BaSearch): Promise<BaSearchResponse> {
    const params = new URLSearchParams({
      was: query.what,
      // 1 = a job (not training or self-employment).
      angebotsart: '1',
      veroeffentlichtseit: String(query.days),
      page: String(query.page),
      size: String(query.size),
    });
    if (query.where) params.set('wo', query.where);
    if (query.workTime?.length) params.set('arbeitszeit', query.workTime.join(';'));
    const { ergebnisliste, stellenangebote, ...rest } = await this.get<BaV6SearchResponse>(
      SEARCH_PATH,
      params,
    );
    return { ...rest, stellenangebote: (ergebnisliste ?? stellenangebote ?? []).map(toListing) };
  }

  /** The full ad. The reference number goes into the path in base64. */
  async detail(refnr: string): Promise<BaDetail> {
    const id = Buffer.from(refnr, 'utf8').toString('base64');
    return toDetail(await this.get<BaV6Detail>(`/pc/v4/jobdetails/${encodeURIComponent(id)}`));
  }
}
