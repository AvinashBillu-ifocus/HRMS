import { useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useHRMS } from '../context/HRMSContext';
import { getFullName } from '../utils/formatters';
import { key, load, type Attendance } from '../components/attendance/data';
import { DailyRegister } from '../components/attendance/DailyRegister';
import { Groups, GroupForm } from '../components/attendance/Groups';
import { SendAttendance } from '../components/attendance/SendAttendance';
import '../components/attendance/attendance.css';

export function AttendancePage() {
  const { state, pushToast } = useHRMS();
  const [data, setData] = useState(load);
  const { pathname } = useLocation();
  const employees = [...state.masterEmployees].sort((a,b) => getFullName(a).localeCompare(getFullName(b)));
  function save(next: Attendance) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setData(next);
      return true;
    } catch {
      pushToast('error', 'Could not save attendance in this browser');
      return false;
    }
  }
  const props = { employees, data, save };
  return <div className="-m-4 flex h-[calc(100%+2rem)] flex-col bg-[#f5f7fb] text-xs text-slate-800 sm:-m-6 sm:h-[calc(100%+3rem)]">
    <h1 className="shrink-0 px-3 pt-3 text-lg font-semibold text-neutral-950 sm:px-6 sm:pt-6">
      {pathname.includes('/groups') ? 'Groups' : pathname.includes('/send') ? 'Send Attendance' : 'Attendance'}
    </h1>
    <section key={pathname} className="min-h-0 flex-1 overflow-auto p-3 sm:px-6 sm:py-4">
      <Routes>
        <Route path="register" element={<DailyRegister {...props} />} />
        <Route path="send" element={<SendAttendance {...props} />} />
        <Route path="groups" element={<Groups {...props} />} />
        <Route path="groups/:id" element={<GroupForm {...props} />} />
        <Route path="*" element={<Navigate replace to="/attendance/register" />} />
      </Routes>
    </section>
  </div>;
}
