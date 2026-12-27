import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { useLiveDemoSimulator } from '../demo';
import { TrackOrder } from './TrackOrder';

export default function TrackOrderPage() {
  const { id } = useParams();
  const demo = useLiveDemoSimulator();
  if (!id) return null;
  return (
    <div className="stack-lg">
      <Link className="back inline-icon" to="/">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>All orders</span>
      </Link>
      <TrackOrder key={id} orderId={id} demo={demo} demoSpeed={60} />
    </div>
  );
}
