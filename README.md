# RBM Wedding Palace – Complete Wedding & Banquet Management ERP

A production-ready Wedding & Banquet Management ERP built for **RBM Wedding Palace, Dhanbad, Jharkhand, India**.

## Architecture & Tech Stack
- **Backend**: NestJS, TypeScript, Prisma ORM, PostgreSQL 16, JWT + Refresh Token Auth, RBAC, Decimal.js financial math, Puppeteer A4 PDF generation, S3-compatible storage (MinIO / local fallback), Helmet, Throttler.
- **Frontend**: React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide Icons.
- **Database**: 39 normalized PostgreSQL tables covering RBAC, 5 Venue Sections, 3 Wedding Packages, Central Fixed Pricing Catalogue, Quotation Engine, Booking & Conflict Prevention, Immutable Payment Ledger, Rooms & 2BHK Flats, Decorations, Food & Menus, Staff & Inventory, Audit Logs, and WhatsApp Cloud API logs.

## Development Seed Accounts
> **Important:** Change all seed passwords before deploying to production.

| Role | Email | Password |
|---|---|---|
| Super Admin | `superadmin@rbmpalace.com` | `RbmSuper@2026!` |
| Admin | `admin@rbmpalace.com` | `RbmAdmin@2026!` |
| Receptionist | `reception@rbmpalace.com` | `RbmReception@2026!` |

## Local Development Setup

### 1. Database & Environment
Ensure PostgreSQL 16 is running locally and create the database `rbm_wedding_palace`:
```bash
createdb rbm_wedding_palace
```
Configure `backend/.env` (see `backend/.env` for defaults) and `frontend/.env`.

### 2. Backend Setup
```bash
cd backend
npm install
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
npm run start:dev
```
Backend API runs at `http://localhost:3000/api`.

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Frontend runs at `http://localhost:5173`.

## Docker Deployment
Run the entire stack (PostgreSQL, MinIO S3 storage, NestJS Backend, Nginx Frontend) with:
```bash
docker compose up -d --build
```
- Frontend: `http://localhost:8080`
- Backend API: `http://localhost:3000/api`
- MinIO Console: `http://localhost:9001`

## Database Backup & Recovery
### Automated Backup
```bash
pg_dump -h localhost -U rbm_user -F c -b -v -f "rbm_backup_$(date +%Y%m%d).dump" rbm_wedding_palace
```
### Recovery
```bash
pg_restore -h localhost -U rbm_user -d rbm_wedding_palace -c -v rbm_backup_YYYYMMDD.dump
```
