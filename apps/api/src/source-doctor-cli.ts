import { main } from './source-doctor/doctor';

// The nightly job-source check (.github/workflows/source-doctor.yml). On your PC:
// pnpm --filter @jobsearch/api build, then node apps/api/dist/source-doctor-cli.js
void main(process.env).then((code) => {
  process.exitCode = code;
});
