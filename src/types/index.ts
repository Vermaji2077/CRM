export type Role =
  | 'Super Admin'
  | 'Admin'
  | 'Manager'
  | 'Sales'
  | 'Support Executive'
  | 'Marketing Executive'
  | 'Viewer';

export type Permission =
  | 'leads.read'
  | 'leads.create'
  | 'leads.update'
  | 'leads.delete'
  | 'deals.read'
  | 'deals.create'
  | 'deals.update'
  | 'deals.delete'
  | 'contacts.read'
  | 'contacts.create'
  | 'contacts.update'
  | 'contacts.delete'
  | 'companies.read'
  | 'companies.create'
  | 'companies.update'
  | 'companies.delete'
  | 'tasks.read'
  | 'tasks.create'
  | 'tasks.update'
  | 'tasks.delete'
  | 'tickets.read'
  | 'tickets.create'
  | 'tickets.update'
  | 'tickets.delete'
  | 'tickets.escalate'
  | 'campaigns.read'
  | 'campaigns.create'
  | 'campaigns.update'
  | 'campaigns.delete'
  | 'segments.manage'
  | 'workflows.manage'
  | 'kb.read'
  | 'kb.manage'
  | 'integrations.manage'
  | 'import.execute'
  | 'reports.read'
  | 'reports.export'
  | 'users.manage'
  | 'settings.manage';

export interface User {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl?: string;
  phone?: string;
  department?: string;
  status: 'Active' | 'Inactive';
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  logo?: string;
  industry: string;
  currency: string;
  currencySymbol: string;
  timezone: string;
  plan: 'Starter' | 'Professional' | 'Enterprise';
  createdAt: string;
}

export type LeadStatus = 'New' | 'Contacted' | 'Qualified' | 'Unqualified' | 'Converted';

export type LeadSource =
  | 'Website'
  | 'Referral'
  | 'LinkedIn'
  | 'Advertisement'
  | 'Cold Call'
  | 'Email'
  | 'Event'
  | 'Other';

export interface LeadScoreBreakdownItem {
  category: string;
  label: string;
  points: number;
  maxPoints: number;
  isPositive: boolean;
}

export interface AiLeadScoreInsight {
  score: number;
  factors: string[];
  riskFactors?: string[];
  breakdown?: LeadScoreBreakdownItem[];
  recommendedAction: string;
  lastEvaluatedAt: string;
  intentLevel: 'High' | 'Medium' | 'Low';
}

export interface Lead {
  id: string;
  organizationId: string;
  name: string;
  companyName: string;
  email: string;
  phone: string;
  source: LeadSource;
  status: LeadStatus;
  leadScore: number;
  aiInsight?: AiLeadScoreInsight;
  scoreFactors?: string[];
  lastContactedAt?: string;
  companySize?: string;
  engagementCount?: number;
  ownerId: string;
  ownerName: string;
  estimatedValue: number;
  title?: string;
  location?: string;
  notes?: string;
  convertedContactId?: string;
  convertedCompanyId?: string;
  convertedDealId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Contact {
  id: string;
  organizationId: string;
  name: string;
  companyId: string;
  companyName: string;
  email: string;
  phone: string;
  jobTitle: string;
  ownerId: string;
  ownerName: string;
  lastActivityAt: string;
  status: 'Active' | 'Inactive' | 'Prospect';
  location?: string;
  linkedin?: string;
  twitter?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Company {
  id: string;
  organizationId: string;
  name: string;
  industry: string;
  website: string;
  phone: string;
  email: string;
  location: string;
  employees: string;
  annualRevenue?: string;
  ownerId: string;
  ownerName: string;
  status: 'Customer' | 'Prospect' | 'Partner' | 'Churned';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type DealStage = 'New' | 'Qualified' | 'Proposal' | 'Negotiation' | 'Won' | 'Lost';

export interface Deal {
  id: string;
  organizationId: string;
  name: string;
  companyId: string;
  companyName: string;
  contactId?: string;
  contactName: string;
  value: number;
  stage: DealStage;
  probability: number;
  ownerId: string;
  ownerName: string;
  expectedCloseDate: string;
  pipelineId?: string;
  lostReason?: string;
  actualCloseDate?: string;
  stageUpdatedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'Overdue';

export interface Task {
  id: string;
  organizationId: string;
  title: string;
  description: string;
  dueDate: string;
  dueTime?: string;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt?: string;
  assignedToId: string;
  assignedToName: string;
  relatedEntityId?: string;
  relatedEntityType?: 'Lead' | 'Deal' | 'Contact' | 'Company';
  relatedEntityName?: string;
  relatedLeadId?: string;
  relatedLeadName?: string;
  relatedContactId?: string;
  relatedContactName?: string;
  relatedDealId?: string;
  relatedDealName?: string;
  relatedCompanyId?: string;
  relatedCompanyName?: string;
  createdAt: string;
  updatedAt: string;
}

export type ActivityType = 'Call' | 'Email' | 'Meeting' | 'Note' | 'Demo' | 'Follow-up';

export interface Activity {
  id: string;
  organizationId: string;
  type: ActivityType;
  title: string;
  description: string;
  performedById: string;
  performedByName: string;
  occurredAt: string;
  relatedEntityId?: string;
  relatedEntityType?: 'Lead' | 'Deal' | 'Contact' | 'Company';
  relatedEntityName?: string;
  relatedLeadId?: string;
  relatedLeadName?: string;
  relatedContactId?: string;
  relatedContactName?: string;
  relatedCompanyId?: string;
  relatedCompanyName?: string;
  relatedDealId?: string;
  relatedDealName?: string;
  durationMinutes?: number;
  outcome?: string;
  attendees?: string;
  followUpDate?: string;
}

export interface PipelineStageConfig {
  id: DealStage;
  name: string;
  color: string;
  probability: number;
  order: number;
}

export interface CustomFieldConfig {
  id: string;
  entity: 'Lead' | 'Contact' | 'Company' | 'Deal';
  name: string;
  key: string;
  type: 'text' | 'number' | 'select' | 'date' | 'boolean';
  options?: string[];
  required: boolean;
}

export interface DashboardKpiSummary {
  totalLeads: number;
  newLeads: number;
  openDeals: number;
  pipelineValue: number;
  wonRevenue: number;
  conversionRate: number;
  leadGrowthPercent: number;
  revenueGrowthPercent: number;
  pipelineValueFormatted: string;
  wonRevenueFormatted: string;
}

export interface AiAttachmentMeta {
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'document';
  previewUrl?: string;
}

export interface AiExtractedLeadRecord {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  companyName?: string | null;
  title?: string | null;
  source?: string | null;
  estimatedValue?: number | null;
  notes?: string | null;
}

export interface AiExtractedCrmData {
  noCrmData?: boolean;
  documentType?: string | null;
  summary?: string | null;
  confidence?: 'High' | 'Medium' | 'Low';
  lead?: AiExtractedLeadRecord | null;
  contact?: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    companyName?: string | null;
    title?: string | null;
  } | null;
  deal?: {
    name?: string | null;
    companyName?: string | null;
    value?: number | null;
    stage?: 'New' | 'Qualified' | 'Proposal' | 'Negotiation' | 'Won' | 'Lost' | null;
    expectedCloseDate?: string | null;
    contactName?: string | null;
    notes?: string | null;
  } | null;
  task?: {
    title?: string | null;
    priority?: 'Low' | 'Medium' | 'High' | 'Urgent' | null;
    dueDate?: string | null;
    description?: string | null;
  } | null;
  leadsBatch?: AiExtractedLeadRecord[];
}

export interface AiExtractedExecutedState {
  lead?: { id: string; label: string };
  batch?: { count: number };
  contact?: { id: string; label: string };
  deal?: { id: string; label: string };
  task?: { id: string; label: string };
}

export type CrmFormType =
  | 'lead'
  | 'contact'
  | 'company'
  | 'deal'
  | 'task'
  | 'ticket'
  | 'knowledge';

export interface AiFormFillPayload {
  formType: CrmFormType;
  route: string;
  formLabel: string;
  autoApply?: boolean;
  missingRequiredFields: string[];
  /** Explicit map where provided values are populated and omitted non-required fields are `null`. */
  fields: Record<string, string | number | null>;
}

export interface AiChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  provider?: string;
  isError?: boolean;
  retryPrompt?: string;
  suggestedActions?: string[];
  attachments?: AiAttachmentMeta[];
  extractedData?: AiExtractedCrmData;
  executedRecords?: AiExtractedExecutedState;
  autoActions?: Array<'lead' | 'contact' | 'deal' | 'task' | 'all'>;
  formFill?: AiFormFillPayload;
  cards?: {
    type: 'deal' | 'lead' | 'company' | 'contact' | 'task' | 'ticket' | 'campaign' | 'kb' | 'stats';
    title: string;
    subtitle?: string;
    value?: string;
    link?: string;
    meta?: Record<string, string>;
  }[];
}

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type TicketStatus = 'Open' | 'In Progress' | 'Escalated' | 'Resolved' | 'Closed';
export type TicketSlaStatus = 'On Track' | 'At Risk' | 'Breached' | 'Met';

export interface TicketResolutionEntry {
  id: string;
  action: string;
  actorName: string;
  notes?: string;
  timestamp: string;
}

export interface SupportTicket {
  id: string;
  organizationId: string;
  ticketNumber: string;
  subject: string;
  description: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  slaHours: number;
  slaDueAt: string;
  slaStatus: TicketSlaStatus;
  escalationLevel: number;
  escalatedAt?: string;
  escalationReason?: string;
  assignedToId: string;
  assignedToName: string;
  relatedContactId?: string;
  relatedContactName?: string;
  relatedCompanyId?: string;
  relatedCompanyName?: string;
  relatedDealId?: string;
  relatedDealName?: string;
  sentiment?: 'Positive' | 'Neutral' | 'Negative';
  sentimentScore?: number;
  aiCategory?: string;
  resolutionNotes?: string;
  resolvedAt?: string;
  resolutionHistory: TicketResolutionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface SegmentCriteria {
  entity: 'Contact' | 'Lead' | 'Company';
  status?: string;
  industry?: string;
  source?: string;
  minLeadScore?: number;
  searchTerm?: string;
}

export interface CustomerSegment {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  criteria: SegmentCriteria;
  matchedCount: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type CampaignChannel = 'Email' | 'Webinar' | 'Event' | 'Social' | 'Referral' | 'Multi-Channel';
export type CampaignStatus = 'Draft' | 'Active' | 'Paused' | 'Completed';

export interface MarketingCampaign {
  id: string;
  organizationId: string;
  name: string;
  channel: CampaignChannel;
  status: CampaignStatus;
  segmentId?: string;
  segmentName?: string;
  budget: number;
  audienceCount: number;
  sentCount: number;
  responseCount: number;
  conversionCount: number;
  startDate: string;
  endDate?: string;
  ownerName: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkflowTrigger =
  | 'lead.created'
  | 'lead.high_score'
  | 'deal.stage_changed'
  | 'ticket.created'
  | 'ticket.sla_breached'
  | 'campaign.launched';

export type WorkflowActionType =
  | 'create_task'
  | 'send_notification'
  | 'escalate_ticket'
  | 'assign_owner'
  | 'fire_webhook';

export interface WorkflowRule {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  trigger: WorkflowTrigger;
  conditionField?: string;
  conditionOperator?: 'equals' | 'gte' | 'contains';
  conditionValue?: string;
  actionType: WorkflowActionType;
  actionConfig: Record<string, string>;
  enabled: boolean;
  runCount: number;
  lastRunAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiKeyRecord {
  id: string;
  organizationId: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdByName: string;
  lastUsedAt?: string;
  createdAt: string;
  rawKey?: string;
}

export interface WebhookEndpoint {
  id: string;
  organizationId: string;
  name: string;
  url: string;
  events: string[];
  secretPreview: string;
  enabled: boolean;
  lastDeliveryStatus?: string;
  lastDeliveryAt?: string;
  createdAt: string;
}

export interface KnowledgeArticle {
  id: string;
  organizationId: string;
  title: string;
  category: string;
  content: string;
  tags: string[];
  status: 'Published' | 'Draft';
  authorName: string;
  views: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardWidgetConfig {
  id: 'kpis' | 'charts' | 'support_marketing' | 'top_leads' | 'action_feeds';
  label: string;
  visible: boolean;
}
