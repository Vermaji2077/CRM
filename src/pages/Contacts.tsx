import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload } from 'lucide-react';
import { contactsService, ContactDetail } from '../services/contactsService';
import { CRM_DATA_CHANGED_EVENT } from '../services/api';
import { companiesService } from '../services/companiesService';
import { activitiesService } from '../services/activitiesService';
import { tasksService } from '../services/tasksService';
import { Contact, Company, Activity, Task } from '../types';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { LogCallModal, LogCallPayload } from '../components/common/LogCallModal';
import { FollowUpTaskModal, FollowUpTaskPayload } from '../components/common/FollowUpTaskModal';
import { ContactFormModal, ContactFormValues } from '../components/contacts/ContactFormModal';
import { ContactDetailDrawer } from '../components/contacts/ContactDetailDrawer';
import { ContactsTable } from '../components/contacts/ContactsTable';
import { DataTableShell } from '../components/common/DataTableShell';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { BulkImportModal } from '../components/common/BulkImportModal';
import { useDeleteConfirm } from '../hooks/useDeleteConfirm';
import { useUrlDeepLink } from '../hooks/useUrlDeepLink';
import { useDebounce } from '../hooks/useDebounce';
import { useChatbotFormListener } from '../hooks/useChatbotFormListener';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { UnifiedSearchMatch } from '../utils/smartSearch';

export const Contacts: React.FC = () => {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const { hasPermission, currentUser, currentOrg, role } = useAuth();
  const [searchParams] = useSearchParams();
  const requestIdRef = useRef(0);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [totalContacts, setTotalContacts] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState('All');
  const [companyFilter, setCompanyFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Active Contact & Detail Drawer
  const [activeContact, setActiveContact] = useState<ContactDetail | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [contactActivities, setContactActivities] = useState<Activity[]>([]);
  const [contactTasks, setContactTasks] = useState<Task[]>([]);
  const [drawerLoading, setDrawerLoading] = useState(false);

  // Modals state
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);

  const handleChatbotContactOpen = useCallback(() => {
    setEditingContact(null);
    setIsContactModalOpen(true);
  }, []);
  const { chatbotPrefill: chatbotContactPrefill, clearChatbotPrefill: clearChatbotContactPrefill } =
    useChatbotFormListener('contact', handleChatbotContactOpen);

  // Communication Hub Modals
  const [isLogCallOpen, setIsLogCallOpen] = useState(false);
  const [callTarget, setCallTarget] = useState<Contact | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskTarget, setTaskTarget] = useState<Contact | null>(null);

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setContacts([]);
      setCompanies([]);
      setTotalContacts(0);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  // Fetch Companies for linking typeahead dropdown
  useEffect(() => {
    let active = true;
    const loadCompanies = async () => {
      try {
        const res = await companiesService.getCompanies({ pageSize: 100 });
        if (active && res.success && res.data) {
          setCompanies(res.data);
        }
      } catch {
        // Fallback
      }
    };
    loadCompanies();
    return () => {
      active = false;
    };
  }, [currentOrg?.id]);

  const fetchContacts = async (overrideParams?: { search?: string; status?: string; companyId?: string; page?: number }) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const activeSearch = overrideParams?.search !== undefined ? overrideParams.search : debouncedSearch;
      const activeStatus = overrideParams?.status !== undefined ? overrideParams.status : statusFilter;
      const activeCompanyId = overrideParams?.companyId !== undefined
        ? (overrideParams.companyId !== 'All' ? overrideParams.companyId : undefined)
        : (companyFilter !== 'All' ? companyFilter : undefined);
      const activePage = overrideParams?.page !== undefined ? overrideParams.page : currentPage;

      const res = await contactsService.getContacts({
        search: activeSearch,
        status: activeStatus,
        companyId: activeCompanyId,
        page: activePage,
        pageSize,
      });
      if (reqId !== requestIdRef.current) return;
      setContacts(res.data);
      const computedTotal = res.meta?.total !== undefined ? res.meta.total : res.data.length;
      setTotalContacts(computedTotal);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error(err);
      showToast('Failed to load contacts', 'error');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchContacts();
  }, [debouncedSearch, statusFilter, companyFilter, currentPage, pageSize, currentOrg?.id]);

  const fetchContactsRef = useRef(fetchContacts);
  fetchContactsRef.current = fetchContacts;

  useEffect(() => {
    const onDataChanged = () => {
      void fetchContactsRef.current();
    };
    window.addEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
    return () => window.removeEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
  }, []);

  useUrlDeepLink({
    currentSearch: search,
    onSearchParam: (val) => {
      setSearch(val);
      setCurrentPage(1);
    },
    onOpenId: async (openId) => {
      const res = await contactsService.getContactById(openId);
      if (res.success && res.data) {
        if (searchParams.get('edit') === '1' && hasPermission('contacts.update')) {
          setEditingContact(res.data);
          setIsContactModalOpen(true);
        } else {
          setActiveContact(res.data);
          setContactActivities(res.data.activities || []);
          setContactTasks(res.data.tasks || []);
          setIsDetailOpen(true);
        }
      }
    },
  });

  useEffect(() => {
    if (searchParams.get('new') === '1' && hasPermission('contacts.create')) {
      const cid = searchParams.get('companyId') || '';
      if (cid) setCompanyFilter(cid);
      setEditingContact(null);
      setIsContactModalOpen(true);
    }
  }, [searchParams, hasPermission]);

  // Open Contact Detail Drawer & Populate Interaction Timeline
  const handleOpenDetail = async (contact: Contact) => {
    setActiveContact(contact);
    setIsDetailOpen(true);
    setDrawerLoading(true);

    try {
      const res = await contactsService.getContactById(contact.id);
      if (res.success && res.data) {
        setActiveContact(res.data);
        setContactActivities(res.data.activities || []);
        setContactTasks(res.data.tasks || []);
      }
    } catch {
      // Fallback: query activitiesService directly
      try {
        const actRes = await activitiesService.getActivities({
          relatedContactId: contact.id,
        });
        setContactActivities(actRes.data || []);
      } catch { }
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingContact(null);
    setIsContactModalOpen(true);
  };

  const handleOpenEdit = (contact: Contact) => {
    setEditingContact({ ...contact });
    setIsContactModalOpen(true);
  };

  const handleSaveContact = async (values: ContactFormValues) => {
    try {
      if (editingContact) {
        const res = await contactsService.updateContact(editingContact.id, {
          ...values,
          ownerId: editingContact.ownerId || currentUser?.id || 'usr_1',
          ownerName: editingContact.ownerName || currentUser?.name || 'Account Executive',
        });
        if (res.success) {
          showToast(`Contact "${values.name}" updated successfully!`, 'success');
          setIsContactModalOpen(false);
          if (activeContact?.id === editingContact.id) {
            setActiveContact({ ...activeContact, ...res.data });
          }
          setEditingContact(null);
          fetchContacts();
        }
        return;
      }

      await contactsService.createContact({
        ...values,
        phone: values.phone || '+91 98765 43210',
        jobTitle: values.jobTitle || 'Stakeholder',
        ownerId: currentUser?.id || 'usr_1',
        ownerName: currentUser?.name || 'Account Executive',
        lastActivityAt: new Date().toISOString(),
      });

      showToast(`Contact "${values.name}" added to ${values.companyName}!`, 'success');
      setIsContactModalOpen(false);
      setSearch('');
      setStatusFilter('All');
      setCompanyFilter('All');
      setCurrentPage(1);
      fetchContacts({ search: '', status: 'All', companyId: 'All', page: 1 });
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : editingContact
          ? 'Failed to update contact'
          : 'Error creating contact';
      showToast(msg, 'error');
    }
  };

  const deleteConfirm = useDeleteConfirm<string>(async (id) => {
    try {
      await contactsService.deleteContact(id);
      showToast('Contact deleted successfully');
      if (activeContact?.id === id) setIsDetailOpen(false);
      fetchContacts();
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message ? err.message : 'Error deleting contact';
      showToast(msg, 'error');
    }
  });

  // Communication Hub - Log Call
  const handleOpenLogCall = (contact: Contact) => {
    setCallTarget(contact);
    setIsLogCallOpen(true);
  };

  const handleSubmitCallLog = async ({ outcome, duration, notes }: LogCallPayload) => {
    if (!callTarget) return;
    try {
      const newAct = await activitiesService.createActivity({
        type: 'Call',
        title: `Outbound Call with ${callTarget.name} (${outcome})`,
        description: `Duration: ${duration} mins | Target: ${callTarget.jobTitle} at ${callTarget.companyName}\nOutcome: ${outcome}\nNotes: ${notes.trim() || 'Call connected successfully with prospect.'}`,
        occurredAt: new Date().toISOString(),
        performedById: currentUser?.id || 'usr_1',
        performedByName: currentUser?.name || 'Administrator',
        relatedContactId: callTarget.id,
        relatedCompanyId: callTarget.companyId,
      });

      showToast(`Call logged with ${callTarget.name}!`, 'success');
      setIsLogCallOpen(false);

      if (activeContact?.id === callTarget.id && newAct.data) {
        setContactActivities(prev => [newAct.data, ...prev]);
      }
    } catch {
      showToast('Failed to record call activity', 'error');
    }
  };

  // Communication Hub - Quick Task
  const handleOpenQuickTask = (contact: Contact) => {
    setTaskTarget(contact);
    setIsTaskModalOpen(true);
  };

  const handleSubmitQuickTask = async (payload: FollowUpTaskPayload) => {
    if (!taskTarget) return;
    try {
      const created = await tasksService.createTask({
        ...payload,
        status: 'Pending',
        assignedToId: currentUser?.id || 'usr_1',
        assignedToName: currentUser?.name || 'Administrator',
        relatedContactId: taskTarget.id,
        relatedCompanyId: taskTarget.companyId,
      });

      showToast(`Follow-up task created for ${taskTarget.name}!`, 'success');
      setIsTaskModalOpen(false);

      if (activeContact?.id === taskTarget.id && created.data) {
        setContactTasks(prev => [created.data, ...prev]);
      }
    } catch {
      showToast('Failed to create task', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <PageHeader
        title={t('contacts.title', 'Contacts & Stakeholders Directory')}
        count={totalContacts}
        countLabel={t('common.details', 'contacts')}
        subtitle={t('contacts.subtitle', 'Relational directory of decision-makers, stakeholders, and corporate representatives.')}
        actions={
          <div className="flex items-center gap-2">
            {hasPermission('import.execute') && (
              <button
                type="button"
                onClick={() => setIsBulkImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import CSV</span>
              </button>
            )}
            {hasPermission('contacts.create') && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t('contacts.new_contact', 'Add Contact')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Filter and Search Ribbon */}
      <FilterToolbar
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchScope="contact"
        onSelectMatch={(match: UnifiedSearchMatch) => {
          setSearch(match.title);
          setCurrentPage(1);
          handleOpenDetail(match.record as Contact);
        }}
        searchPlaceholder={t('contacts.search', 'Search contacts by name, title, email, phone, or company...')}
        onRefresh={fetchContacts}
        filters={
          <>
            <select
              aria-label="Filter by company"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium max-w-[180px] truncate"
            >
              <option value="All">All Companies</option>
              {companies.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>

            <select
              aria-label="Filter by contact status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Prospect">Prospect</option>
              <option value="Inactive">Inactive</option>
            </select>
          </>
        }
      />

      {/* Contacts Table */}
      <DataTableShell
        loading={loading}
        isEmpty={contacts.length === 0}
        skeletonCount={pageSize}
        emptyTitle={t('contacts.no_contacts', 'No contacts found')}
        emptyDescription="Try modifying your search query or reset status filters."
        emptyActionLabel="Reset Filters"
        onEmptyAction={() => {
          setSearch('');
          setStatusFilter('All');
          setCompanyFilter('All');
        }}
        currentPage={currentPage}
        totalItems={totalContacts}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
      >
        <ContactsTable
          contacts={contacts}
          canLogCall={role !== 'Viewer'}
          canUpdate={hasPermission('contacts.update')}
          canDelete={hasPermission('contacts.delete')}
          onViewDetail={handleOpenDetail}
          onEdit={handleOpenEdit}
          onLogCall={handleOpenLogCall}
          onRequestDelete={deleteConfirm.requestDelete}
        />
      </DataTableShell>

      <ContactDetailDrawer
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        contact={activeContact}
        contactActivities={contactActivities}
        contactTasks={contactTasks}
        drawerLoading={drawerLoading}
        role={role}
        canUpdate={hasPermission('contacts.update')}
        canDelete={hasPermission('contacts.delete')}
        canCreateTask={hasPermission('tasks.create')}
        onEdit={handleOpenEdit}
        onDelete={deleteConfirm.requestDelete}
        onLogCall={handleOpenLogCall}
        onQuickTask={handleOpenQuickTask}
      />

      <ContactFormModal
        isOpen={isContactModalOpen}
        onClose={() => {
          setIsContactModalOpen(false);
          setEditingContact(null);
          clearChatbotContactPrefill();
        }}
        contact={editingContact}
        companies={companies}
        chatbotPrefill={chatbotContactPrefill}
        onSubmit={handleSaveContact}
      />

      <LogCallModal
        isOpen={isLogCallOpen}
        onClose={() => setIsLogCallOpen(false)}
        targetName={callTarget?.name || 'Contact'}
        targetSummary={
          callTarget
            ? `${callTarget.name} - ${callTarget.jobTitle} at ${callTarget.companyName} (${callTarget.phone})`
            : ''
        }
        onSubmit={handleSubmitCallLog}
      />

      <FollowUpTaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        targetName={taskTarget?.name || 'Contact'}
        initialTitle={
          taskTarget ? `Follow up with ${taskTarget.name} (${taskTarget.companyName})` : ''
        }
        initialDescription={
          taskTarget
            ? `Contact: ${taskTarget.name}\nEmail: ${taskTarget.email}\nPhone: ${taskTarget.phone}\nCompany: ${taskTarget.companyName}`
            : ''
        }
        onSubmit={handleSubmitQuickTask}
      />

      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        entity="Contact"
        onImported={() => {
          void fetchContacts();
        }}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={deleteConfirm.isOpen}
        onClose={deleteConfirm.close}
        onConfirm={deleteConfirm.confirm}
        title="Delete Contact"
        message="Are you sure you want to remove this contact record from the CRM database?"
        confirmLabel="Delete"
        isDestructive={true}
        isLoading={deleteConfirm.isConfirming}
      />
    </div>
  );
};
