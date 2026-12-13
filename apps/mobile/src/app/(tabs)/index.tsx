import { JobList } from '../../components/JobList';
import { PhoneAlerts } from '../../components/PhoneAlerts';

/** The Jobs tab: your job list, with the phone alerts asked for once. */
export default function JobsScreen() {
  return (
    <>
      <PhoneAlerts />
      <JobList />
    </>
  );
}
