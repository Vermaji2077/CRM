import { getDb, isDbConnected } from './connection';
import { hashPasswordSync } from '../utils/passwordHash';
import { resolveEffectiveRole } from '../config';
import { ensureEnterpriseTablesReady } from '../utils/enterpriseStore';

import { MOCK_USERS } from '../../src/mock/users';
import { MOCK_ORGANIZATIONS } from '../../src/mock/settings';
import { MOCK_LEADS } from '../../src/mock/leads';
import { MOCK_DEALS } from '../../src/mock/deals';
import { MOCK_CONTACTS } from '../../src/mock/contacts';
import { MOCK_COMPANIES } from '../../src/mock/companies';
import { MOCK_TASKS } from '../../src/mock/tasks';
import { MOCK_ACTIVITIES } from '../../src/mock/activities';
import { MULTI_TENANT_MOCK_ADDITIONS } from '../../src/mock/multiTenantData';

async function insertTenantDatasets(onlyMissingTenants: boolean): Promise<void> {
  if (!onlyMissingTenants) return;
  const prisma = getDb();

  const extraOrgs = MOCK_ORGANIZATIONS.filter((o) => o.id !== 'org_inbox_01').map((org) => ({
    id: org.id,
    name: org.name,
    logo: org.logo,
    industry: org.industry,
    currency: org.currency,
    currencySymbol: org.currencySymbol,
    timezone: org.timezone,
    plan: org.plan,
  }));

  if (extraOrgs.length > 0) {
    await prisma.organization.createMany({ data: extraOrgs, skipDuplicates: true });
  }

  const [apexCount, starlightCount] = await Promise.all([
    prisma.company.count({ where: { organizationId: 'org_apex_02' } }),
    prisma.company.count({ where: { organizationId: 'org_starlight_03' } }),
  ]);

  if (apexCount > 0 && starlightCount > 0) {
    return;
  }

  const targetTenantIds: string[] = [];
  if (apexCount === 0) targetTenantIds.push('org_apex_02');
  if (starlightCount === 0) targetTenantIds.push('org_starlight_03');

  const byTenant = <T extends { organizationId?: string; createdAt?: unknown; updatedAt?: unknown }>(
    items: T[]
  ) =>
    items
      .filter((item) => item.organizationId && targetTenantIds.includes(item.organizationId))
      .map((item) => ({
        ...item,
        ...(item.createdAt ? { createdAt: new Date(String(item.createdAt)) } : {}),
        ...(item.updatedAt ? { updatedAt: new Date(String(item.updatedAt)) } : {}),
      }));

  const extraUsers = byTenant(MULTI_TENANT_MOCK_ADDITIONS.users).map((u) => ({
    id: u.id,
    organizationId: u.organizationId,
    name: u.name,
    email: u.email.toLowerCase(),
    passwordHash: hashPasswordSync('demo1234'),
    role: u.role,
    department: u.department,
    phone: u.phone,
    avatarUrl: u.avatarUrl,
    status: u.status,
  }));
  const extraCompanies = byTenant(MULTI_TENANT_MOCK_ADDITIONS.companies);
  const extraContacts = byTenant(MULTI_TENANT_MOCK_ADDITIONS.contacts).map((cnt: any) => ({
    id: cnt.id,
    organizationId: cnt.organizationId,
    name: cnt.name,
    email: cnt.email,
    phone: cnt.phone,
    companyId: cnt.companyId,
    companyName: cnt.companyName,
    jobTitle: cnt.jobTitle,
    location: cnt.location,
    ownerId: cnt.ownerId,
    ownerName: cnt.ownerName,
    status: cnt.status,
    avatarUrl: cnt.avatarUrl,
    linkedin: cnt.linkedin || cnt.linkedinUrl,
    twitter: cnt.twitter,
    notes: cnt.notes,
    ...(cnt.createdAt ? { createdAt: cnt.createdAt } : {}),
    ...(cnt.updatedAt ? { updatedAt: cnt.updatedAt } : {}),
  }));
  const extraLeads = byTenant(MULTI_TENANT_MOCK_ADDITIONS.leads);
  const extraDeals = byTenant(MULTI_TENANT_MOCK_ADDITIONS.deals);
  const extraTasks = byTenant(MULTI_TENANT_MOCK_ADDITIONS.tasks);
  const extraActivities = byTenant(MULTI_TENANT_MOCK_ADDITIONS.activities);

  if (extraUsers.length > 0) await prisma.user.createMany({ data: extraUsers, skipDuplicates: true });
  if (extraCompanies.length > 0) await prisma.company.createMany({ data: extraCompanies as any, skipDuplicates: true });
  if (extraContacts.length > 0) await prisma.contact.createMany({ data: extraContacts as any, skipDuplicates: true });
  if (extraLeads.length > 0) await prisma.lead.createMany({ data: extraLeads as any, skipDuplicates: true });
  if (extraDeals.length > 0) await prisma.deal.createMany({ data: extraDeals as any, skipDuplicates: true });
  if (extraTasks.length > 0) await prisma.task.createMany({ data: extraTasks as any, skipDuplicates: true });
  if (extraActivities.length > 0) await prisma.activity.createMany({ data: extraActivities as any, skipDuplicates: true });

  console.log(`   ✓ Provisioned multi-tenant sample data for: ${targetTenantIds.join(', ')}`);
}

async function ensureCurrentPeriodDashboardData(): Promise<void> {
  if (!isDbConnected()) return;
  const prisma = getDb();
  const currentMonthPrefix = new Date().toISOString().slice(0, 7);

  const existingCurDeals = await prisma.deal.count({
    where: {
      organizationId: 'org_inbox_01',
      expectedCloseDate: { startsWith: currentMonthPrefix },
    },
  });

  if (existingCurDeals === 0) {
    const curDeals = MOCK_DEALS.filter((d) => d.id.startsWith('deal_cur_'));
    for (const d of curDeals) {
      await prisma.deal.upsert({
        where: { id: d.id },
        update: {
          expectedCloseDate: d.expectedCloseDate,
          stage: d.stage,
          probability: d.probability,
        },
        create: {
          id: d.id,
          organizationId: d.organizationId || 'org_inbox_01',
          name: d.name,
          companyId: d.companyId,
          companyName: d.companyName,
          contactId: d.contactId,
          contactName: d.contactName,
          value: d.value,
          stage: d.stage,
          probability: d.probability,
          expectedCloseDate: d.expectedCloseDate,
          ownerId: d.ownerId,
          ownerName: d.ownerName,
          notes: d.notes,
        },
      });
    }
  }

  const existingCurTasks = await prisma.task.count({
    where: {
      organizationId: 'org_inbox_01',
      dueDate: { startsWith: currentMonthPrefix },
    },
  });
  if (existingCurTasks === 0) {
    const curTasks = MOCK_TASKS.filter((t) => t.id.startsWith('tsk_cur_'));
    for (const t of curTasks) {
      await prisma.task.upsert({
        where: { id: t.id },
        update: { dueDate: t.dueDate, status: t.status },
        create: {
          id: t.id,
          organizationId: t.organizationId || 'org_inbox_01',
          title: t.title,
          description: t.description,
          dueDate: t.dueDate,
          priority: t.priority,
          status: t.status,
          assignedToName: t.assignedToName,
          assignedToId: t.assignedToId,
          relatedEntityId: t.relatedEntityId,
          relatedEntityType: t.relatedEntityType,
          relatedEntityName: t.relatedEntityName,
          completedAt: t.completedAt,
        },
      });
    }
  }

  const existingCurActs = await prisma.activity.count({
    where: {
      organizationId: 'org_inbox_01',
      occurredAt: { startsWith: currentMonthPrefix },
    },
  });
  if (existingCurActs === 0) {
    const curActs = MOCK_ACTIVITIES.filter((a) => a.id.startsWith('act_cur_'));
    for (const a of curActs) {
      await prisma.activity.upsert({
        where: { id: a.id },
        update: { occurredAt: a.occurredAt },
        create: {
          id: a.id,
          organizationId: a.organizationId || 'org_inbox_01',
          type: a.type,
          title: a.title,
          description: a.description,
          performedByName: a.performedByName,
          performedById: a.performedById,
          occurredAt: a.occurredAt,
          relatedEntityId: a.relatedEntityId,
          relatedEntityType: a.relatedEntityType,
          relatedEntityName: a.relatedEntityName,
        },
      });
    }
  }

  const curLeads = MOCK_LEADS.filter((l) => l.id.startsWith('lead_cur_'));
  await prisma.lead.createMany({
    data: curLeads.map((l) => ({
      id: l.id,
      organizationId: l.organizationId || 'org_inbox_01',
      name: l.name,
      companyName: l.companyName,
      email: l.email,
      phone: l.phone,
      source: l.source,
      status: l.status,
      leadScore: l.leadScore,
      aiInsight: (l.aiInsight || undefined) as any,
      scoreFactors: (l.scoreFactors || []) as any,
      ownerId: l.ownerId,
      ownerName: l.ownerName,
      estimatedValue: l.estimatedValue,
      title: l.title,
      location: l.location,
      notes: l.notes,
    })),
    skipDuplicates: true,
  });
}

export async function seedDatabase(force: boolean = false): Promise<void> {
  if (!isDbConnected()) {
    return;
  }

  const prisma = getDb();

  try {
    const userCount = await prisma.user.count();

    if (userCount > 0 && !force) {
      await insertTenantDatasets(true);
      await ensureCurrentPeriodDashboardData();
      await ensureEnterpriseTablesReady();
      console.log(`📦 PostgreSQL already populated (${userCount} users present). Checked multi-tenant datasets.`);
      return;
    }

    console.log('🌱 Starting Prisma PostgreSQL dummy data seeding...');

    if (force) {
      await prisma.$transaction([
        prisma.activity.deleteMany(),
        prisma.task.deleteMany(),
        prisma.deal.deleteMany(),
        prisma.lead.deleteMany(),
        prisma.contact.deleteMany(),
        prisma.company.deleteMany(),
        prisma.user.deleteMany(),
        prisma.organization.deleteMany(),
      ]);
      console.log('🧹 Existing tables cleared for fresh seed.');
    }

    const orgRows = MOCK_ORGANIZATIONS.map((org) => ({
      id: org.id,
      name: org.name,
      logo: org.logo,
      industry: org.industry,
      currency: org.currency,
      currencySymbol: org.currencySymbol,
      timezone: org.timezone,
      plan: org.plan,
    }));
    await prisma.organization.createMany({ data: orgRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${orgRows.length} Organizations`);

    const userRows = MOCK_USERS.map((u) => {
      let rawPass = 'sales@inbox2025';
      if (u.role === 'Super Admin' || u.role === 'Admin') rawPass = 'admin@inbox2025';
      else if (u.role === 'Manager') rawPass = 'manager@inbox2025';

      return {
        id: u.id,
        organizationId: u.organizationId || 'org_inbox_01',
        name: u.name,
        email: u.email.toLowerCase(),
        passwordHash: hashPasswordSync(rawPass),
        role: resolveEffectiveRole(u.email, u.role),
        department: u.department,
        phone: u.phone,
        avatarUrl: u.avatarUrl,
        status: u.status,
      };
    });
    await prisma.user.createMany({ data: userRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${userRows.length} Users`);

    const companyRows = MOCK_COMPANIES.map((c) => ({
      id: c.id,
      organizationId: c.organizationId || 'org_inbox_01',
      name: c.name,
      industry: c.industry,
      website: c.website,
      phone: c.phone,
      location: c.location,
      employees: c.employees,
      annualRevenue: c.annualRevenue,
      status: c.status,
      notes: c.notes,
    }));
    await prisma.company.createMany({ data: companyRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${companyRows.length} Companies`);

    const contactRows = MOCK_CONTACTS.map((cnt: any) => ({
      id: cnt.id,
      organizationId: cnt.organizationId || 'org_inbox_01',
      name: cnt.name,
      email: cnt.email,
      phone: cnt.phone,
      companyId: cnt.companyId,
      companyName: cnt.companyName,
      jobTitle: cnt.jobTitle,
      status: cnt.status,
      avatarUrl: cnt.avatarUrl,
      linkedin: cnt.linkedin || cnt.linkedinUrl,
      notes: cnt.notes,
    }));
    await prisma.contact.createMany({ data: contactRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${contactRows.length} Contacts`);

    const leadRows = MOCK_LEADS.map((l) => ({
      id: l.id,
      organizationId: l.organizationId || 'org_inbox_01',
      name: l.name,
      companyName: l.companyName,
      email: l.email,
      phone: l.phone,
      source: l.source,
      status: l.status,
      leadScore: l.leadScore,
      aiInsight: (l.aiInsight || undefined) as any,
      scoreFactors: (l.scoreFactors || []) as any,
      ownerId: l.ownerId,
      ownerName: l.ownerName,
      estimatedValue: l.estimatedValue,
      title: l.title,
      location: l.location,
      notes: l.notes,
      convertedContactId: l.convertedContactId,
      convertedCompanyId: l.convertedCompanyId,
      convertedDealId: l.convertedDealId,
    }));
    await prisma.lead.createMany({ data: leadRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${leadRows.length} Leads`);

    const dealRows = MOCK_DEALS.map((d) => ({
      id: d.id,
      organizationId: d.organizationId || 'org_inbox_01',
      name: d.name,
      companyId: d.companyId,
      companyName: d.companyName,
      contactId: d.contactId,
      contactName: d.contactName,
      value: d.value,
      stage: d.stage,
      probability: d.probability,
      expectedCloseDate: d.expectedCloseDate,
      ownerId: d.ownerId,
      ownerName: d.ownerName,
      notes: d.notes,
    }));
    await prisma.deal.createMany({ data: dealRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${dealRows.length} Deals`);

    const taskRows = MOCK_TASKS.map((t: any) => ({
      id: t.id,
      organizationId: t.organizationId || 'org_inbox_01',
      title: t.title,
      description: t.description,
      dueDate: t.dueDate,
      priority: t.priority,
      status: t.status,
      assignedToName: t.assignedToName,
      assignedToId: t.assignedToId,
      relatedEntityId: t.relatedEntityId,
      relatedEntityType: t.relatedEntityType,
      relatedEntityName: t.relatedEntityName,
      completedAt: t.completedAt,
    }));
    await prisma.task.createMany({ data: taskRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${taskRows.length} Tasks`);

    const activityRows = MOCK_ACTIVITIES.map((a: any) => ({
      id: a.id,
      organizationId: a.organizationId || 'org_inbox_01',
      type: a.type,
      title: a.title,
      description: a.description,
      performedByName: a.performedByName,
      performedById: a.performedById,
      occurredAt: a.occurredAt,
      relatedEntityId: a.relatedEntityId,
      relatedEntityType: a.relatedEntityType,
      relatedEntityName: a.relatedEntityName,
    }));
    await prisma.activity.createMany({ data: activityRows, skipDuplicates: true });
    console.log(`   ✓ Seeded ${activityRows.length} Activities`);

    await insertTenantDatasets(true);
    await ensureEnterpriseTablesReady();
    console.log('✅ Dummy data seeding complete! All mock entities inserted into PostgreSQL via Prisma.\n');
  } catch (err) {
    console.error('Seeding error:', err);
    throw err;
  }
}
