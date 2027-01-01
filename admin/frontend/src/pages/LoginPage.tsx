import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Lock, Users } from 'lucide-react';
import {
  authenticateUser,
  DEMO_ACCOUNTS,
  type DemoAccount,
} from '../services/authService';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const completeLogin = (targetUrl: string) => {
    if (targetUrl.startsWith('/employee-portal')) {
      window.location.href = targetUrl;
      return;
    }
    navigate(targetUrl, { replace: true });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = authenticateUser(email, password);
    if (!res.success) {
      setError(res.error);
      return;
    }
    completeLogin(res.session.redirectTo);
  };

  const handleDemoLogin = (account: DemoAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
    const res = authenticateUser(account.email, account.password);
    if (res.success) {
      completeLogin(res.session.redirectTo);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-white">
      {/* Left Brand Panel */}
      <div className="relative hidden w-1/2 flex-col justify-center overflow-hidden bg-gradient-to-br from-[#1d3b96] via-[#1e40af] to-[#172554] px-14 text-white lg:flex">
        {/* Decorative Target Rings */}
        <div className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full border-[2px] border-white/10" />
        <div className="pointer-events-none absolute -top-10 -right-10 h-52 w-52 rounded-full border-[2px] border-white/10" />
        <div className="pointer-events-none absolute top-16 right-8 h-px w-64 rotate-12 bg-white/10" />
        <div className="pointer-events-none absolute -top-4 right-24 h-64 w-px rotate-12 bg-white/10" />

        <div className="relative z-10 max-w-md space-y-8">
          {/* Logo */}
          <div>
            <div className="flex items-center text-4xl font-extrabold tracking-tight">
              <span>if</span>
              <span className="mx-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-white text-lg">
                +
              </span>
              <span>cus</span>
            </div>
            <div className="pl-12 text-xs font-medium tracking-[0.28em] text-blue-200 lowercase">
              systec
            </div>
          </div>

          <p className="text-lg leading-relaxed text-blue-100">
            People, clients and payroll in one calm, secure place.
          </p>

          <div className="space-y-3.5 pt-2">
            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10">
                <Users className="h-4 w-4 text-purple-200" />
              </div>
              <span className="text-sm font-medium text-blue-50">
                Role-based access per client
              </span>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10">
                <Lock className="h-4 w-4 text-blue-200" />
              </div>
              <span className="text-sm font-medium text-blue-50">
                Encrypted employee data
              </span>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10">
                <FileText className="h-4 w-4 text-blue-200" />
              </div>
              <span className="text-sm font-medium text-blue-50">
                A full audit trail
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Login Card Panel */}
      <div
        className="flex w-full items-center justify-center px-6 py-10 lg:w-1/2"
        style={{
          backgroundColor: '#f8fafc',
          backgroundImage:
            'linear-gradient(to right, rgba(226, 232, 240, 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(226, 232, 240, 0.45) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      >
        <div className="w-full max-w-[380px] rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
          {/* Card Logo */}
          <div className="mb-6">
            <div className="flex items-center text-2xl font-extrabold tracking-tight text-[#1e1b4b]">
              <span>if</span>
              <span className="mx-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#4338ca] text-xs text-[#4338ca]">
                +
              </span>
              <span>cus</span>
            </div>
            <div className="pl-8 text-[10px] font-semibold tracking-[0.25em] text-slate-500 lowercase">
              systec
            </div>
          </div>

          <div className="mb-5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-purple-700">
              <span className="h-0.5 w-3 bg-purple-600" />
              HRMS LOGIN
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Use your work email and password to continue.
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Work email <span className="text-rose-500">*</span>
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@ifocussystec.in"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Password <span className="text-rose-500">*</span>
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#6384e2] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-600"
            >
              Sign in
            </button>
          </form>

          {/* Demo Logins Box */}
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              DEMO LOGINS (LOCAL ONLY)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.role}
                  type="button"
                  onClick={() => handleDemoLogin(account)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                >
                  {account.role}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
