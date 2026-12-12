import React from 'react';
import { Building2, Mail, MapPin, Phone } from 'lucide-react';
import { Contact } from '../../types';
import { Avatar } from '../common/Avatar';
import { StatusBadge } from '../common/StatusBadge';
import { RowActionButtons } from '../common/RowActionButtons';
import { logActivity } from '../../utils/activityLogger';
import { useLanguage } from '../../context/LanguageContext';

interface ContactsTableProps {
  contacts: Contact[];
  canLogCall: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onViewDetail: (contact: Contact) => void;
  onEdit: (contact: Contact) => void;
  onLogCall: (contact: Contact) => void;
  onRequestDelete: (contactId: string) => void;
}

export const ContactsTable: React.FC<ContactsTableProps> = ({
  contacts,
  canLogCall,
  canUpdate,
  canDelete,
  onViewDetail,
  onEdit,
  onLogCall,
  onRequestDelete,
}) => {
  const { t } = useLanguage();

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider font-semibold">
            <th className="py-3.5 px-4 min-w-[220px]">{t('contacts.name_col', 'Contact')}</th>
            <th className="py-3.5 px-4 min-w-[190px]">{t('contacts.company_col', 'Company & Location')}</th>
            <th className="py-3.5 px-4 min-w-[230px]">{t('contacts.email_col', 'Email & Phone')}</th>
            <th className="py-3.5 px-4 whitespace-nowrap">{t('common.status', 'Status')}</th>
            <th className="py-3.5 px-4 text-right whitespace-nowrap">{t('common.actions', 'Actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {contacts.map((contact) => (
            <tr
              key={contact.id}
              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer group"
              onClick={() => onViewDetail(contact)}
            >
              <td className="py-3.5 px-4">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={contact.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[13px] text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors truncate">
                      {contact.name}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 text-xs truncate mt-0.5">
                      {contact.jobTitle || 'Stakeholder'}
                    </p>
                  </div>
                </div>
              </td>

              <td className="py-3.5 px-4">
                <div className="min-w-0 max-w-[230px]">
                  <div className="flex items-center gap-1.5 font-medium text-[13px] text-slate-800 dark:text-slate-200">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{contact.companyName || 'Independent'}</span>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{contact.location || 'India'}</span>
                  </div>
                </div>
              </td>

              <td className="py-3.5 px-4">
                <div className="space-y-0.5 max-w-[260px]">
                  <a
                    href={`mailto:${contact.email}`}
                    onClick={(e) => e.stopPropagation()}
                    className="text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 hover:underline flex items-center gap-1.5 min-w-0"
                  >
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{contact.email}</span>
                  </a>
                  {contact.phone ? (
                    <a
                      href={`tel:${contact.phone}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void logActivity({
                          type: 'Call',
                          title: `Outbound Call: ${contact.name}`,
                          description: `Initiated phone call to ${contact.phone} (${contact.companyName}).`,
                          entityType: 'Contact',
                          entityId: contact.id,
                          entityName: contact.name,
                          relatedCompanyId: contact.companyId,
                          relatedCompanyName: contact.companyName,
                        });
                      }}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:underline flex items-center gap-1.5 whitespace-nowrap tabular-nums"
                    >
                      <Phone className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span>{contact.phone}</span>
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400 block pl-5">—</span>
                  )}
                </div>
              </td>

              <td className="py-3.5 px-4 whitespace-nowrap">
                <StatusBadge status={contact.status} size="sm" />
              </td>

              <td className="py-3.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                <RowActionButtons
                  onLogCall={canLogCall ? () => onLogCall(contact) : undefined}
                  emailHref={`mailto:${contact.email}?subject=Follow-up regarding Enterprise CRM`}
                  emailTitle={`Email ${contact.name}`}
                  onEdit={canUpdate ? () => onEdit(contact) : undefined}
                  editTitle="Edit Contact"
                  onView={() => onViewDetail(contact)}
                  viewTitle="View Contact Profile & Timeline"
                  onDelete={canDelete ? () => onRequestDelete(contact.id) : undefined}
                  deleteTitle="Delete Contact"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
