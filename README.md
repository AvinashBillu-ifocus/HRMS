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
   Offered Candidates and Candidate Join both display the candidate's Expected Joining Date / DOJ. View Offer uses the latest generated or saved offer-letter content.
   Clicking View Offer opens the latest backend-generated PDF in a new browser tab.
2. **Candidate Join** — Sequential Status dropdown for document email, document receipt, Client & PO mapping, Joined confirmation and employment-letter sending. Employment-letter sending transfers the candidate to Master Employee once and prevents duplicate employee creation.
3. **Master Employee** — Displays active/on-notice/inactive employees with inline Birthday, Change Request, and Resignation alerts beside the employee name, full Employee Profile drawer, column selection, CSV export, and pagination.
   The Actions filter shows employees with upcoming birthdays, pending change requests, or resignation records while preserving the existing table and Actions menu.
   The initial employee data is seeded from `Employee Master - Dummy Financial Data.xlsx`, including 229 Master Employee records and workbook-derived Client and PO data.
4. **Offer Letter Workspace** — Full-screen, four-page editable offer letter editor using the application-managed `public/Offer Letter.docx` template, with candidate and employment fields, compensation calculations, clause/document management, direct document editing, formatting controls, page navigation, validation, candidate-specific draft persistence, and four-page PDF export.
5. **Clients & PO** — Manage clients and purchase orders, including client details, PO allocations, expiry/reminder workflows, and PO/client mappings used by Candidate Join.

## Simulation Notice

Offer letter emails and 24-hour reminder emails are **simulated client-side only** and logged to `localStorage`. No SMTP server or external email provider is connected.
## iFocus Systec HRMS

The application is split into:

- `frontend/` - React, TypeScript, Vite and the offer-letter editor.
- `backend/` - Java 17/Spring Boot DOCX and PDF generation service.

The authoritative offer-letter template is stored at `backend/templates/Offer Letter.docx`.

## Run

From the workspace root:

```bash
npm run backend
npm run frontend
```

The frontend runs at `http://localhost:5173` and the Spring Boot API runs at `http://localhost:3001`.

## Candidate Join Workflow

The Candidate Join Status dropdown follows this operational sequence:

`Email for Documents` -> `Awaiting Documents` -> `Map Client & PO` -> `Awaiting Joining` -> `Joined` -> `Employment Letter` -> `Master Employee`

Status transitions are persisted in browser storage and the backend `joining-status.json` data file. A stage changes only after its popup operation succeeds. Documents Received is a confirmation action within Awaiting Documents, and Joined is a confirmation action within Awaiting Joining. Candidate Join status is derived from completed operations when the application refreshes, preventing cancelled or uncompleted popups from changing workflow state.
