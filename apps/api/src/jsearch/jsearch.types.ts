/** One posting as JSearch's /search-v2 returns it. Only the fields we read are typed. */
export interface JSearchJob {
  job_id: string;
  job_uid?: string | null;
  job_title?: string | null;
  employer_name?: string | null;
  employer_logo?: string | null;
  employer_website?: string | null;
  /** Where Google found the posting first, e.g. "LinkedIn". */
  job_publisher?: string | null;
  job_employment_types?: string[] | null;
  job_apply_link?: string | null;
  job_description?: string | null;
  job_is_remote?: boolean | null;
  work_arrangement?: string | null;
  seniority_level?: string | null;
  job_posted_at_datetime_utc?: string | null;
  job_location?: string | null;
  job_city?: string | null;
  job_state?: string | null;
  job_country?: string | null;
  job_min_salary?: number | null;
  job_max_salary?: number | null;
  job_salary_period?: string | null;
  required_technologies?: string[] | null;
  industry?: string | null;
}

export interface JSearchResponse {
  status?: string;
  data?: {
    jobs?: JSearchJob[];
    /** Pass back as `cursor` for the next page. Missing on the last page. */
    cursor?: string | null;
  };
}

/** What we ask the search for. One request = one page of up to 10 jobs. */
export interface JSearchQuery {
  query: string;
  country: string;
  cursor?: string | null;
  datePosted?: 'all' | 'today' | '3days' | 'week' | 'month';
  remoteOnly?: boolean;
  employmentTypes?: string[];
}
