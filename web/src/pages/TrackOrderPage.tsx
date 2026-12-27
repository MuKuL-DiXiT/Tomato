import { useParams } from 'react-router';
import { useLiveDemoSimulator } from '../demo';
import { useSession } from '../session';
import { PageHeader } from '../ui';
import { TrackOrder } from './TrackOrder';

export default function TrackOrderPage() {
  const { id } = useParams();
  const { session } = useSession();
  const demo = useLiveDemoSimulator();
  if (!id) return null;

  const backTo =
    session?.user.role === 'restaurant'
      ? '/restaurant'
      : session?.user.role === 'rider'
        ? '/rider'
        : session?.user.role === 'admin'
          ? '/admin'
          : '/';

  return (
    <div className="stack-lg">
      <PageHeader backTo={backTo} backLabel="Back" title="Live order tracking" />
      <TrackOrder key={id} orderId={id} demo={demo} demoSpeed={60} />
    </div>
  );
}
