/**
 * The parts of the Federal Employment Agency's job search API (jobsuche-service) we read.
 * The API is public and free; it is described at https://jobsuche.api.bund.dev.
 * Every field is optional on purpose: a posting with a gap is still a posting.
 */
export interface BaSearchResponse {
  stellenangebote?: BaListing[];
  /** Total matches for the search. */
  maxErgebnisse?: number | string;
  page?: number;
  size?: number;
}

export interface BaListing {
  /** Reference number, e.g. "10001-1002345678-S". Unique per posting. */
  refnr?: string | undefined;
  titel?: string | undefined;
  /** The job's occupation, e.g. "Softwareentwickler/in". */
  beruf?: string | undefined;
  arbeitgeber?: string | undefined;
  arbeitsort?: BaPlace | undefined;
  /** "2026-11-02". */
  aktuelleVeroeffentlichungsdatum?: string | undefined;
  eintrittsdatum?: string | undefined;
  modifikationsTimestamp?: string | undefined;
  /** The employer's own page for the ad, when it has one. */
  externeUrl?: string | undefined;
}

export interface BaPlace {
  plz?: string | undefined;
  ort?: string | undefined;
  region?: string | undefined;
  land?: string | undefined;
}

export interface BaDetail {
  stellenbeschreibung?: string | undefined;
  arbeitgeber?: string | undefined;
  titel?: string | undefined;
}

/**
 * What the board sends today. Since late 2026 the search lives at `/pc/v6/jobs` and the old
 * addresses answer 403. Its fields have new names; the client turns them back into
 * `BaListing` so the rest of the app did not have to change.
 */
export interface BaV6SearchResponse {
  ergebnisliste?: BaV6Listing[];
  /** Old answers, in case the board ever sends one again. */
  stellenangebote?: BaListing[];
  maxErgebnisse?: number | string;
  page?: number;
  size?: number;
}

export interface BaV6Listing {
  referenznummer?: string | undefined;
  stellenangebotsTitel?: string | undefined;
  hauptberuf?: string | undefined;
  firma?: string | undefined;
  /** One posting can name several places; the first is the main one. */
  stellenlokationen?: { adresse?: BaPlace | undefined }[] | undefined;
  datumErsteVeroeffentlichung?: string | undefined;
  aenderungsdatum?: string | undefined;
  externeURL?: string | undefined;
}

/** The full ad (still `/pc/v4/jobdetails`), with its new field names. */
export interface BaV6Detail extends BaDetail {
  stellenangebotsBeschreibung?: string | undefined;
  stellenangebotsTitel?: string | undefined;
  firma?: string | undefined;
}
