---
title: Tenant Portal - Plan
type: feat
date: 2026-11-26
topic: tenant-portal
artifact_contract: ce-unified-plan/v1
artifact_readiness: draft
product_contract_source: conversation
execution: code
status: deferred
---

# Tenant Portal - Plan

> **Status: deferred.** Agreed on 2026-11-26 as the next feature after the
> sheet import, the Pending status and Word uploads shipped. Nothing here is
> built yet, and the open questions below need the owner's answers before it is.

## Goal Capsule

- **Objective.** Let a tenant sign in and see their own record — their rent, what is paid and what is still owed, and their own documents — and nothing else in the house.
- **Authority hierarchy.** Requirements (R-IDs) win on product behaviour. Where a Next.js API is in question, `node_modules/next/dist/docs/` outranks any other source, including this plan.
- **Execution profile.** The read guard is split first (U1), before any tenant account can exist. Until then a tenant must not be approved at all — see the Problem Frame.
- **Stop conditions.** Stop and ask if any route would serve a tenant data about another tenant, about bills, or about the house totals; or if an authorization check would live anywhere other than the data access layer.
- **Open blockers.** The open questions under Outstanding Questions.

---

## Product Contract

### Summary

Add a fourth kind of account, *tenant*, linked to exactly one tenant record. A tenant who signs in lands on a single page about themselves: the unit they rent, their monthly rent, every month of their rent history with its status, and the documents on their file. They never see the year sheet, the bills, other tenants, the accounts screen or the audit log.

### Problem Frame

Today every approved account is family. Accounts are not linked to tenants, and "approved" is the only check on reading: eleven route handlers call `requireApproved`, so a View-only account reads the whole house — every tenant's rent, phone number and uploaded ID documents, and the household's income and bills.

So a tenant who uses **Ask for access** today must be rejected. The owner was told this on 2026-11-26. This plan replaces "reject them" with a role that is safe to grant.

### Key Decisions (proposed — confirm before building)

- **A tenant account is linked to one tenant record, set by the owner at approval.** The tenant registers through the existing **Ask for access** page; the owner approves them as *Tenant* and picks which tenant record they are. Keeps the self-registration flow (no password ever sent over WhatsApp) and keeps approval with the owner.
- **Family reads move behind a family-only guard.** `requireApproved` becomes `requireFamily` (owner, super-admin, viewer) on every existing read. A tenant reaches only routes written for them, guarded by `requireTenantSelf`. Safer than adding exclusions one route at a time, because a route added later is closed to tenants by default.
- **Tenants read; family records.** A tenant cannot mark rent paid or change any figure. What they owe is what the family recorded.
- **When the tenancy ends, the account stops opening.** A tenant whose last tenancy has ended sees a short "your tenancy has ended" page and nothing else.

### Requirements

- **R1.** An account has one of four roles: owner, super-admin, viewer, tenant. A tenant account carries exactly one `tenant_id`; no other role carries one. Enforced by the database, not only the application.
- **R2.** The owner can approve a waiting account as *Tenant* and must choose the tenant record at the same time. Only the owner can do this.
- **R3.** A signed-in tenant sees: their current unit and monthly rent; every month of every tenancy they have held, with amount and Paid / Pending / Upcoming; the total they have paid; and their own documents, which they can open.
- **R4.** A signed-in tenant cannot read, by any route, anything about another tenant, any bill, any unit they do not rent, the year sheet or totals, the accounts list, or the audit log. Every such request returns 403.
- **R5.** A tenant never sees another tenant's name, including in a unit's history.
- **R6.** Every family read route refuses a tenant. A structural test asserts this for every route handler, including ones added later — the same shape as the existing "no route left unguarded" test.
- **R7.** Tenant sign-ins and anything a tenant does are written to the audit log.
- **R8.** The owner can unlink or remove a tenant account at any time; the tenant record and its history are untouched.

### Outstanding Questions

1. **Uploads.** Can a tenant upload files — a payment receipt, a meter photo? If yes, the family needs to see which files came from the tenant, and the same 10 MB and type limits apply.
2. **What "owed" looks like.** Should Pending rent be shown to the tenant as "due", with the amount? Upcoming months as "not due yet"?
3. **Language.** English only, or Bangla as well for tenants?
4. **Getting the link to them.** There is no email. Does the owner send the site address on WhatsApp, and is a printed note with the address useful?
5. **Phone and notes.** Should a tenant see the phone number and notes the family keeps on them? Notes are probably family-only.

### Scope Boundaries

- No payments through the site. It records rent; it does not collect it.
- No messaging between tenants and the family.
- No email or SMS — the app sends none today.

---

## Implementation Units (sketch)

### U1. Split the read guard
`requireFamily` replaces `requireApproved` on all eleven routes; `requireTenantSelf(actor, tenantId)` added. Structural test: every route under `app/api` other than the tenant routes and auth refuses a tenant. Lands before any tenant account can be created.

### U2. Schema
`account_role` gains `tenant`; `accounts.tenant_id` (nullable FK to `tenants`, `on delete set null`); a check constraint that `tenant_id` is set if and only if the role is `tenant`. Migration via `db:generate`, never `push`.

### U3. Approval
Accounts screen: approve as *Tenant* with a tenant picker. Owner-only, audited.

### U4. Tenant read API
`GET /api/me/tenancy` (own tenancies and rent entries, no other names), `GET /api/me/documents`, and file reads that check the document belongs to the signed-in tenant.

### U5. Tenant view
One page for tenants — unit, rent, history with status pills, documents — with its own minimal header (no family navigation). Signing in as a tenant lands here; every family page redirects here.

### U6. Ended tenancies
A tenant with no current tenancy sees "your tenancy has ended" and can still sign out.

### U7. Uploads (only if Outstanding Question 1 is yes)
Tenant uploads to their own record, flagged as tenant-supplied in the family's document list.

## Verification Contract

- A tenant account gets 403 from every family route (structural test, R6).
- A tenant can read only their own tenancies and documents, including across a rent change that split their tenancy.
- A tenant whose tenancy has ended sees nothing but the ended page.
- Approving as Tenant without picking a record is refused.
