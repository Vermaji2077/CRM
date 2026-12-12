import { describe, it, expect, beforeEach } from '@jest/globals';
import { hashPassword, hashPasswordSync, verifyPassword } from '../../server/utils/passwordHash';
import { performanceCache, normalizeOrgKey } from '../../server/utils/performanceCache';
import { getOrgIds, getOrgWhere, normalizeEntityBinding } from '../../server/utils/activityLogger';
import { loginSchema, registerSchema } from '../../server/validators/authValidators';
import {
  createActivitySchema,
  createCompanySchema,
  createContactSchema,
  createDealSchema,
  createLeadSchema,
  createTaskSchema,
  markDealLostSchema,
  updateCompanySchema,
  updateContactSchema,
  updateDealSchema,
  updateDealStageSchema,
  updateLeadSchema,
  updateTaskSchema,
} from '../../server/validators/crmValidators';

describe('Unit Suite: Security Hashing, Cache, Entity Normalization & Zod Schemas', () => {
  beforeEach(() => {
    performanceCache.clearAll();
  });

  describe('Scrypt Password Hashing Utility', () => {
    it('hashes passwords asynchronously and verifies valid vs wrong passwords', async () => {
      const hash = await hashPassword('StrongPass@2026');
      expect(hash.startsWith('scrypt$')).toBe(true);
      expect(await verifyPassword('StrongPass@2026', hash)).toBe(true);
      expect(await verifyPassword('WrongPass@2026', hash)).toBe(false);
      expect(await verifyPassword('anything', '')).toBe(false);
    });

    it('hashes synchronously with unique random salts per call', async () => {
      const h1 = hashPasswordSync('SamePass@1');
      const h2 = hashPasswordSync('SamePass@1');
      expect(h1).not.toBe(h2);
      expect(await verifyPassword('SamePass@1', h1)).toBe(true);
      expect(await verifyPassword('SamePass@1', h2)).toBe(true);
    });
  });

  describe('Multi-Tenant Cache & Activity Entity Binding', () => {
    it('isolates org keys cleanly across tenants', () => {
      expect(normalizeOrgKey('org_inbox_01')).toBe('org_inbox_01');
      expect(normalizeOrgKey('org_apex_02')).toBe('org_apex_02');
      expect(getOrgIds('org_inbox_01')).toEqual(['org_inbox_01']);
      expect(getOrgWhere('org_starlight_03')).toBe('org_starlight_03');
    });

    it('normalizes unified relatedEntity* fields into typed relation columns and vice versa', () => {
      const fromUnified = normalizeEntityBinding<Record<string, any>>({
        relatedEntityType: 'Deal',
        relatedEntityId: 'deal_9',
        relatedEntityName: 'Enterprise Deal',
      });
      expect(fromUnified.relatedDealId).toBe('deal_9');
      expect(fromUnified.relatedDealName).toBe('Enterprise Deal');

      const fromTyped = normalizeEntityBinding<Record<string, any>>({
        relatedLeadId: 'lead_7',
        relatedLeadName: 'Priya Menon',
      });
      expect(fromTyped.relatedEntityType).toBe('Lead');
      expect(fromTyped.relatedEntityId).toBe('lead_7');
      expect(fromTyped.relatedEntityName).toBe('Priya Menon');
    });
  });

  describe('Auth & CRM Zod Validation Coverage', () => {
    it('enforces login and registration field constraints strictly', () => {
      expect(loginSchema.safeParse({ email: 'Admin@Inbox.com', password: 'secret', targetRole: 'admin' }).success).toBe(true);
      expect(loginSchema.safeParse({ email: 'bad email@test.com', password: 'secret' }).success).toBe(false);

      expect(
        registerSchema.safeParse({
          name: 'Karan   Sharma',
          email: 'karan@inboxinfotech.com',
          password: 'Password@123',
        }).success
      ).toBe(false);

      expect(
        registerSchema.safeParse({
          name: 'Karan Sharma',
          email: 'karan@inboxinfotech.com',
          password: 'weak',
        }).success
      ).toBe(false);
    });

    it('validates all create and partial update CRM schemas including PostgreSQL null fields', () => {
      expect(
        createLeadSchema.safeParse({
          name: 'Meera Nair',
          companyName: 'FinStack Solutions',
          email: 'meera@finstack.io',
          phone: '+91 98111 22334',
          ownerId: null,
          notes: null,
        }).success
      ).toBe(true);

      const nullCoercedLead = updateLeadSchema.parse({ title: null, companySize: null, location: null, notes: null });
      expect(nullCoercedLead.title).toBeUndefined();
      expect(nullCoercedLead.notes).toBeUndefined();

      expect(
        updateDealSchema.safeParse({
          name: 'Updated Deal',
          contactId: null,
          contactName: null,
          lostReason: null,
          notes: null,
        }).success
      ).toBe(true);

      expect(updateDealStageSchema.safeParse({ stage: 'Negotiation', probability: 80 }).success).toBe(true);
      expect(markDealLostSchema.safeParse({ lostReason: 'Budget Frozen', notes: null }).success).toBe(true);
      expect(updateCompanySchema.safeParse({ email: null, website: null, phone: null, ownerId: 'usr_2' }).success).toBe(true);
      expect(updateContactSchema.safeParse({ linkedin: null, twitter: null, jobTitle: null }).success).toBe(true);
      expect(updateTaskSchema.safeParse({ dueTime: null, description: null, relatedEntityId: null }).success).toBe(true);

      expect(
        createActivitySchema.safeParse({
          type: 'Demo',
          title: 'Product Walkthrough',
          description: 'Walked CTO through multi-tenant CRM workflow',
          durationMinutes: null,
          outcome: null,
        }).success
      ).toBe(true);

      // Invalid rejections
      expect(createDealSchema.safeParse({ name: 'D', companyId: '', companyName: '', value: -5, expectedCloseDate: '' }).success).toBe(false);
      expect(createCompanySchema.safeParse({ name: 'Acme  Inc', industry: 'IT' }).success).toBe(false);
      expect(createContactSchema.safeParse({ name: 'A', email: 'bad', companyId: '', companyName: '' }).success).toBe(false);
      expect(createTaskSchema.safeParse({ title: 'Ab', dueDate: '' }).success).toBe(false);
    });
  });
});
