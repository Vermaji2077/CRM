import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload } from 'lucide-react';
import { companiesService } from '../services/companiesService';
import { aiService } from '../services/aiService';
import { CRM_DATA_CHANGED_EVENT } from '../services/api';
import { contactsService } from '../services/contactsService';
import { dealsService } from '../services/dealsService';
import { activitiesService } from '../services/activitiesService';
import { tasksService } from '../services/tasksService';
import { AccountScoreInsight, Company, Contact, Deal } from '../types';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { LogCallModal, LogCallPayload } from '../components/common/LogCallModal';
import { FollowUpTaskModal, FollowUpTaskPayload } from '../components/common/FollowUpTaskModal';
import { CompanyFormModal, CompanyFormValues } from '../components/companies/CompanyFormModal';
import { CompanyDetailDrawer, CompanyDrawerTab } from '../components/companies/CompanyDetailDrawer';
import { CompaniesTable } from '../components/companies/CompaniesTable';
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

export const Companies: React.FC = () => {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const { hasPermission, currentUser, currentOrg, role } = useAuth();
  const [searchParams] = useSearchParams();
  const requestIdRef = useRef(0);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [accountScores, setAccountScores] = useState<AccountScoreInsight[]>([]);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const debouncedSearch = useDebounce(search, 250);
  const [industryFilter, setIndustryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Active Company & Drawer State
  const [activeCompany, setActiveCompany] = useState<Company | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<CompanyDrawerTab>('overview');
  const [associatedContacts, setAssociatedContacts] = useState<Contact[]>([]);
  const [associatedDeals, setAssociatedDeals] = useState<Deal[]>([]);
  const [drawerLoading, setDrawerLoading] = useState(false);

  // Modals state
  const [isCompanyModalOpen, setIsCompanyModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);

  const handleChatbotCompanyOpen = useCallback(() => {
    setEditingCompany(null);
    setIsCompanyModalOpen(true);
  }, []);
  const { chatbotPrefill: chatbotCompanyPrefill, clearChatbotPrefill: clearChatbotCompanyPrefill } =
    useChatbotFormListener('company', handleChatbotCompanyOpen);

  // Communication Hub Modals
  const [isLogCallOpen, setIsLogCallOpen] = useState(false);
  const [callTarget, setCallTarget] = useState<{ id: string; name: string; phone?: string } | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setCompanies([]);
      setTotal(0);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  const fetchCompanies = async (overrideParams?: { search?: string; industry?: string; status?: string; page?: number }) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const activeSearch = overrideParams?.search !== undefined ? overrideParams.search : debouncedSearch;
      const activeIndustry = overrideParams?.industry !== undefined ? overrideParams.industry : industryFilter;
      const activeStatus = overrideParams?.status !== undefined ? overrideParams.status : statusFilter;
      const activePage = overrideParams?.page !== undefined ? overrideParams.page : currentPage;

      const res = await companiesService.getCompanies({
        search: activeSearch,
        industry: activeIndustry,
        status: activeStatus,
        page: activePage,
        pageSize,
      });
      if (reqId !== requestIdRef.current) return;
      setCompanies(res.data);
      const computedTotal = res.meta?.total !== undefined ? res.meta.total : res.data.length;
      setTotal(computedTotal);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error(err);
      showToast('Error loading accounts', 'error');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchCompanies();
  }, [debouncedSearch, industryFilter, statusFilter, currentPage, pageSize, currentOrg?.id]);

  const fetchCompaniesRef = useRef(fetchCompanies);
  fetchCompaniesRef.current = fetchCompanies;

  const loadAccountScores = useCallback(async () => {
    try {
      const res = await aiService.getRevenueIntelligence();
      if (res.success && Array.isArray(res.data?.accountScores)) {
        setAccountScores(res.data.accountScores);
      }
    } catch {
      // Optional enrichment
    }
  }, [currentOrg?.id]);

  useEffect(() => {
    void loadAccountScores();
  }, [loadAccountScores]);

  useEffect(() => {
    const onDataChanged = () => {
      void fetchCompaniesRef.current();
      void loadAccountScores();
    };
    window.addEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
    return () => window.removeEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
  }, [loadAccountScores]);

  const accountScoresMap = useMemo(() => {
    const map: Record<string, AccountScoreInsight> = {};
    for (const s of accountScores) {
      map[s.companyId] = s;
      map[s.companyName.trim().toLowerCase()] = s;
    }
    return map;
  }, [accountScores]);

  useUrlDeepLink({
    currentSearch: search,
    onSearchParam: (val) => {
      setSearch(val);
      setCurrentPage(1);
    },
    onOpenId: async (openId) => {
      const res = await companiesService.getCompanyById(openId);
      if (res.success && res.data) {
        if (searchParams.get('edit') === '1' && hasPermission('companies.update')) {
          setEditingCompany(res.data);
          setIsCompanyModalOpen(true);
        } else {
          handleOpenDrawer(res.data, 'overview');
        }
      }
    },
  });

  // Load Associated Contacts and Deals when Drawer Opens
  const handleOpenDrawer = async (comp: Company, tab: 'overview' | 'contacts' | 'deals' = 'overview') => {
    setActiveCompany(comp);
    setDrawerTab(tab);
    setIsDetailOpen(true);
    setDrawerLoading(true);

    try {
      const [compRes, contactsRes, dealsRes] = await Promise.all([
        companiesService.getCompanyById(comp.id),
        contactsService.getContacts({ companyId: comp.id }),
        dealsService.getDeals({ companyId: comp.id }),
      ]);

      if (compRes.success && compRes.data) {
        setActiveCompany(compRes.data);
      }
      setAssociatedContacts(contactsRes.data || []);
      setAssociatedDeals(dealsRes.data || []);
    } catch {
      // Fallback
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingCompany(null);
    setIsCompanyModalOpen(true);
  };

  const handleOpenEdit = (comp: Company) => {
    setEditingCompany({ ...comp });
    setIsCompanyModalOpen(true);
  };

  const handleSaveCompany = async (values: CompanyFormValues) => {
    try {
      if (editingCompany) {
        const res = await companiesService.updateCompany(editingCompany.id, {
          ...values,
          ownerId: editingCompany.ownerId || currentUser?.id || 'usr_1',
          ownerName: editingCompany.ownerName || currentUser?.name || 'Account Executive',
        });
        if (res.success) {
          showToast(`Account "${values.name}" updated successfully!`, 'success');
          setIsCompanyModalOpen(false);
          if (activeCompany?.id === editingCompany.id) setActiveCompany(res.data);
          setEditingCompany(null);
          fetchCompanies();
        }
        return;
      }

      await companiesService.createCompany({
        ...values,
        ownerId: currentUser?.id || 'usr_1',
        ownerName: currentUser?.name || 'Account Executive',
      });
      showToast(`Company "${values.name}" created successfully!`, 'success');
      setIsCompanyModalOpen(false);
      setSearch('');
      setIndustryFilter('All');
      setStatusFilter('All');
      setCurrentPage(1);
      fetchCompanies({ search: '', industry: 'All', status: 'All', page: 1 });
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : `Failed to ${editingCompany ? 'update company account' : 'create account'}`;
      showToast(msg, 'error');
    }
  };

  const deleteConfirm = useDeleteConfirm<string>(async (id) => {
    try {
      await companiesService.deleteCompany(id);
      showToast('Account deleted successfully');
      if (activeCompany?.id === id) setIsDetailOpen(false);
      fetchCompanies();
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message ? err.message : 'Failed to delete account';
      showToast(msg, 'error');
    }
  });

  // Communication Hub - Log Call
  const handleOpenLogCall = (target: { id: string; name: string; phone?: string }) => {
    setCallTarget(target);
    setIsLogCallOpen(true);
  };

  const handleSubmitCallLog = async ({ outcome, duration, notes }: LogCallPayload) => {
    if (!callTarget) return;
    try {
      await activitiesService.createActivity({
        type: 'Call',
        title: `Outbound Call to ${callTarget.name} (${outcome})`,
        description: `Duration: ${duration} mins | Outcome: ${outcome}\nNotes: ${notes.trim() || 'No additional follow-up notes.'}`,
        occurredAt: new Date().toISOString(),
        performedById: currentUser?.id || 'usr_1',
        performedByName: currentUser?.name || 'Administrator',
        relatedCompanyId: callTarget.id,
      });

      showToast(`Call log recorded for ${callTarget.name}!`, 'success');
      setIsLogCallOpen(false);
    } catch {
      showToast('Failed to log call', 'error');
    }
  };

  // Communication Hub - Quick Task
  const handleOpenQuickTask = (comp: Company) => {
    setActiveCompany(comp);
    setIsTaskModalOpen(true);
  };

  const handleSubmitQuickTask = async (payload: FollowUpTaskPayload) => {
    if (!activeCompany) return;
    try {
      await tasksService.createTask({
        ...payload,
        status: 'Pending',
        assignedToId: currentUser?.id || 'usr_1',
        assignedToName: currentUser?.name || 'Administrator',
        relatedCompanyId: activeCompany.id,
      });

      showToast(`Task created for ${activeCompany.name}!`, 'success');
      setIsTaskModalOpen(false);
    } catch {
      showToast('Failed to create task', 'error');
    }
  };

  const totalPipelineValue = associatedDeals.reduce((sum, d) => sum + (d.value || 0), 0);

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <PageHeader
        title={t('companies.title', 'Enterprise Accounts & Companies')}
        count={total}
        countLabel={t('common.details', 'accounts')}
        subtitle={t('companies.subtitle', 'Relational database of B2B corporate accounts, stakeholder hierarchy, and deal pipelines.')}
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
            {hasPermission('companies.create') && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t('companies.new_company', 'Add Company')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Search & Filter Bar */}
      <FilterToolbar
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchScope="company"
        onSelectMatch={(match: UnifiedSearchMatch) => {
          setSearch(match.title);
          setCurrentPage(1);
          handleOpenDrawer(match.record as Company, 'overview');
        }}
        searchPlaceholder={t('companies.search', 'Search companies by name, industry, city, email...')}
        onRefresh={fetchCompanies}
        refreshTitle={t('common.refresh', 'Refresh list')}
        filters={
          <>
            <select
              aria-label="Filter by industry"
              value={industryFilter}
              onChange={(e) => setIndustryFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              <option value="All">{t('companies.all_industries', 'All Industries')}</option>
              <option value="Enterprise Software & Cloud">Software &amp; Cloud</option>
              <option value="Financial & Banking Infrastructure">Fintech &amp; Banking</option>
              <option value="Healthcare & Life Sciences">Healthcare</option>
              <option value="Manufacturing & Industrial Dynamics">Manufacturing</option>
              <option value="Logistics & Supply Chain Networks">Logistics</option>
              <option value="Retail & Consumer Goods">Retail</option>
            </select>

            <select
              aria-label="Filter by company status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              <option value="All">All Statuses</option>
              <option value="Customer">Customer</option>
              <option value="Prospect">Prospect</option>
              <option value="Partner">Partner</option>
              <option value="Churned">Churned</option>
            </select>
          </>
        }
      />

      {/* Main Company Portfolio Table */}
      <DataTableShell
        loading={loading}
        isEmpty={companies.length === 0}
        skeletonCount={pageSize}
        emptyTitle={t('companies.no_companies', 'No companies found')}
        emptyDescription={t('companies.no_companies_desc', 'Try changing your search keywords or reset filter criteria.')}
        emptyActionLabel="Reset Filters"
        onEmptyAction={() => {
          setSearch('');
          setIndustryFilter('All');
          setStatusFilter('All');
        }}
        currentPage={currentPage}
        totalItems={total}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
      >
        <CompaniesTable
          companies={companies}
          accountScoresMap={accountScoresMap}
          currencySymbol={currentOrg?.currencySymbol || '₹'}
          canLogCall={role !== 'Viewer'}
          canUpdate={hasPermission('companies.update')}
          canDelete={hasPermission('companies.delete')}
          onViewDrawer={(comp) => handleOpenDrawer(comp, 'overview')}
          onEdit={handleOpenEdit}
          onLogCall={handleOpenLogCall}
          onRequestDelete={deleteConfirm.requestDelete}
        />
      </DataTableShell>

      <CompanyDetailDrawer
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        company={activeCompany}
        currencySymbol={currentOrg?.currencySymbol || '₹'}
        drawerTab={drawerTab as CompanyDrawerTab}
        onTabChange={setDrawerTab}
        associatedContacts={associatedContacts}
        associatedDeals={associatedDeals}
        drawerLoading={drawerLoading}
        role={role}
        canUpdate={hasPermission('companies.update')}
        canDelete={hasPermission('companies.delete')}
        canCreateTask={hasPermission('tasks.create')}
        onEdit={handleOpenEdit}
        onDelete={deleteConfirm.requestDelete}
        onLogCall={handleOpenLogCall}
        onQuickTask={handleOpenQuickTask}
      />

      <CompanyFormModal
        isOpen={isCompanyModalOpen}
        onClose={() => {
          setIsCompanyModalOpen(false);
          setEditingCompany(null);
          clearChatbotCompanyPrefill();
        }}
        company={editingCompany}
        currencySymbol={currentOrg?.currencySymbol || '₹'}
        chatbotPrefill={chatbotCompanyPrefill}
        onSubmit={handleSaveCompany}
      />

      <LogCallModal
        isOpen={isLogCallOpen}
        onClose={() => setIsLogCallOpen(false)}
        targetName={callTarget?.name || 'Contact'}
        targetSummary={
          callTarget ? `${callTarget.name} ${callTarget.phone ? `(${callTarget.phone})` : ''}` : ''
        }
        targetLabel="Account / Contact"
        notesLabel="Call Summary & Next Actions *"
        notesPlaceholder="Discussed enterprise pricing proposal, client requested a follow-up demo next Tuesday..."
        onSubmit={handleSubmitCallLog}
      />

      <FollowUpTaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        targetName={activeCompany?.name || 'Account'}
        initialTitle={
          activeCompany ? `Follow up with ${activeCompany.name} regarding proposal terms` : ''
        }
        initialDescription={
          activeCompany
            ? `Account: ${activeCompany.name}\nWebsite: ${activeCompany.website}\nPhone: ${activeCompany.phone}`
            : ''
        }
        descriptionLabel="Description & Context"
        onSubmit={handleSubmitQuickTask}
      />

      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        entity="Company"
        onImported={() => {
          void fetchCompanies();
        }}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={deleteConfirm.isOpen}
        onClose={deleteConfirm.close}
        onConfirm={deleteConfirm.confirm}
        title="Delete Company Account"
        message="Are you sure you want to remove this corporate account? Associated contacts and deals will remain preserved."
        confirmLabel="Delete Account"
        isDestructive={true}
        isLoading={deleteConfirm.isConfirming}
      />
    </div>
  );
};
