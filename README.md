# iFocus Systec HRMS Frontend

A minimalistic, responsive, frontend-only Human Resource Management System built for **iFocus Systec** using React, TypeScript, Vite, Tailwind CSS, React Router, Lucide React, and jsPDF.

All application data is persisted in the browser via `localStorage` with realistic seed data. No backend, database, or real email service is required.

## Installation & Execution

```bash
npm install
npm run dev
```

To create a production build:

```bash
npm run build
npm run preview
```

## Modules

1. **Offered Candidates** — Add, edit, delete candidates; search, filter, toggle columns, export CSV, paginate; generate offer letter PDFs and simulate sending with a 24-hour acceptance reminder workflow.
2. **Candidate Join** — Automatically receives candidates who accept offers; verify joining documents, update joining dates, download offer letters, and transition candidates to `Joined` or `Not Joined`.
3. **Master Employee** — Displays active/on-notice/inactive employees with inline Birthday, Change Request, and Resignation alerts beside the employee name, full Employee Profile drawer, column selection, CSV export, and pagination.
4. **Offer Letter Workspace** — Full-screen, four-page editable offer letter editor with candidate and employment fields, compensation calculations, clause/document management, direct document editing, formatting controls, page navigation, validation, and candidate-specific draft persistence.

## Simulation Notice

Offer letter emails and 24-hour reminder emails are **simulated client-side only** and logged to `localStorage`. No SMTP server or external email provider is connected.
