# Inbox Sales CRM

Enterprise multi-tenant B2B CRM, Support Desk, Marketing Growth, and Revenue Intelligence platform built with **React 19**, **TypeScript**, **Express**, **Prisma**, and **Neon Serverless PostgreSQL** (with resilient local JSON fallback).

## Core Capabilities
- **Lead-to-Cash CRM Pipeline:** Predictive lead scoring (`0–100`), atomic Lead conversion (Company + Contact + Deal), interactive 6-stage Kanban pipeline, Bulk CSV/TSV Import, and cross-linked Company & Contact drawers.
- **Support & Ticket Management (`/tickets`):** SLA tracking (`Urgent` 4h / `High` 8h / `Medium` 24h / `Low` 72h), L1/L2 escalations, queue assignment (`Support Executive`), AI ticket classification, sentiment analysis, and thread summarization.
- **Marketing & Customer Segments (`/marketing`):** Dynamic multi-entity segment builder (`Lead`, `Contact`, `Company`) with live audience previews, matched-record drill-downs, and multi-channel campaign metrics.
- **Knowledge Base & RAG Assistant (`/knowledge`):** Searchable internal SOPs & playbooks paired with an AI Q&A assistant linking straight to cited articles.
- **Workflow Automation & API Hub (`/automation`):** Event-driven CRM workflow rules, scoped `X-API-Key` management, and outbound webhooks.
- **7-Role RBAC & Multi-Tenancy:** Enforced across React UI and Express API (`Super Admin`, `Admin`, `Manager`, `Sales`, `Support Executive`, `Marketing Executive`, `Viewer`).

## Prerequisites
- Node.js 20+
- A **Neon PostgreSQL** database (`DATABASE_URL` with `sslmode=require`), or local offline fallback for quick testing.

## Local Setup

1. Install dependencies:
   `npm install`
2. Configure environment variables by copying [`.env.example`](.env.example) to `.env` and setting:
   - `DATABASE_URL` — Neon PostgreSQL connection string (pooled `-pooler` or direct)
   - `JWT_SECRET` — Strong random signing secret for production
   - `GROQ_API_KEY` — Optional key for live `InboxAI Copilot` LLM responses
3. Sync Prisma schema & seed sample multi-tenant data:
   `npm run db:push`
   `npm run db:seed`
4. Start development server (Express + Vite):
   `npm run dev`

## Seeded Demo Accounts
| Role | Email | Default Password |
| :--- | :--- | :--- |
| **Super Admin** | `admin@inboxinfotech.com` | `admin@inbox2025` |
| **Admin** | `ananya@inboxinfotech.com` | `admin@inbox2025` |
| **Manager** | `manager@inboxinfotech.com` | `manager@inbox2025` |
| **Sales** | `sales@inboxinfotech.com` | `sales@inbox2025` |
| **Support Executive** | `support@inboxinfotech.com` | `support@inbox2025` |
| **Marketing Executive** | `marketing@inboxinfotech.com` | `marketing@inbox2025` |

## Testing, Production Build & API Collection
- **Production Frontend Build:** `npm run build` (`vite build`)
- **Jest Multi-Project Suite:** `npm run test:jest` (`unit`, `modules`, `components`, `api`, `security`, `load`)
- **API & Security Tests:** `npm run test` (`tsx tests/run-all.ts`)
- **Postman QA Suite:** Import [`Inbox_Sales_CRM_Postman_Collection.json`](Inbox_Sales_CRM_Postman_Collection.json) (**17 folders / 125 requests** with SLA timing checks and self-cleaning teardown).
- **Docker Compose:** `docker compose up --build`

## Project Docs
- [`API_AND_FUNCTIONAL_FLOWS.md`](API_AND_FUNCTIONAL_FLOWS.md) — End-to-end functional flows, deep-links & complete 113-endpoint API reference
- [`DOCUMENTATION.md`](DOCUMENTATION.md) — Functional architecture, 16-page walkthrough & schema reference
- [`PROJECT_PRESENTATION_GUIDE.md`](PROJECT_PRESENTATION_GUIDE.md) — Executive presentation deck, RBAC matrix, API surface & Supervisor Q&A
