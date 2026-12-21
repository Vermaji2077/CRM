import { Lead, Contact, Company, Deal, Task, Activity, User, Organization, PipelineStageConfig, CustomFieldConfig, DashboardKpiSummary } from '../types';
import { MOCK_USERS } from './users';
import { MOCK_COMPANIES } from './companies';
import { MOCK_CONTACTS } from './contacts';
import { MOCK_LEADS } from './leads';
import { MOCK_DEALS } from './deals';
import { MOCK_TASKS } from './tasks';
import { MOCK_ACTIVITIES } from './activities';
import { MOCK_ORGANIZATIONS, MOCK_PIPELINE_STAGES, MOCK_CUSTOM_FIELDS } from './settings';
import { MULTI_TENANT_MOCK_ADDITIONS } from './multiTenantData';
import { getActiveOrganizationId, setActiveOrganizationStorage } from '../services/api';
import { calculatePredictiveLeadScore } from '../utils/leadScoring';

class MockDatabase {
  private users: User[] = [];
  private companies: Company[] = [];
  private contacts: Contact[] = [];
  private leads: Lead[] = [];
  private deals: Deal[] = [];
  private tasks: Task[] = [];
  private activities: Activity[] = [];
  private organizations: Organization[] = [MOCK_ORGANIZATIONS[0]];
  private pipelineStages: PipelineStageConfig[] = [...MOCK_PIPELINE_STAGES];
  private customFields: CustomFieldConfig[] = [];
  private activeOrganizationId: string = getActiveOrganizationId();

  constructor() {
    this.loadFromStorage();
  }

  private normalizeMockDates() {
    const now = Date.now();
    const msHour = 3600 * 1000;
    const msDay = 24 * msHour;

    // Check if dates require calibration to current live timestamp
    let needsRefresh = true;
    try {
      const dateVersion = localStorage.getItem('inbox_crm_date_v5');
      if (dateVersion === 'v5' && this.leads.length > 0) {
        const leadDiff = Math.abs(now - new Date(this.leads[0].createdAt || 0).getTime());
        if (leadDiff < 24 * msHour) {
          needsRefresh = false;
        }
      }
    } catch {
      needsRefresh = true;
    }

    if (needsRefresh) {
      // Relative distribution offsets for leads (hours ago)
      // Leads 0-5 are created today (1h to 6h ago)
      // Leads 6-13 are created within the last 7 days
      // Leads 14-25 are created within the last 30 days
      // Leads 26+ are created in 90 days / this year
      this.leads = this.leads.map((l, i) => {
        let offsetHours: number;
        if (i < 6) {
          offsetHours = 1 + i * 0.9; // Today (1h, 1.9h, 2.8h, 3.7h, 4.6h, 5.5h ago)
        } else if (i < 14) {
          offsetHours = 24 + (i - 6) * 16; // Last 7 days (1 to 5 days ago)
        } else if (i < 26) {
          offsetHours = 7 * 24 + (i - 14) * 24; // Last 30 days
        } else if (i < 34) {
          offsetHours = 32 * 24 + (i - 26) * 72; // Last 90 days
        } else {
          offsetHours = 95 * 24 + (i - 34) * 120; // This year
        }
        const created = new Date(now - offsetHours * msHour).toISOString();
        return {
          ...l,
          createdAt: created,
          updatedAt: created,
          lastContactedAt: new Date(now - Math.floor(offsetHours * 0.3 * msHour)).toISOString(),
        };
      });

      // Relative distribution offsets for deals
      this.deals = this.deals.map((d, i) => {
        let createdOffsetDays = 0;
        let closeOffsetDays = 30;
        if (i < 4) {
          createdOffsetDays = 0.2 + i * 0.2; // Today
          closeOffsetDays = 5 + i * 3;
        } else if (i < 12) {
          createdOffsetDays = 1.5 + (i - 4) * 0.7; // Last 7 days
          closeOffsetDays = 7 + (i - 4) * 2;
        } else if (i < 22) {
          createdOffsetDays = 8 + (i - 12) * 2; // Last 30 days
          closeOffsetDays = 20 + (i - 12) * 2;
        } else if (i < 28) {
          createdOffsetDays = 35 + (i - 22) * 5; // Last 90 days
          closeOffsetDays = 50 + (i - 22) * 4;
        } else {
          createdOffsetDays = 95 + (i - 28) * 15; // This year
          closeOffsetDays = 120;
        }
        return {
          ...d,
          createdAt: new Date(now - createdOffsetDays * msDay).toISOString(),
          updatedAt: new Date(now - (createdOffsetDays * 0.5) * msDay).toISOString(),
          expectedCloseDate: new Date(now + closeOffsetDays * msDay).toISOString().split('T')[0],
        };
      });

      // Relative distribution for tasks
      const todayDateStr = new Date(now).toISOString().split('T')[0];
      this.tasks = this.tasks.map((t, i) => {
        let dueOffsetDays = 0;
        let isOverdue = false;
        let taskStatus = t.status;

        if (i < 6) {
          // Due today!
          dueOffsetDays = 0;
          if (taskStatus === 'Completed') taskStatus = 'Pending';
        } else if (i < 10) {
          // Overdue by 1-2 days (urgent pending follow up)
          dueOffsetDays = -(1 + (i - 6) * 0.5);
          isOverdue = true;
          if (taskStatus === 'Completed') taskStatus = 'Pending';
        } else if (i < 20) {
          // Due within next 2-7 days
          dueOffsetDays = 1.5 + (i - 10) * 0.5;
        } else if (i < 35) {
          // Due within next 8-30 days
          dueOffsetDays = 8 + (i - 20) * 1.4;
        } else {
          // Due within next 31-90 days
          dueOffsetDays = 32 + (i - 35) * 3;
        }

        const calculatedDue = dueOffsetDays === 0
          ? todayDateStr
          : new Date(now + dueOffsetDays * msDay).toISOString().split('T')[0];

        return {
          ...t,
          dueDate: calculatedDue,
          status: taskStatus,
          createdAt: new Date(now - (Math.abs(dueOffsetDays) + 2) * msDay).toISOString(),
          updatedAt: new Date(now - 0.5 * msDay).toISOString(),
        };
      });

      // Relative distribution for activities
      const actOffsetsHours = [0.5, 1.5, 3, 5, 20, 48, 96, 160, 300, 600, 1200];
      this.activities = this.activities.map((a, i) => {
        const offset = (actOffsetsHours[i % actOffsetsHours.length] || (i + 1) * 12) * msHour;
        return {
          ...a,
          occurredAt: new Date(now - offset).toISOString(),
        };
      });

      // Relative distribution for contacts & companies
      this.contacts = this.contacts.map((c, i) => {
        const offsetDays = i < 6 ? 0.3 : i < 16 ? 3 : i < 30 ? 18 : 60;
        return {
          ...c,
          createdAt: new Date(now - offsetDays * msDay).toISOString(),
          updatedAt: new Date(now - offsetDays * msDay).toISOString(),
        };
      });

      this.companies = this.companies.map((c, i) => {
        const offsetDays = i < 4 ? 0.2 : i < 12 ? 4 : i < 22 ? 20 : 70;
        return {
          ...c,
          createdAt: new Date(now - offsetDays * msDay).toISOString(),
          updatedAt: new Date(now - offsetDays * msDay).toISOString(),
        };
      });

      try {
        localStorage.setItem('inbox_crm_date_v5', 'v5');
      } catch {}

      this.saveToStorage();
    }
  }

  private loadFromStorage() {
    try {
      const stored = localStorage.getItem('inbox_crm_local_state_v2');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed.leads)) this.leads = parsed.leads;
        if (Array.isArray(parsed.deals)) this.deals = parsed.deals;
        if (Array.isArray(parsed.contacts)) this.contacts = parsed.contacts;
        if (Array.isArray(parsed.companies)) this.companies = parsed.companies;
        if (Array.isArray(parsed.tasks)) this.tasks = parsed.tasks;
        if (Array.isArray(parsed.activities)) this.activities = parsed.activities;
        if (Array.isArray(parsed.users)) this.users = parsed.users;
        if (Array.isArray(parsed.pipelineStages)) this.pipelineStages = parsed.pipelineStages;
        if (Array.isArray(parsed.customFields)) this.customFields = parsed.customFields;
        if (Array.isArray(parsed.organizations) && parsed.organizations.length > 0) {
          this.organizations = parsed.organizations;
        }
        if (parsed.activeOrganizationId) {
          this.activeOrganizationId = parsed.activeOrganizationId;
          setActiveOrganizationStorage(this.activeOrganizationId);
        }
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  private saveToStorage() {
    try {
      localStorage.setItem('inbox_crm_local_state_v2', JSON.stringify({
        leads: this.leads,
        deals: this.deals,
        contacts: this.contacts,
        companies: this.companies,
        tasks: this.tasks,
        activities: this.activities,
        users: this.users,
        pipelineStages: this.pipelineStages,
        customFields: this.customFields,
        organizations: this.organizations,
        activeOrganizationId: this.activeOrganizationId,
      }));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('crm-data-changed'));
      }
    } catch {
      // Storage unavailable or quota exceeded
    }
  }

  public resetToDefaults() {
    this.users = [...MOCK_USERS, ...MULTI_TENANT_MOCK_ADDITIONS.users];
    this.companies = [...MOCK_COMPANIES, ...MULTI_TENANT_MOCK_ADDITIONS.companies];
    this.contacts = [...MOCK_CONTACTS, ...MULTI_TENANT_MOCK_ADDITIONS.contacts];
    this.leads = [...MOCK_LEADS, ...MULTI_TENANT_MOCK_ADDITIONS.leads];
    this.deals = [...MOCK_DEALS, ...MULTI_TENANT_MOCK_ADDITIONS.deals];
    this.tasks = [...MOCK_TASKS, ...MULTI_TENANT_MOCK_ADDITIONS.tasks];
    this.activities = [...MOCK_ACTIVITIES, ...MULTI_TENANT_MOCK_ADDITIONS.activities];
    this.organizations = [...MOCK_ORGANIZATIONS];
    this.pipelineStages = [...MOCK_PIPELINE_STAGES];
    this.customFields = [...MOCK_CUSTOM_FIELDS];
    this.activeOrganizationId = 'org_inbox_01';
    setActiveOrganizationStorage('org_inbox_01');
    this.saveToStorage();
  }

  public getActiveOrganizationId(): string {
    return this.activeOrganizationId;
  }

  public setActiveOrganizationId(orgId: string): void {
    this.activeOrganizationId = orgId;
    setActiveOrganizationStorage(orgId);
    this.saveToStorage();
  }

  public getOrganizations(): Organization[] {
    return [...this.organizations];
  }

  public createOrganization(data: {
    name: string;
    industry: string;
    currency: string;
    currencySymbol: string;
    timezone: string;
    plan: 'Starter' | 'Professional' | 'Enterprise';
  }): Organization {
    const slug = data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20) || 'tenant';
    const created: Organization = {
      id: `org_${slug}_${Date.now().toString(36).slice(-4)}`,
      name: data.name,
      industry: data.industry,
      currency: data.currency,
      currencySymbol: data.currencySymbol,
      timezone: data.timezone,
      plan: data.plan,
      createdAt: new Date().toISOString(),
    };
    this.organizations = [...this.organizations, created];
    this.saveToStorage();
    return created;
  }

  private matchesOrganization(orgId?: string): boolean {
    if (!orgId) return true;
    return orgId === this.activeOrganizationId;
  }

  // --- LEADS ---
  public getLeads(): Lead[] {
    return this.leads.filter(l => this.matchesOrganization(l.organizationId));
  }

  public getLeadById(id: string): Lead | undefined {
    return this.leads.find(l => l.id === id);
  }

  public createLead(
    leadData: Omit<Lead, 'id' | 'createdAt' | 'updatedAt' | 'organizationId' | 'leadScore'> & {
      leadScore?: number;
    }
  ): Lead {
    const aiInsight = calculatePredictiveLeadScore({
      title: leadData.title,
      companySize: leadData.companySize,
      source: leadData.source,
      status: leadData.status,
      estimatedValue: leadData.estimatedValue,
      lastContactedAt: leadData.lastContactedAt || new Date().toISOString(),
      engagementCount: leadData.engagementCount || 0,
      email: leadData.email,
      phone: leadData.phone,
      notes: leadData.notes,
    });

    const newLead: Lead = {
      ...leadData,
      id: `lead_${Date.now()}`,
      organizationId: this.activeOrganizationId,
      leadScore: aiInsight.score,
      aiInsight,
      scoreFactors: aiInsight.factors,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.leads.unshift(newLead);
    this.saveToStorage();
    return newLead;
  }

  public updateLead(id: string, updates: Partial<Lead>): Lead {
    const idx = this.leads.findIndex(l => l.id === id);
    if (idx === -1) throw new Error(`Lead with id ${id} not found`);
    const merged = {
      ...this.leads[idx],
      ...updates,
    };

    const aiInsight = calculatePredictiveLeadScore({
      title: merged.title,
      companySize: merged.companySize,
      source: merged.source,
      status: merged.status,
      estimatedValue: merged.estimatedValue,
      lastContactedAt: merged.lastContactedAt,
      engagementCount: merged.engagementCount,
      email: merged.email,
      phone: merged.phone,
      notes: merged.notes,
    });

    this.leads[idx] = {
      ...merged,
      leadScore: updates.leadScore !== undefined ? updates.leadScore : aiInsight.score,
      aiInsight: updates.aiInsight || aiInsight,
      scoreFactors: aiInsight.factors,
      updatedAt: new Date().toISOString(),
    };
    this.saveToStorage();
    return this.leads[idx];
  }

  private recomputeLeadRecord(lead: Lead): Lead {
    const relatedActivities = this.activities.filter(
      a => a.relatedLeadId === lead.id || a.relatedLeadName === lead.name
    ).length;
    const effectiveTouches = Math.max(lead.engagementCount || 0, relatedActivities);

    const aiInsight = calculatePredictiveLeadScore({
      title: lead.title,
      companySize: lead.companySize,
      source: lead.source,
      status: lead.status,
      estimatedValue: lead.estimatedValue,
      lastContactedAt: lead.lastContactedAt,
      engagementCount: effectiveTouches,
      email: lead.email,
      phone: lead.phone,
      notes: lead.notes,
    });

    return {
      ...lead,
      leadScore: aiInsight.score,
      aiInsight,
      scoreFactors: aiInsight.factors,
      engagementCount: effectiveTouches,
      updatedAt: new Date().toISOString(),
    };
  }

  public recalculateLeadScore(id: string): Lead {
    const idx = this.leads.findIndex(l => l.id === id);
    if (idx === -1) throw new Error(`Lead with id ${id} not found`);

    const updated = this.recomputeLeadRecord(this.leads[idx]);
    this.leads[idx] = updated;
    this.saveToStorage();
    return updated;
  }

  public recalculateAllLeadScores(): Lead[] {
    const updatedOrgLeads: Lead[] = [];
    this.leads = this.leads.map(lead => {
      if (!this.matchesOrganization(lead.organizationId)) {
        return lead;
      }
      const updated = this.recomputeLeadRecord(lead);
      updatedOrgLeads.push(updated);
      return updated;
    });
    this.saveToStorage();
    return updatedOrgLeads;
  }

  public deleteLead(id: string): void {
    this.leads = this.leads.filter(l => l.id !== id);
    this.saveToStorage();
  }

  public convertLead(leadId: string, options: { createDeal?: boolean; dealValue?: number; dealName?: string }): {
    contact: Contact;
    company: Company;
    deal?: Deal;
  } {
    const lead = this.getLeadById(leadId);
    if (!lead) throw new Error('Lead not found');

    // 1. Create or find Company
    let company = this.companies.find(c => c.name.toLowerCase() === lead.companyName.toLowerCase());
    if (!company) {
      company = {
        id: `comp_${Date.now()}`,
        organizationId: this.activeOrganizationId,
        name: lead.companyName,
        industry: 'Enterprise Technology',
        website: `https://${lead.companyName.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`,
        phone: lead.phone,
        email: lead.email,
        location: lead.location || 'Bengaluru, Karnataka',
        employees: '100-500',
        ownerId: lead.ownerId,
        ownerName: lead.ownerName,
        status: 'Prospect',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.companies.unshift(company);
    }

    // 2. Create Contact
    const contact: Contact = {
      id: `cnt_${Date.now()}`,
      organizationId: this.activeOrganizationId,
      name: lead.name,
      companyId: company.id,
      companyName: company.name,
      email: lead.email,
      phone: lead.phone,
      jobTitle: lead.title || 'Executive Decision Maker',
      ownerId: lead.ownerId,
      ownerName: lead.ownerName,
      lastActivityAt: new Date().toISOString(),
      status: 'Active',
      location: lead.location,
      notes: `Converted from Lead ${lead.name}. AI Lead score was ${lead.leadScore}/100.`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.contacts.unshift(contact);

    // 3. Optional Deal
    let deal: Deal | undefined;
    if (options.createDeal) {
      deal = {
        id: `deal_${Date.now()}`,
        organizationId: this.activeOrganizationId,
        name: options.dealName || `${company.name} CRM Modernization`,
        companyId: company.id,
        companyName: company.name,
        contactId: contact.id,
        contactName: contact.name,
        value: options.dealValue || lead.estimatedValue || 800000,
        stage: 'Qualified',
        probability: 40,
        ownerId: lead.ownerId,
        ownerName: lead.ownerName,
        expectedCloseDate: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.deals.unshift(deal);
    }

    // 4. Update lead status
    this.updateLead(leadId, {
      status: 'Converted',
      convertedContactId: contact.id,
      convertedCompanyId: company.id,
      convertedDealId: deal?.id,
    });

    // 5. Add Activity
    this.createActivity({
      type: 'Note',
      title: deal ? `Lead converted to Deal by ${lead.ownerName || 'User'}` : `Lead converted to Contact by ${lead.ownerName || 'User'}`,
      description: `Prospect ${lead.name} converted into ${company.name} account record. Created contact ${contact.name}${deal ? ` and Qualified deal "${deal.name}"` : ''}.`,
      performedById: lead.ownerId,
      performedByName: lead.ownerName,
      occurredAt: new Date().toISOString(),
      relatedLeadId: lead.id,
      relatedLeadName: lead.name,
      relatedContactId: contact.id,
      relatedContactName: contact.name,
      relatedCompanyId: company.id,
      relatedCompanyName: company.name,
      relatedDealId: deal?.id,
      relatedDealName: deal?.name,
    });

    this.saveToStorage();
    return { contact, company, deal };
  }

  // --- CONTACTS ---
  public getContacts(): Contact[] {
    return this.contacts.filter(c => this.matchesOrganization(c.organizationId));
  }

  public getContactById(id: string): Contact | undefined {
    return this.contacts.find(c => c.id === id);
  }

  public createContact(data: Omit<Contact, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>): Contact {
    const newContact: Contact = {
      ...data,
      id: `cnt_${Date.now()}`,
      organizationId: this.activeOrganizationId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.contacts.unshift(newContact);
    this.saveToStorage();
    return newContact;
  }

  public updateContact(id: string, updates: Partial<Contact>): Contact {
    const idx = this.contacts.findIndex(c => c.id === id);
    if (idx === -1) throw new Error(`Contact with id ${id} not found`);
    this.contacts[idx] = {
      ...this.contacts[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.saveToStorage();
    return this.contacts[idx];
  }

  public deleteContact(id: string): void {
    this.contacts = this.contacts.filter(c => c.id !== id);
    this.saveToStorage();
  }

  // --- COMPANIES ---
  public getCompanies(): Company[] {
    return this.companies.filter(c => this.matchesOrganization(c.organizationId));
  }

  public getCompanyById(id: string): Company | undefined {
    return this.companies.find(c => c.id === id);
  }

  public createCompany(data: Omit<Company, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>): Company {
    const newCompany: Company = {
      ...data,
      id: `comp_${Date.now()}`,
      organizationId: this.activeOrganizationId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.companies.unshift(newCompany);
    this.saveToStorage();
    return newCompany;
  }

  public updateCompany(id: string, updates: Partial<Company>): Company {
    const idx = this.companies.findIndex(c => c.id === id);
    if (idx === -1) throw new Error(`Company with id ${id} not found`);
    this.companies[idx] = {
      ...this.companies[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.saveToStorage();
    return this.companies[idx];
  }

  public deleteCompany(id: string): void {
    this.companies = this.companies.filter(c => c.id !== id);
    this.saveToStorage();
  }

  // --- DEALS ---
  public getDeals(): Deal[] {
    return this.deals.filter(d => this.matchesOrganization(d.organizationId));
  }

  public getDealById(id: string): Deal | undefined {
    return this.deals.find(d => d.id === id);
  }

  public createDeal(data: Omit<Deal, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>): Deal {
    const newDeal: Deal = {
      ...data,
      id: `deal_${Date.now()}`,
      organizationId: this.activeOrganizationId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.deals.unshift(newDeal);
    this.saveToStorage();
    return newDeal;
  }

  public updateDeal(id: string, updates: Partial<Deal>): Deal {
    const idx = this.deals.findIndex(d => d.id === id);
    if (idx === -1) throw new Error(`Deal with id ${id} not found`);
    this.deals[idx] = {
      ...this.deals[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.saveToStorage();
    return this.deals[idx];
  }

  public deleteDeal(id: string): void {
    this.deals = this.deals.filter(d => d.id !== id);
    this.saveToStorage();
  }

  // --- TASKS ---
  public getTasks(): Task[] {
    return this.tasks.filter(t => this.matchesOrganization(t.organizationId));
  }

  public getTaskById(id: string): Task | undefined {
    return this.tasks.find(t => t.id === id);
  }

  public createTask(data: Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>): Task {
    const newTask: Task = {
      ...data,
      id: `tsk_${Date.now()}`,
      organizationId: this.activeOrganizationId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.tasks.unshift(newTask);
    this.saveToStorage();
    return newTask;
  }

  public updateTask(id: string, updates: Partial<Task>): Task {
    const idx = this.tasks.findIndex(t => t.id === id);
    if (idx === -1) throw new Error(`Task with id ${id} not found`);
    this.tasks[idx] = {
      ...this.tasks[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.saveToStorage();
    return this.tasks[idx];
  }

  public deleteTask(id: string): void {
    this.tasks = this.tasks.filter(t => t.id !== id);
    this.saveToStorage();
  }

  // --- ACTIVITIES ---
  public getActivities(): Activity[] {
    return this.activities.filter(a => this.matchesOrganization(a.organizationId));
  }

  public createActivity(data: Omit<Activity, 'id' | 'organizationId'>): Activity {
    const newAct: Activity = {
      ...data,
      id: `act_${Date.now()}`,
      organizationId: this.activeOrganizationId,
    };
    this.activities.unshift(newAct);
    this.saveToStorage();
    return newAct;
  }

  // --- USERS ---
  public getUsers(): User[] {
    return this.users.filter(u => this.matchesOrganization(u.organizationId));
  }

  public getUserById(id: string): User | undefined {
    return this.users.find(u => u.id === id);
  }

  // --- PIPELINE & CUSTOM FIELDS ---
  public getPipelineStages(): PipelineStageConfig[] {
    return [...this.pipelineStages];
  }

  public updatePipelineStages(stages: PipelineStageConfig[]): void {
    this.pipelineStages = [...stages];
    this.saveToStorage();
  }

  public getCustomFields(): CustomFieldConfig[] {
    return [...this.customFields];
  }

  public addCustomField(field: Omit<CustomFieldConfig, 'id'>): CustomFieldConfig {
    const newF: CustomFieldConfig = {
      ...field,
      id: `cf_${Date.now()}`,
    };
    this.customFields.push(newF);
    this.saveToStorage();
    return newF;
  }

  // --- KPI CALCULATION ---
  public getDashboardKpis(dateRange: string = '30 Days'): DashboardKpiSummary {
    const activeOrg = this.organizations.find((o) => o.id === this.activeOrganizationId);
    const symbol = activeOrg?.currencySymbol || '₹';
    const formatAmount = (amount: number) => {
      if (symbol === '₹') {
        return `₹${(amount / 100000).toFixed(1)}L`;
      }
      return `${symbol}${(amount / 1000).toFixed(0)}K`;
    };

    const orgLeads = this.getLeads();
    const orgDeals = this.getDeals();
    const totalLeads = orgLeads.length;
    const newLeads = orgLeads.filter((l) => l.status === 'New' || l.status === 'Qualified').length;
    const openDealsList = orgDeals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
    const wonDealsList = orgDeals.filter((d) => d.stage === 'Won');
    const closedCount = wonDealsList.length + orgDeals.filter((d) => d.stage === 'Lost').length;

    const pipelineValue = openDealsList.reduce((acc, d) => acc + (Number(d.value) || 0), 0);
    const wonRevenue = wonDealsList.reduce((acc, d) => acc + (Number(d.value) || 0), 0);
    const conversionRate = closedCount > 0 ? Number(((wonDealsList.length / closedCount) * 100).toFixed(1)) : 0;

    return {
      totalLeads,
      newLeads,
      openDeals: openDealsList.length,
      pipelineValue,
      wonRevenue,
      conversionRate,
      leadGrowthPercent: dateRange === 'Today' ? 6.4 : 14.8,
      revenueGrowthPercent: dateRange === 'Today' ? 11.2 : 22.4,
      pipelineValueFormatted: formatAmount(pipelineValue),
      wonRevenueFormatted: formatAmount(wonRevenue),
    };
  }

  exportFullDatabase() {
    return {
      activeOrganizationId: this.activeOrganizationId,
      leads: this.leads,
      deals: this.deals,
      contacts: this.contacts,
      companies: this.companies,
      tasks: this.tasks,
      activities: this.activities,
      users: this.users,
      customFields: this.customFields,
      pipelineStages: this.pipelineStages,
    };
  }
}

export const mockDb = new MockDatabase();
(globalThis as Record<string, unknown>).__INBOX_MOCK_DB__ = mockDb;
