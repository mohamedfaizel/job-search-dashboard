/** The five countries The Jobs API has jobs for, by its own codes. */
export const THEJOBSAPI_COUNTRIES = ['US', 'CA', 'GB', 'AU', 'DE'] as const;
export type TheJobsApiCountry = (typeof THEJOBSAPI_COUNTRIES)[number];

/** Pay as the employer published it (schema.org MonetaryAmount). Never estimated. */
export interface TheJobsApiSalary {
  currency?: string | null;
  value?: {
    minValue?: number | null;
    maxValue?: number | null;
    value?: number | null;
    unitText?: string | null;
  } | null;
}

/** One job as GET /v1/jobs returns it. Only the fields we read are typed. */
export interface TheJobsApiJob {
  id: number;
  title?: string | null;
  organization?: string | null;
  organization_url?: string | null;
  organization_logo?: string | null;
  domain_derived?: string | null;
  url?: string | null;
  apply_url?: string | null;
  date_posted?: string | null;
  locations_derived?: string[] | null;
  cities_derived?: string[] | null;
  country?: string | null;
  location_type?: string | null;
  work_arrangement?: string | null;
  employment_type?: string[] | null;
  salary?: TheJobsApiSalary | null;
  /** The hiring system, e.g. "workday" or "greenhouse". */
  source?: string | null;
  description_text?: string | null;
}

export interface TheJobsApiPage {
  jobs?: TheJobsApiJob[];
  /** Pass back as `cursor` for the next page; null on the last one. */
  next_cursor?: string | null;
}

/** What is left of the user's monthly plan, from The Jobs API's answer headers. */
export interface TheJobsApiUsage {
  jobsLeft: number | null;
  requestsLeft: number | null;
}

/** One search call: one country, one page. */
export interface TheJobsApiQuery {
  country: TheJobsApiCountry;
  /** The job titles, as The Jobs API's title search ("a" OR "b"). */
  title: string;
  city?: string | null;
  remote?: boolean;
  employmentTypes?: string[];
  skills?: string[];
  window?: string;
  limit: number;
  cursor?: string | null;
}
