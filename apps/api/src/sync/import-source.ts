import { registerEnumType } from '@nestjs/graphql';
import { ImportSource } from '../generated/prisma/enums';

registerEnumType(ImportSource, {
  name: 'ImportSource',
  description:
    'Where an import looks for jobs. ARBEITSAGENTUR (Germany only) and COMPANY_BOARDS (Greenhouse, Lever, Ashby, Personio, SmartRecruiters, Recruitee) cost no credits. JSEARCH (Google for Jobs) uses your own JSearch key, 1 request per 10 jobs. ADZUNA uses your own Adzuna key, 1 call per title. ARBEITNOW is an open Berlin job board, free. THEJOBSAPI uses your own The Jobs API key, only in the US, Canada, the UK, Australia and Germany.',
});

export { ImportSource };
