/**
 * @fileoverview Public Marketing Landing Page for TravelPro Travel Operations & ERP Cloud.
 * Showcases core platform capabilities, multi-tenant/multi-branch isolation, RBAC security,
 * and the eight integrated ERP workspace modules with navigation to tenant login.
 */
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  FileCheck2,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  Plane,
  PlugZap,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

// Static feature cards and module catalog displayed in the landing page sections
const KEY_FEATURES = [
  {
    icon: Plane,
    title: 'End-to-End Travel Operations',
    desc: 'Capture multi-service enquiries, create revised quotations, confirm bookings with supplier services & passengers, and store verified travel documents.',
  },
  {
    icon: FileCheck2,
    title: 'GST & TCS Ready Billing',
    desc: 'Generate Sales Invoices, Purchase Bills, and Credit/Debit Adjustment Notes with automatic intra/inter-state CGST, SGST, IGST, and TCS/TDS calculations.',
  },
  {
    icon: Wallet,
    title: 'Unified Financial Management',
    desc: 'Process booking payments with official PDF receipts, record customer receipts, settle vendor payables, track expenses, refunds, and commissions.',
  },
  {
    icon: BookOpen,
    title: 'Automated Double-Entry Ledger',
    desc: 'Every issued bill, payment, and adjustment posts balanced journal entries to Chart of Accounts, Cash/Bank Books, Trial Balance, P&L, and Balance Sheet.',
  },
];

const WORKSPACE_MODULES = [
  { num: '01', name: 'Dashboard', icon: LayoutDashboard, summary: 'Real-time agency KPIs, receivables, payables, and branch summaries.' },
  { num: '02', name: 'Travel Operations', icon: Plane, summary: 'Enquiries, quotations, confirmed bookings, passengers, and travel docs.' },
  { num: '03', name: 'Sales & Purchases', icon: FileCheck2, summary: 'Sales invoices, purchase bills, PDF downloads, and adjustment notes.' },
  { num: '04', name: 'Financial Management', icon: Wallet, summary: 'Receipts, booking payments, vendor payouts, expenses, refunds, and commissions.' },
  { num: '05', name: 'Accounting & Taxation', icon: BookOpen, summary: 'Chart of Accounts, journals, ledgers, cash/bank books, and reconciliation.' },
  { num: '06', name: 'Reports', icon: BarChart3, summary: 'P&L, Balance Sheet, Trial Balance, GST/TCS schedules in PDF, XLSX & CSV.' },
  { num: '07', name: 'Booking Integrations', icon: PlugZap, summary: 'Provider catalog, encrypted credentials, availability search & booking sync.' },
  { num: '08', name: 'Administration', icon: Building2, summary: 'Branches, users, RBAC roles, contacts, employees, subscriptions & audit logs.' },
];

/**
 * Public landing page component with sticky navigation, hero preview,
 * feature highlights, SaaS architecture overview, and footer.
 */
export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-slate-900 selection:bg-teal-200 selection:text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#E7E2D8]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-3 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-[#0B192C] flex items-center justify-center text-teal-400 shadow-sm">
              <Compass className="w-5 h-5" />
            </div>
            <div className="hidden sm:block">
              <div className="text-base font-bold tracking-tight text-[#0B192C] leading-none">
                TRAVELPRO
              </div>
              <div className="text-[10px] font-semibold tracking-widest text-slate-500 uppercase mt-1">
                Travel Operations &amp; ERP Cloud
              </div>
            </div>
            <div className="sm:hidden text-sm font-bold tracking-tight text-[#0B192C]">TRAVELPRO</div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-[#0B192C] transition-colors">
              Key Features
            </a>
            <a href="#multi-branch" className="hover:text-[#0B192C] transition-colors">
              Multi-Branch
            </a>
            <a href="#security" className="hover:text-[#0B192C] transition-colors">
              Security &amp; RBAC
            </a>
            <a href="#modules" className="hover:text-[#0B192C] transition-colors">
              Modules
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-xs sm:text-sm font-semibold bg-[#0B192C] hover:bg-teal-700 text-white shadow-sm transition-all"
            >
              <span>Sign Up</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 right-0 w-[520px] h-[520px] rounded-full bg-teal-500/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-16 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Hero Copy */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-white border border-[#E5DFD5] text-[11px] font-semibold tracking-widest uppercase text-slate-600 shadow-2xs">
              One Platform · Multiple Branches · Unified Travel ERP
            </div>

            <h1
              className="text-3xl sm:text-5xl xl:text-[54px] font-bold text-[#0B192C] tracking-tight leading-[1.1]"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              Everything You Need to Manage, Operate &amp; Grow Your Travel Agency.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              A unified multi-tenant travel agency ERP built to simplify operations. Manage enquiries, quotations, bookings, GST/TCS invoices, payments, double-entry accounting, and multiple branches in one workspace.
            </p>

            <div className="space-y-5 pt-3">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full text-sm font-semibold bg-teal-600 hover:bg-teal-700 text-white shadow-sm shadow-teal-600/20 transition-all"
                >
                  <span>Sign Up</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <a
                  href="#modules"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full text-sm font-semibold bg-white hover:bg-slate-50 text-[#0B192C] border border-[#DFD9CE] transition-colors"
                >
                  Explore 8 Modules
                </a>
              </div>
              <div className="pt-1 text-sm font-medium text-slate-600">
                Designed &amp; Developed by <span className="text-rose-500">♥</span>{' '}
                <a
                  href="https://www.requingroup.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0B192C] underline underline-offset-4 hover:text-teal-700 transition-colors"
                >
                  Requin Solutions Pvt. Ltd.
                </a>
              </div>
            </div>
          </div>

          {/* Illustrative Workspace Preview Card */}
          <div className="lg:col-span-6 relative">
            <div className="bg-white/95 border border-[#E5DFD5] rounded-2xl shadow-xl p-4 sm:p-5">
              {/* Window Top Bar */}
              <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0B192C] flex items-center justify-center text-teal-400">
                    <Compass className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">TravelPro Workspace</div>
                    <div className="text-[11px] text-slate-400">Live Multi-Tenant ERP Console</div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-slate-100 text-slate-600">
                  8 Integrated Modules
                </span>
              </div>

              {/* Inner Preview Grid */}
              <div className="grid grid-cols-12 gap-4">
                <div className="col-span-4 hidden sm:flex flex-col gap-1.5 text-xs">
                  <div className="px-3 py-2 rounded-lg bg-[#0B192C] text-white font-semibold">
                    Dashboard
                  </div>
                  <div className="px-3 py-2 rounded-lg text-slate-600 bg-slate-50">
                    Travel Operations
                  </div>
                  <div className="px-3 py-2 rounded-lg text-slate-600">
                    Sales &amp; Purchases
                  </div>
                  <div className="px-3 py-2 rounded-lg text-slate-600">
                    Financial Mgmt
                  </div>
                  <div className="px-3 py-2 rounded-lg text-slate-600">
                    Accounting &amp; Tax
                  </div>
                </div>

                <div className="col-span-12 sm:col-span-8 space-y-3">
                  <div className="rounded-xl bg-gradient-to-br from-[#0B192C] via-[#102A43] to-[#0F766E] p-4 text-white relative overflow-hidden">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-widest text-teal-300">
                          Agency Operations
                        </div>
                        <div
                          className="text-lg font-semibold mt-1 leading-snug"
                          style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                        >
                          Unified Bookings, Billing &amp; Ledgers
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-mono-num">
                        FY 2026-27
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4 text-xs">
                      <div className="rounded-lg bg-white/10 p-2.5 border border-white/10">
                        <div className="text-[10px] text-slate-300">Workflow Sync</div>
                        <div className="font-semibold text-white mt-0.5">Enquiry → Invoice</div>
                      </div>
                      <div className="rounded-lg bg-white/10 p-2.5 border border-white/10">
                        <div className="text-[10px] text-slate-300">Ledger Engine</div>
                        <div className="font-semibold text-white mt-0.5">Double-Entry Balanced</div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xs:grid-cols-3 sm:grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#EAE4DA]">
                      <div className="text-[11px] font-semibold text-slate-800">Bookings</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Services &amp; Docs</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#EAE4DA]">
                      <div className="text-[11px] font-semibold text-slate-800">GST / TCS</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Auto Tax Split</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#EAE4DA]">
                      <div className="text-[11px] font-semibold text-slate-800">PDF / XLSX</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Audit Exports</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white border border-[#E5DFD5] shadow-md text-xs font-medium text-slate-700 absolute -bottom-4 right-5">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              Built for Multi-Branch Travel Teams
            </div>
          </div>
        </div>
      </section>

      {/* Key Features */}
      <section id="features" className="scroll-mt-20 border-t border-[#E7E2D8] bg-white py-18">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-widest text-teal-700">
              Key Capabilities
            </div>
            <h2
              className="text-3xl font-bold text-[#0B192C]"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              Operational control paired with statutory accounting accuracy.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {KEY_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="p-6 rounded-2xl bg-[#FAF8F5] border border-[#EAE4DA] space-y-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#0B192C] text-teal-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#0B192C]">{feat.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dedicated Multi-Branch & SaaS Isolation Section */}
      <section id="multi-branch" className="scroll-mt-20 border-t border-[#E7E2D8] py-18">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-teal-700">
              <GitBranch className="w-4 h-4" /> Multi-Tenant &amp; Multi-Branch SaaS
            </div>
            <h2
              className="text-3xl font-bold text-[#0B192C] leading-tight"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              Tenant-owned branches with subscription quota governance.
            </h2>
            <p className="text-base text-slate-600 leading-relaxed">
              Every travel agency operates multiple branches directly under one tenant organization. Filter enquiries, quotations, bookings, invoices, ledgers, and reports by branch while enforcing active plan branch and user limits.
            </p>
            <ul className="space-y-2.5 pt-2 text-sm text-slate-700">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                Branch-scoped staff access &amp; HQ consolidated financial visibility
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                Direct Tenant → Branch ownership with active subscription quota checks
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                Strict tenant_id and branch_id isolation across every MongoDB collection
              </li>
            </ul>
          </div>

          <div className="lg:col-span-6 bg-white border border-[#E5DFD5] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              SaaS Ownership Hierarchy
            </div>
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-[#0B192C] text-white flex items-center justify-between">
                <div>
                  <div className="text-xs text-teal-300 font-semibold uppercase">Platform Control Plane</div>
                  <div className="text-sm font-bold mt-0.5">Platform Super Admin (`/sd`)</div>
                </div>
                <span className="px-2.5 py-1 rounded bg-white/10 text-[11px] font-mono-num">Plans &amp; Tenants</span>
              </div>
              <div className="pl-6 border-l-2 border-teal-500/40 space-y-3">
                <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EAE4DA] flex items-center justify-between">
                  <div>
                    <div className="text-xs text-teal-700 font-semibold uppercase">Agency Workspace</div>
                    <div className="text-sm font-bold text-[#0B192C] mt-0.5">Tenant Organization</div>
                  </div>
                  <span className="text-xs text-slate-500">Users, Roles, CoA &amp; Subscriptions</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-4 border-l-2 border-slate-200">
                  <div className="p-3.5 rounded-xl bg-white border border-slate-200">
                    <div className="text-xs font-bold text-[#0B192C]">Branch A (HQ)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Branch Bookings, Invoices &amp; Cash</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white border border-slate-200">
                    <div className="text-xs font-bold text-[#0B192C]">Branch B</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Isolated Staff &amp; Ledger Scope</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Security & RBAC Section */}
      <section id="security" className="scroll-mt-20 border-t border-slate-800 bg-[#0B192C] text-white py-18">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-teal-300">
              <KeyRound className="w-4 h-4" /> Security &amp; Granular RBAC
            </div>
            <h2
              className="text-3xl font-bold text-white leading-tight"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              Role-based permissions and immutable audit trails.
            </h2>
            <p className="text-base text-slate-300 leading-relaxed">
              Separate User, Role, and Permission entities enforce authorization per module and action (`view`, `create`, `edit`, `approve`, `export`, `manage`). Posted accounting entries remain immutable with balanced reversals.
            </p>
            <ul className="space-y-2.5 pt-2 text-sm text-slate-200">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
                JWT Bearer authentication with token-version revocation on logout or password change
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
                Privilege-escalation prevention &amp; system role protection
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
                Encrypted integration credentials &amp; sanitized platform/tenant audit logs
              </li>
            </ul>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-xl bg-white/5 border border-white/10 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-teal-300">Default Roles</div>
              <div className="text-sm font-bold text-white">Tenant Admin, Branch Manager, Accountant, Travel Executive</div>
              <p className="text-xs text-slate-300 leading-relaxed">Plus custom tenant roles tailored to exact module permissions.</p>
            </div>
            <div className="p-5 rounded-xl bg-white/5 border border-white/10 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-teal-300">Separate Sessions</div>
              <div className="text-sm font-bold text-white">Tenant `/` vs Super Admin `/sd`</div>
              <p className="text-xs text-slate-300 leading-relaxed">Isolated Bearer tokens and middleware prevent cross-portal access.</p>
            </div>
            <div className="p-5 rounded-xl bg-white/5 border border-white/10 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-teal-300">Ledger Integrity</div>
              <div className="text-sm font-bold text-white">Balanced &amp; Immutable Journals</div>
              <p className="text-xs text-slate-300 leading-relaxed">Corrections post auditable reversal journals; history is never altered.</p>
            </div>
            <div className="p-5 rounded-xl bg-white/5 border border-white/10 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-teal-300">API Hardening</div>
              <div className="text-sm font-bold text-white">Helmet, Rate Limit &amp; NoSQL Guard</div>
              <p className="text-xs text-slate-300 leading-relaxed">Sanitized inputs, ObjectId validation, and strict CORS checks.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 8 Modules Grid */}
      <section id="modules" className="scroll-mt-20 border-t border-[#E7E2D8] bg-white py-18">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-widest text-teal-700">
                Finalized Architecture
              </div>
              <h2
                className="text-3xl font-bold text-[#0B192C] mt-1"
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                Eight Integrated Business Modules
              </h2>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold bg-[#0B192C] hover:bg-teal-700 text-white transition-colors"
            >
              <span>Sign Up</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {WORKSPACE_MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.num}
                  className="p-5 rounded-xl bg-[#FAF8F5] border border-[#EAE4DA] hover:border-teal-600/40 transition-colors space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-xs font-bold text-teal-700">{m.num}</span>
                    <Icon className="w-4 h-4 text-[#0B192C]" />
                  </div>
                  <div className="text-sm font-bold text-[#0B192C]">{m.name}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{m.summary}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dark Multi-Column Footer (TravelPro Theme) */}
      <footer className="bg-[#081322] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-14 pb-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-slate-800/80">
            <div className="md:col-span-4 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-600/20 border border-teal-400/30 flex items-center justify-center text-teal-400">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-base font-bold tracking-tight text-white leading-none">
                    TRAVELPRO
                  </div>
                  <div className="text-[10px] font-semibold tracking-widest text-teal-300/90 uppercase mt-1">
                    Travel Operations &amp; ERP Cloud
                  </div>
                </div>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed max-w-xs">
                One unified multi-tenant workspace for travel agencies, branches, billing, and double-entry ledgers.
              </p>
            </div>

            <div className="md:col-span-2 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                Platform
              </div>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <a href="#features" className="hover:text-white transition-colors">
                    Key Features
                  </a>
                </li>
                <li>
                  <a href="#modules" className="hover:text-white transition-colors">
                    Modules
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                Operations
              </div>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <a href="#multi-branch" className="hover:text-white transition-colors">
                    Multi-Branch
                  </a>
                </li>
                <li>
                  <a href="#security" className="hover:text-white transition-colors">
                    Security &amp; RBAC
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                Architecture
              </div>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <a href="#modules" className="hover:text-white transition-colors">
                    Eight Modules
                  </a>
                </li>
                <li>
                  <a href="#features" className="hover:text-white transition-colors">
                    Double-Entry ERP
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                Access
              </div>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link to="/login" className="hover:text-teal-300 transition-colors">
                    Sign Up
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div>© 2026 TravelPro Travel Operations &amp; ERP Cloud. All rights reserved.</div>
            <div className="text-slate-500">Built for multi-branch travel agencies &amp; accounting teams.</div>
            <div>
              Designed &amp; Developed by <span className="text-rose-400">♥</span>{' '}
              <a
                href="https://www.requingroup.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-200 underline underline-offset-4 hover:text-teal-300 transition-colors"
              >
                Requin Solutions Pvt. Ltd.
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
