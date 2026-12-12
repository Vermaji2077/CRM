-- Step 1: Align PostgreSQL indexes with real query patterns while preserving
-- existing functional and partial indexes.

-- Preserve functional/partial indexes not represented directly in Prisma DSL
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_lower_uq"
  ON "users" (lower("email"));

CREATE INDEX IF NOT EXISTS "contacts_org_email_idx"
  ON "contacts" ("organization_id", lower("email"));

CREATE INDEX IF NOT EXISTS "leads_org_email_idx"
  ON "leads" ("organization_id", lower("email"));

CREATE INDEX IF NOT EXISTS "leads_org_status_active_idx"
  ON "leads" ("organization_id", "status")
  WHERE ("is_deleted" = false);

CREATE INDEX IF NOT EXISTS "leads_org_score_desc_idx"
  ON "leads" ("organization_id", "lead_score" DESC, "estimated_value" DESC)
  WHERE ("is_deleted" = false);

-- Companies
CREATE INDEX IF NOT EXISTS "companies_org_created_idx"
  ON "companies" ("organization_id", "created_at");

CREATE INDEX IF NOT EXISTS "companies_org_status_idx"
  ON "companies" ("organization_id", "status");

-- Contacts (was missing organization_id lead index in schema.prisma)
CREATE INDEX IF NOT EXISTS "contacts_org_created_idx"
  ON "contacts" ("organization_id", "created_at");

CREATE INDEX IF NOT EXISTS "contacts_org_company_idx"
  ON "contacts" ("organization_id", "company_id");

CREATE INDEX IF NOT EXISTS "contacts_org_status_idx"
  ON "contacts" ("organization_id", "status");

-- Leads
CREATE INDEX IF NOT EXISTS "leads_org_active_created_idx"
  ON "leads" ("organization_id", "is_deleted", "created_at");

-- Deals
CREATE INDEX IF NOT EXISTS "deals_org_company_idx"
  ON "deals" ("organization_id", "company_id");

CREATE INDEX IF NOT EXISTS "deals_org_created_idx"
  ON "deals" ("organization_id", "created_at");

CREATE INDEX IF NOT EXISTS "deals_org_owner_idx"
  ON "deals" ("organization_id", "owner_id");

-- Tasks
CREATE INDEX IF NOT EXISTS "tasks_org_due_created_idx"
  ON "tasks" ("organization_id", "due_date", "created_at");

CREATE INDEX IF NOT EXISTS "tasks_org_assigned_idx"
  ON "tasks" ("organization_id", "assigned_to_id");

CREATE INDEX IF NOT EXISTS "tasks_org_related_entity_idx"
  ON "tasks" ("organization_id", "related_entity_id");

CREATE INDEX IF NOT EXISTS "tasks_org_related_contact_idx"
  ON "tasks" ("organization_id", "related_contact_id");

-- Activities (cover tenant-scoped relation lookups & OR filters)
CREATE INDEX IF NOT EXISTS "activities_org_type_occurred_idx"
  ON "activities" ("organization_id", "type", "occurred_at");

CREATE INDEX IF NOT EXISTS "activities_org_related_entity_idx"
  ON "activities" ("organization_id", "related_entity_id");

CREATE INDEX IF NOT EXISTS "activities_org_related_lead_idx"
  ON "activities" ("organization_id", "related_lead_id");

CREATE INDEX IF NOT EXISTS "activities_org_related_contact_idx"
  ON "activities" ("organization_id", "related_contact_id");

CREATE INDEX IF NOT EXISTS "activities_org_related_company_idx"
  ON "activities" ("organization_id", "related_company_id");

CREATE INDEX IF NOT EXISTS "activities_org_related_deal_idx"
  ON "activities" ("organization_id", "related_deal_id");

CREATE INDEX IF NOT EXISTS "activities_org_performed_by_idx"
  ON "activities" ("organization_id", "performed_by_id");

-- Notifications
CREATE INDEX IF NOT EXISTS "notifications_org_user_created_idx"
  ON "notifications" ("organization_id", "user_id", "created_at");
