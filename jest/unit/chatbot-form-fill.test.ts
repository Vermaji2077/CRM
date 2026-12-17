import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  detectFormFillIntent,
  extractFormFillFromPrompt,
  buildFormFillMarkdown,
} from '../../src/utils/crmFormFillExtractor';
import {
  canRoleFillForm,
  clearPendingChatbotFormFill,
  consumePendingChatbotFormFill,
  dispatchChatbotFormFill,
} from '../../src/utils/aiFormFillBridge';
import { evaluateRoleMutationIntent } from '../../src/utils/crmAiGuardrails';

describe('Chatbot Form Filling & RBAC / Nullable Field Handling', () => {
  beforeEach(() => {
    clearPendingChatbotFormFill();
  });

  it('extracts provided lead data and sets omitted non-required fields strictly to null', () => {
    const prompt =
      'Fill lead form: name: Riya Sharma, company: Solaris Cloud, email: riya@solaris.io, phone: +91 98200 11223';
    const intent = detectFormFillIntent(prompt, null, '/dashboard');
    expect(intent.isFormFill).toBe(true);
    expect(intent.formType).toBe('lead');
    expect(intent.autoApply).toBe(true);

    const payload = extractFormFillFromPrompt(prompt, 'lead', null, intent.autoApply);
    expect(payload.fields.name).toBe('Riya Sharma');
    expect(payload.fields.companyName).toBe('Solaris Cloud');
    expect(payload.fields.email).toBe('riya@solaris.io');
    expect(payload.fields.phone).toBe('+91 98200 11223');
    expect(payload.missingRequiredFields).toEqual([]);

    // Non-required unprovided fields MUST be explicitly null
    expect(payload.fields.title).toBeNull();
    expect(payload.fields.companySize).toBeNull();
    expect(payload.fields.location).toBeNull();
    expect(payload.fields.source).toBeNull();
    expect(payload.fields.status).toBeNull();
    expect(payload.fields.estimatedValue).toBeNull();
    expect(payload.fields.notes).toBeNull();

    const md = buildFormFillMarkdown(payload);
    expect(md).toContain('`null`');
    expect(md).toContain('Riya Sharma');
  });

  it('infers form type from active open modal or current route and fills omitted non-required company fields as null', () => {
    const intent = detectFormFillIntent(
      'Fill this form with company name: Nova Robotics',
      'company',
      '/companies'
    );
    expect(intent.isFormFill).toBe(true);
    expect(intent.formType).toBe('company');

    const payload = extractFormFillFromPrompt(
      'Fill this form with company name: Nova Robotics',
      'company'
    );
    expect(payload.fields.name).toBe('Nova Robotics');
    expect(payload.fields.website).toBeNull();
    expect(payload.fields.location).toBeNull();
    expect(payload.fields.employees).toBeNull();
    expect(payload.fields.annualRevenue).toBeNull();
    expect(payload.fields.phone).toBeNull();
    expect(payload.fields.email).toBeNull();
    expect(payload.fields.notes).toBeNull();
    expect(payload.missingRequiredFields).toContain('Industry');
  });

  it('blocks Viewer completely from chatbot form filling across guardrails and dispatch bridge', () => {
    const guard = evaluateRoleMutationIntent(
      'Fill lead form with name: Amit Patel, company: Acme, email: amit@acme.io, phone: 9876543210',
      'Viewer'
    );
    expect(guard.blocked).toBe(true);
    expect(guard.message).toContain('Read-Only Role (Viewer)');

    expect(canRoleFillForm('Viewer', 'lead')).toBe(false);
    expect(canRoleFillForm('Viewer', 'company')).toBe(false);
    expect(canRoleFillForm('Viewer', 'ticket')).toBe(false);

    const payload = extractFormFillFromPrompt(
      'Fill ticket form: subject: SSO login issue',
      'ticket'
    );
    const blocked = dispatchChatbotFormFill(payload, 'Viewer');
    expect(blocked.applied).toBe(false);
    expect(blocked.blockedReason).toContain('Viewer');
    expect(consumePendingChatbotFormFill('ticket', 'Viewer')).toBeNull();

    // Authorized Support Executive CAN fill ticket form, but NOT lead form
    expect(canRoleFillForm('Support Executive', 'ticket')).toBe(true);
    expect(canRoleFillForm('Support Executive', 'lead')).toBe(false);
    const allowed = dispatchChatbotFormFill(payload, 'Support Executive');
    expect(allowed.applied).toBe(true);
    expect(consumePendingChatbotFormFill('ticket', 'Support Executive')?.fields.subject).toBe(
      'SSO login issue'
    );
  });
});
