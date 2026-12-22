import { CircleCheck, CircleDashed, CircleAlert, Clock } from 'lucide-react';
const statuses = {
  paid: ['Fully paid', 'text-paid', CircleCheck], partial: ['Partially paid', 'text-partial', CircleDashed],
  unpaid: ['Unpaid', 'text-unpaid', CircleAlert], pending: ['Pending', 'text-info', Clock],
} as const;
export function StatusBadge({ status }: { status: keyof typeof statuses }) {
  const [label, colour, Icon] = statuses[status];
  return <span className={`inline-flex items-center gap-1 font-medium ${colour}`}><Icon size={16} aria-hidden />{label}</span>;
}
export const PageHeader = ({ title, action }: { title: string; action?: React.ReactNode }) =>
  <header className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">{title}</h1>{action}</header>;
export const StatCard = ({ label, value }: { label: string; value: string }) =>
  <div className="panel"><p className="text-muted">{label}</p><p className="total mt-2 inline-block text-2xl tabular-nums">{value}</p></div>;
