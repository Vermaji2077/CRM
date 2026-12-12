import { z } from 'zod';

const optionalTrimmed = (max?: number) => {
  const base = max ? z.string().trim().max(max) : z.string().trim();
  return base.nullish().transform((v) => (v === null ? undefined : v));
};

const noMultipleSpacesString = (label: string, min: number, max: number) =>
  z
    .string()
    .refine((v) => !/\s{2,}/.test(v), `${label} cannot contain multiple consecutive spaces`)
    .transform((v) => v.trim())
    .pipe(z.string().min(min, `${label} must be at least ${min} characters long`).max(max));

const noSpacesEmail = z
  .string()
  .refine((v) => !/\s/.test(v), 'Email address cannot contain spaces')
  .transform((v) => v.toLowerCase())
  .pipe(z.string().min(1, 'Work email is required').email('Please provide a valid email address'));

export const createLeadSchema = z.object({
  name: noMultipleSpacesString('Name', 2, 100),
  companyName: noMultipleSpacesString('Company name', 2, 120),
  email: noSpacesEmail,
  phone: z
    .string()
    .trim()
    .min(7, 'Phone number must be at least 7 digits'),
  source: z
    .enum(['Website', 'Referral', 'LinkedIn', 'Advertisement', 'Cold Call', 'Email', 'Event', 'Other'])
    .default('Website'),
  status: z
    .enum(['New', 'Contacted', 'Qualified', 'Unqualified', 'Converted'])
    .default('New'),
  leadScore: z.number().min(0).max(100).optional(),
  estimatedValue: z.number().min(0, 'Estimated value cannot be negative').default(0),
  title: optionalTrimmed(),
  location: optionalTrimmed(),
  companySize: optionalTrimmed(),
  engagementCount: z.number().min(0).nullish().transform((v) => (v === null ? undefined : v)),
  lastContactedAt: optionalTrimmed(),
  notes: optionalTrimmed(2000),
  ownerId: optionalTrimmed(),
  ownerName: optionalTrimmed(),
});

export const updateLeadSchema = createLeadSchema.partial();

export const createDealSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Deal title must be at least 2 characters long')
    .max(150),
  companyId: z.string().trim().min(1, 'Parent Company ID is required'),
  companyName: z.string().trim().min(1, 'Company name is required'),
  contactId: optionalTrimmed(),
  contactName: optionalTrimmed(),
  value: z
    .number()
    .min(0, 'Deal value cannot be negative'),
  stage: z
    .enum(['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'])
    .default('New'),
  probability: z.number().min(0).max(100).default(10),
  expectedCloseDate: z
    .string()
    .trim()
    .min(1, 'Expected close date is required'),
  ownerId: optionalTrimmed(),
  ownerName: optionalTrimmed(),
  lostReason: optionalTrimmed(200),
  actualCloseDate: optionalTrimmed(),
  stageUpdatedAt: optionalTrimmed(),
  notes: optionalTrimmed(2000),
});

export const updateDealSchema = createDealSchema.partial();

export const updateDealStageSchema = z.object({
  stage: z.enum(['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']),
  probability: z.number().min(0).max(100).optional(),
  lostReason: optionalTrimmed(200),
  notes: optionalTrimmed(2000),
});

export const markDealLostSchema = z.object({
  lostReason: z.enum([
    'Price Too High',
    'Competitor Won',
    'Budget Frozen',
    'Features Missing',
    'No Decision',
  ]),
  notes: optionalTrimmed(2000),
});

export const createContactSchema = z.object({
  name: noMultipleSpacesString('Name', 2, 100),
  email: noSpacesEmail,
  phone: optionalTrimmed(),
  companyId: z.string().trim().min(1, 'Company ID is required'),
  companyName: noMultipleSpacesString('Company name', 1, 120),
  jobTitle: optionalTrimmed(),
  location: optionalTrimmed(),
  linkedin: optionalTrimmed(),
  twitter: optionalTrimmed(),
  status: z.enum(['Active', 'Prospect', 'Inactive']).default('Active'),
  notes: optionalTrimmed(2000),
  ownerId: optionalTrimmed(),
  ownerName: optionalTrimmed(),
});

export const updateContactSchema = createContactSchema.partial();

export const createCompanySchema = z.object({
  name: noMultipleSpacesString('Company name', 2, 120),
  industry: z.string().trim().min(2, 'Industry is required'),
  website: optionalTrimmed(),
  phone: optionalTrimmed(),
  email: z
    .string()
    .refine((v) => !/\s/.test(v), 'Email address cannot contain spaces')
    .nullish()
    .transform((v) => (v === null ? undefined : v)),
  location: optionalTrimmed(),
  employees: optionalTrimmed(),
  annualRevenue: optionalTrimmed(),
  status: z.enum(['Customer', 'Prospect', 'Partner', 'Churned']).default('Prospect'),
  notes: optionalTrimmed(2000),
  ownerId: optionalTrimmed(),
  ownerName: optionalTrimmed(),
});

export const updateCompanySchema = createCompanySchema.partial();

export const createTaskSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  description: optionalTrimmed(2000),
  dueDate: z.string().trim().min(1, 'Due date is required'),
  dueTime: optionalTrimmed(),
  priority: z.enum(['Urgent', 'High', 'Medium', 'Low']).default('Medium'),
  status: z.enum(['Pending', 'In Progress', 'Completed', 'Overdue']).default('Pending'),
  completedAt: optionalTrimmed(),
  assignedToName: optionalTrimmed(),
  assignedToId: optionalTrimmed(),
  relatedEntityId: optionalTrimmed(),
  relatedEntityType: z.enum(['Lead', 'Deal', 'Contact', 'Company']).nullish().transform((v) => (v === null ? undefined : v)),
  relatedEntityName: optionalTrimmed(),
  relatedLeadId: optionalTrimmed(),
  relatedLeadName: optionalTrimmed(),
  relatedContactId: optionalTrimmed(),
  relatedContactName: optionalTrimmed(),
  relatedDealId: optionalTrimmed(),
  relatedDealName: optionalTrimmed(),
  relatedCompanyId: optionalTrimmed(),
  relatedCompanyName: optionalTrimmed(),
});

export const updateTaskSchema = createTaskSchema.partial();

export const createActivitySchema = z.object({
  type: z.enum(['Meeting', 'Call', 'Email', 'Demo', 'Note', 'Follow-up']),
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(200),
  description: z.string().trim().min(1, 'Description is required').max(2000),
  performedById: optionalTrimmed(),
  performedByName: optionalTrimmed(),
  occurredAt: optionalTrimmed(),
  relatedEntityId: optionalTrimmed(),
  relatedEntityType: z.enum(['Lead', 'Deal', 'Contact', 'Company']).nullish().transform((v) => (v === null ? undefined : v)),
  relatedEntityName: optionalTrimmed(),
  relatedLeadId: optionalTrimmed(),
  relatedLeadName: optionalTrimmed(),
  relatedContactId: optionalTrimmed(),
  relatedContactName: optionalTrimmed(),
  relatedCompanyId: optionalTrimmed(),
  relatedCompanyName: optionalTrimmed(),
  relatedDealId: optionalTrimmed(),
  relatedDealName: optionalTrimmed(),
  durationMinutes: z.number().min(0).max(1440).nullish().transform((v) => (v === null ? undefined : v)),
  outcome: optionalTrimmed(300),
  attendees: optionalTrimmed(500),
  followUpDate: optionalTrimmed(),
});

export const convertLeadSchema = z
  .object({
    createDeal: z.boolean().optional().default(true),
    dealName: optionalTrimmed(150),
    dealValue: z.number().min(0).optional(),
    dealStage: z
      .enum(['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'])
      .optional()
      .default('Qualified'),
    closeDate: optionalTrimmed(),
  })
  .optional()
  .default({ createDeal: true, dealStage: 'Qualified' });

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, 'Organization name must be between 2 and 120 characters.')
        .max(120, 'Organization name must be between 2 and 120 characters.')
    ),
  currency: z.string().optional(),
  industry: z.string().optional(),
  timezone: z.string().optional(),
  fiscalYearStart: z.string().optional(),
  plan: z.string().optional(),
});

export const updateOrganizationSettingsSchema = z.object({
  orgName: z.string().optional(),
  name: z.string().optional(),
  currency: z.string().optional(),
  timezone: z.string().optional(),
  fiscalYearStart: z.string().optional(),
  industry: z.string().optional(),
  customFields: z.array(z.any()).optional(),
});

export const updateScoringRulesSchema = z.object({
  scoringWeights: z
    .object({
      seniority: z.coerce.number().optional(),
      companySize: z.coerce.number().optional(),
      inboundChannel: z.coerce.number().optional(),
      engagement: z.coerce.number().optional(),
    })
    .optional(),
  scoringRules: z.array(z.any()).optional(),
});
