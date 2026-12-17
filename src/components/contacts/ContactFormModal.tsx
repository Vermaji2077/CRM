import React, { useState, useEffect } from 'react';
import { Company, Contact } from '../../types';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import { collapseMultipleSpaces, stripWhitespace } from '../../utils/inputSanitizers';
import { useRegisterOpenForm } from '../../hooks/useChatbotFormListener';

export interface ContactFormValues {
  name: string;
  companyId: string;
  companyName: string;
  jobTitle: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  twitter: string;
  status: Contact['status'];
  notes: string;
}

interface ContactFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  contact?: Contact | null;
  companies: Company[];
  chatbotPrefill?: Record<string, string | number | null> | null;
  onSubmit: (values: ContactFormValues) => Promise<void>;
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white';

export const ContactFormModal: React.FC<ContactFormModalProps> = ({
  isOpen,
  onClose,
  contact,
  companies,
  chatbotPrefill,
  onSubmit,
}) => {
  const isEdit = Boolean(contact);
  useRegisterOpenForm('contact', isOpen && !isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [values, setValues] = useState<ContactFormValues>({
    name: '',
    companyId: companies[0]?.id || '',
    companyName: companies[0]?.name || '',
    jobTitle: '',
    email: '',
    phone: '',
    location: 'Bengaluru, Karnataka',
    linkedin: '',
    twitter: '',
    status: 'Active',
    notes: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    setSubmitting(false);
    if (contact) {
      setValues({
        name: contact.name || '',
        companyId: contact.companyId || companies[0]?.id || '',
        companyName: contact.companyName || companies[0]?.name || '',
        jobTitle: contact.jobTitle || '',
        email: contact.email || '',
        phone: contact.phone || '',
        location: contact.location || '',
        linkedin: contact.linkedin || '',
        twitter: contact.twitter || '',
        status: contact.status || 'Active',
        notes: contact.notes || '',
      });
    } else if (chatbotPrefill) {
      const str = (k: string) =>
        chatbotPrefill[k] !== null && chatbotPrefill[k] !== undefined ? String(chatbotPrefill[k]) : '';
      const requestedCo = str('companyName');
      const matchedCo = requestedCo
        ? companies.find((c) => c.name.trim().toLowerCase() === requestedCo.trim().toLowerCase())
        : undefined;
      setValues({
        name: str('name'),
        companyId: matchedCo?.id || companies[0]?.id || '',
        companyName: matchedCo?.name || requestedCo || companies[0]?.name || '',
        jobTitle: str('jobTitle'),
        email: str('email'),
        phone: str('phone'),
        location: str('location'),
        linkedin: str('linkedin'),
        twitter: str('twitter'),
        status: (str('status') as Contact['status']) || 'Active',
        notes: str('notes'),
      });
    } else {
      setValues({
        name: '',
        companyId: companies[0]?.id || '',
        companyName: companies[0]?.name || '',
        jobTitle: '',
        email: '',
        phone: '',
        location: 'Bengaluru, Karnataka',
        linkedin: '',
        twitter: '',
        status: 'Active',
        notes: '',
      });
    }
  }, [isOpen, contact, companies, chatbotPrefill]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!values.name.trim() || !values.email.trim()) return;
    const selectedComp = companies.find((c) => c.id === values.companyId);
    setSubmitting(true);
    try {
      await onSubmit({
        ...values,
        name: values.name.trim(),
        companyId: values.companyId || companies[0]?.id || 'comp_1',
        companyName: selectedComp ? selectedComp.name : values.companyName || 'General Enterprise',
        email: values.email.trim().toLowerCase(),
        phone: values.phone.trim(),
        jobTitle: values.jobTitle.trim(),
        location: values.location.trim(),
        linkedin: values.linkedin.trim(),
        twitter: values.twitter.trim(),
        notes: values.notes.trim(),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Edit Stakeholder Contact' : 'Add Customer Contact'}
      subtitle={
        isEdit
          ? `Update contact details for ${contact?.name || 'Contact'}`
          : 'Register key stakeholder in customer accounts directory.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="contact-form-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Full Name *
          </label>
          <input
            id="contact-form-name"
            type="text"
            required
            placeholder="e.g. Shalini Nair"
            value={values.name}
            onChange={(e) => setValues({ ...values, name: collapseMultipleSpaces(e.target.value) })}
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="contact-form-company" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Linked Company Account *
            </label>
            <select
              id="contact-form-company"
              required={!isEdit}
              value={values.companyId}
              onChange={(e) => {
                const comp = companies.find((c) => c.id === e.target.value);
                setValues({
                  ...values,
                  companyId: e.target.value,
                  companyName: comp ? comp.name : values.companyName,
                });
              }}
              className={INPUT_CLASS}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="contact-form-title" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Job Title
            </label>
            <input
              id="contact-form-title"
              type="text"
              placeholder="e.g. VP of Enterprise Sales"
              value={values.jobTitle}
              onChange={(e) =>
                setValues({ ...values, jobTitle: collapseMultipleSpaces(e.target.value) })
              }
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="contact-form-email" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Work Email *
            </label>
            <input
              id="contact-form-email"
              type="email"
              required
              placeholder="shalini@company.com"
              value={values.email}
              onKeyDown={(e) => {
                if (e.key === ' ') e.preventDefault();
              }}
              onChange={(e) => setValues({ ...values, email: stripWhitespace(e.target.value) })}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="contact-form-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Direct Phone
            </label>
            <input
              id="contact-form-phone"
              type="text"
              placeholder="+91 98201 44521"
              value={values.phone}
              onChange={(e) => setValues({ ...values, phone: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="contact-form-linkedin" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              LinkedIn Profile (URL)
            </label>
            <input
              id="contact-form-linkedin"
              type="text"
              placeholder="linkedin.com/in/username"
              value={values.linkedin}
              onChange={(e) => setValues({ ...values, linkedin: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="contact-form-twitter" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Twitter / X Handle
            </label>
            <input
              id="contact-form-twitter"
              type="text"
              placeholder="@username"
              value={values.twitter}
              onChange={(e) => setValues({ ...values, twitter: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="contact-form-location" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Location
            </label>
            <input
              id="contact-form-location"
              type="text"
              placeholder="e.g. Bengaluru, Karnataka"
              value={values.location}
              onChange={(e) => setValues({ ...values, location: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="contact-form-status" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Status
            </label>
            <select
              id="contact-form-status"
              value={values.status}
              onChange={(e) => setValues({ ...values, status: e.target.value as Contact['status'] })}
              className={INPUT_CLASS}
            >
              <option value="Active">Active</option>
              <option value="Prospect">Prospect</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="contact-form-notes" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Internal Notes
          </label>
          <textarea
            id="contact-form-notes"
            rows={2}
            placeholder="Key technical stakeholder, preferences, decision making influence..."
            value={values.notes}
            onChange={(e) => setValues({ ...values, notes: e.target.value })}
            className={INPUT_CLASS}
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel={isEdit ? 'Save Changes' : 'Save Contact'}
          submittingLabel={isEdit ? 'Saving...' : 'Saving...'}
          submitting={submitting}
        />
      </form>
    </Modal>
  );
};
