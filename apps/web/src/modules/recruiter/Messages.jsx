import { useApplicants } from './helpers';
import Conversations from '../../components/Conversations';

export default function Messages() {
  const applicants = useApplicants();
  return <Conversations role="recruiter" applicants={applicants} />;
}
