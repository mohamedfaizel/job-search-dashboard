import { JobList } from '../../components/JobList';
import { PhoneAlerts } from '../../components/PhoneAlerts';
import { UpdateBanner } from '../../components/UpdateBanner';

/** The Jobs tab: your job list, with the phone alerts asked for once and app updates. */
export default function JobsScreen() {
  return (
    <>
      <PhoneAlerts />
      <UpdateBanner />
      <JobList />
    </>
  );
}
