import { Drawer } from '../ui/Drawer';
import { formatDate, formatDateTime, getFullName } from '../../utils/formatters';
import type { MasterEmployee } from '../../types/hrms';
import { days, leaveEvents, type LeaveData } from './leaveData';

interface Props {
  employee: MasterEmployee;
  data: LeaveData;
  onClose: () => void;
}

const colors = {
  Pending: 'bg-amber-50 text-amber-700',
  Approved: 'bg-emerald-50 text-emerald-700',
  Rejected: 'bg-red-50 text-red-700',
};

export function LeaveHistory({ employee, data, onClose }: Props) {
  const requests = [...data.requests, ...(data.archivedRequests ?? [])]
    .filter(r => r.employeeId === employee.employeeId)
    .sort((a,b) => Date.parse(b.applied) - Date.parse(a.applied));

  return <Drawer open centered title="Leave History" onClose={onClose} widthClass="max-w-xl"
    subtitle={getFullName(employee) + ' · ' + employee.employeeId}
    footer={<button className="rounded-md border bg-white px-3 py-2 text-xs" onClick={onClose}>Close</button>}>
    <div className="space-y-4 text-xs text-slate-700">
      {requests.map(request => <section key={request.id} className="overflow-hidden rounded-lg border border-slate-200">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-4 py-3">
          <h3 className="font-semibold text-slate-900">
            {formatDate(request.start)}{request.end !== request.start && ' – ' + formatDate(request.end)}
            <span className="ml-2 font-normal text-slate-500">{days(request)} {days(request) === 1 ? 'day' : 'days'}</span>
          </h3>
          <span className={'rounded-full px-2.5 py-1 font-medium ' + colors[request.status]}>{request.status}</span>
        </header>
        <ol className="p-4">
          {leaveEvents(data, request).map((event, index) => <li key={index}
            className="relative ml-1 border-l border-blue-200 pb-5 pl-4 last:border-transparent last:pb-0">
            <span className="absolute -left-1 top-1 size-2 rounded-full bg-blue-600"/>
            <div className="flex flex-wrap justify-between gap-1">
              <strong className="font-semibold text-slate-900">{event.action}</strong>
              <span className="text-slate-500">{event.at ? formatDateTime(event.at) : 'Date not recorded'}</span>
            </div>
            {event.previous && <p className="mt-1 text-slate-500">From {event.previous}</p>}
            {event.allocation && <p className="mt-1">{event.previous && 'To '}{event.allocation}</p>}
            {event.comment && <p className="mt-2 whitespace-pre-wrap break-words rounded bg-red-50 p-2 text-red-800">{event.comment}</p>}
          </li>)}
        </ol>
      </section>)}
    </div>
  </Drawer>;
}
