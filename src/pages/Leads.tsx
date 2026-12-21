import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Download,
  Upload,
  LayoutList,
  LayoutGrid,
  SlidersHorizontal,
  RefreshCw,
} from 'lucide-react';
import { leadsService } from '../services/leadsService';
import { CRM_DATA_CHANGED_EVENT } from '../services/api';
import { Lead, LeadStatus, LeadSource, AiLeadScoreInsight } from '../types';
import { PageHeader } from '../components/common/PageHeader';
import { DataTableShell } from '../components/common/DataTableShell';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useUrlDeepLink } from '../hooks/useUrlDeepLink';
import { useDebounce } from '../hooks/useDebounce';
import { useChatbotFormListener } from '../hooks/useChatbotFormListener';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { UnifiedSearchMatch } from '../utils/smartSearch';
import {
  calculatePredictiveLeadScore,
  getIntentClassification,
} from '../utils/leadScoring';
import { LeadsCardsGrid } from '../components/leads/LeadsCardsGrid';
import { LeadsTableView } from '../components/leads/LeadsTableView';
import { LeadsFiltersBar } from '../components/leads/LeadsFiltersBar';
import { LeadFormModal, LeadFormValues } from '../components/leads/LeadFormModal';
import { LeadDetailDrawer } from '../components/leads/LeadDetailDrawer';
import { LeadScoreModal } from '../components/leads/LeadScoreModal';
import { ConvertLeadModal } from '../components/leads/ConvertLeadModal';
import { BulkImportModal } from '../components/common/BulkImportModal';
import { buildCsvString, triggerCsvDownload } from '../utils/csvExport';

export const Leads: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';
  const initialStatus = (searchParams.get('status') as LeadStatus) || 'All';
  const initialSource = (searchParams.get('source') as LeadSource) || 'All';

  const [leads, setLeads] = useState<Lead[]>([]);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [totalLeads, setTotalLeads] = useState(0);
  const [loading, setLoading] = useState(true);

  // View & Density Controls
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');

  // Filters & Pagination State
  const [search, setSearch] = useState(initialSearch);
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState<LeadStatus | 'All'>(initialStatus);
  const [sourceFilter, setSourceFilter] = useState<LeadSource | 'All'>(initialSource);

  useEffect(() => {
    const paramStatus = searchParams.get('status');
    const paramSource = searchParams.get('source');
    if (paramStatus) {
      setStatusFilter(paramStatus as LeadStatus);
      setCurrentPage(1);
    }
    if (paramSource) {
      setSourceFilter(paramSource as LeadSource);
      setCurrentPage(1);
    }
  }, [searchParams]);
  const [dateRange, setDateRange] = useState<string>('All');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [minScore, setMinScore] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortBy, setSortBy] = useState<keyof Lead>('leadScore');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Selection & Detail state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSelectingAll, setIsSelectingAll] = useState(false);
  const [activeLead, setActiveLead] = useState<Lead | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Modals State
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);

  const handleChatbotLeadOpen = useCallback(() => {
    setEditingLead(null);
    setIsLeadModalOpen(true);
  }, []);
  const { chatbotPrefill: chatbotLeadPrefill, clearChatbotPrefill: clearChatbotLeadPrefill } =
    useChatbotFormListener('lead', handleChatbotLeadOpen);

  const [isScoreModalOpen, setIsScoreModalOpen] = useState(false);
  const [scoreModalLead, setScoreModalLead] = useState<Lead | null>(null);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [isRecalculatingAll, setIsRecalculatingAll] = useState(false);

  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [leadToDelete, setLeadToDelete] = useState<string | null>(null);
  const [isDeletingLead, setIsDeletingLead] = useState(false);
  const deletingLeadRef = useRef(false);

  // Convert Lead Modal state
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  const [convertTargetLead, setConvertTargetLead] = useState<Lead | null>(null);
  const [isConverting, setIsConverting] = useState(false);

  const { showToast } = useToast();
  const { hasPermission, currentUser, currentOrg } = useAuth();
  const canUpdateLead = hasPermission('leads.update');
  const canDeleteLead = hasPermission('leads.delete');
  const canBulkLeads = canUpdateLead || canDeleteLead;
  const requestIdRef = useRef(0);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setLeads([]);
      setTotalLeads(0);
      setSelectedIds([]);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  const fetchLeads = async (overridePage?: number) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const res = await leadsService.getLeads({
        search: debouncedSearch,
        status: statusFilter,
        source: sourceFilter,
        dateRange,
        startDate: dateRange === 'Custom' ? customStartDate : undefined,
        endDate: dateRange === 'Custom' ? customEndDate : undefined,
        minScore: minScore > 0 ? minScore : undefined,
        sortBy,
        sortOrder,
        page: overridePage ?? currentPage,
        pageSize,
      });
      if (reqId !== requestIdRef.current) return;
      setLeads(res.data);
      setTotalLeads(res.meta?.total || 0);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error(err);
      showToast('Error loading leads', 'error');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchLeads();
  }, [
    debouncedSearch,
    statusFilter,
    sourceFilter,
    dateRange,
    customStartDate,
    customEndDate,
    minScore,
    currentPage,
    pageSize,
    sortBy,
    sortOrder,
    currentOrg?.id,
  ]);

  const fetchLeadsRef = useRef(fetchLeads);
  fetchLeadsRef.current = fetchLeads;

  useEffect(() => {
    const onDataChanged = () => {
      void fetchLeadsRef.current();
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
      const res = await leadsService.getLeadById(openId);
      if (res.success && res.data) {
        setActiveLead(res.data);
        setIsDetailOpen(true);
      }
    },
  });

  useEffect(() => {
    setSelectedIds([]);
  }, [search, statusFilter, sourceFilter, dateRange, customStartDate, customEndDate, minScore]);

  const handleSelectAll = async (checked: boolean) => {
    if (!checked) {
      setSelectedIds([]);
      return;
    }

    setSelectedIds(leads.map(l => l.id));
    setIsSelectingAll(true);
    try {
      const allIds = await leadsService.getAllLeadIds({
        search,
        status: statusFilter,
        source: sourceFilter,
        dateRange,
        startDate: dateRange === 'Custom' ? customStartDate : undefined,
        endDate: dateRange === 'Custom' ? customEndDate : undefined,
        minScore: minScore > 0 ? minScore : undefined,
      });
      if (allIds.length > 0) {
        setSelectedIds(allIds);
      }
    } catch {
      // Keep visible page selection if bulk ID fetch fails
    } finally {
      setIsSelectingAll(false);
    }
  };

  const handleSelectOne = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedIds(prev => (prev.includes(id) ? prev : [...prev, id]));
    } else {
      setSelectedIds(prev => prev.filter(item => item !== id));
    }
  };

  const handleOpenCreate = () => {
    setEditingLead(null);
    setIsLeadModalOpen(true);
  };

  const handleOpenEdit = (lead: Lead) => {
    setEditingLead({
      ...lead,
      companySize: lead.companySize || '100-499',
    });
    setIsLeadModalOpen(true);
  };

  const handleSaveLead = async (values: LeadFormValues) => {
    try {
      if (editingLead) {
        const res = await leadsService.updateLead(editingLead.id, values);
        if (res.success && res.data) {
          showToast(`Lead updated & AI re-scored (${res.data.leadScore}/100)!`, 'success');
          setIsLeadModalOpen(false);
          if (activeLead?.id === editingLead.id) setActiveLead(res.data);
          if (scoreModalLead?.id === editingLead.id) setScoreModalLead(res.data);
          setEditingLead(null);
          fetchLeads();
        }
        return;
      }

      const res = await leadsService.createLead({
        ...values,
        title: values.title || 'Decision Maker',
        location: values.location || 'India',
        status: 'New',
        ownerId: currentUser?.id || 'usr_3',
        ownerName: currentUser?.name || 'Vikramaditya Rao',
        lastContactedAt: new Date().toISOString(),
      });
      showToast(`Lead "${values.name}" created with AI Score ${res.data.leadScore}/100!`, 'success');
      setIsLeadModalOpen(false);
      setCurrentPage(1);
      fetchLeads(1);
    } catch (err: any) {
      showToast(err.message || `Failed to ${editingLead ? 'update' : 'create'} lead`, 'error');
    }
  };

  const getComputedInsight = (lead: Lead): AiLeadScoreInsight => {
    if (lead.aiInsight && lead.aiInsight.breakdown && lead.aiInsight.breakdown.length > 0) {
      return lead.aiInsight;
    }
    return calculatePredictiveLeadScore({
      title: lead.title,
      companySize: lead.companySize,
      source: lead.source,
      status: lead.status,
      estimatedValue: lead.estimatedValue,
      lastContactedAt: lead.lastContactedAt,
      engagementCount: lead.engagementCount,
      email: lead.email,
      phone: lead.phone,
      notes: lead.notes,
    });
  };

  const handleOpenScoreBreakdown = (lead: Lead) => {
    setScoreModalLead(lead);
    setIsScoreModalOpen(true);
  };

  const handleRecalculateScore = async (leadId: string) => {
    setIsRecalculating(true);
    const snapshot =
      leads.find((l) => l.id === leadId) ||
      (scoreModalLead?.id === leadId ? scoreModalLead : undefined) ||
      (activeLead?.id === leadId ? activeLead : undefined);

    try {
      const res = await leadsService.recalculateScore(leadId, snapshot);
      if (res.success && res.data) {
        setLeads((prev) => prev.map((l) => (l.id === leadId ? res.data : l)));
        if (scoreModalLead?.id === leadId) setScoreModalLead(res.data);
        if (activeLead?.id === leadId) setActiveLead(res.data);
        showToast(
          `AI Score recalculated: ${res.data.leadScore}/100 (${getIntentClassification(res.data.leadScore).label})`,
          'success'
        );
        void fetchLeads();
      } else {
        showToast(res.message || 'Failed to calculate AI score', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to calculate AI score', 'error');
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleRecalculateAllScores = async () => {
    setIsRecalculatingAll(true);
    try {
      const res = await leadsService.recalculateAllScores(leads);
      if (res.success && res.data) {
        const updatedMap = new Map(res.data.leads.map((item) => [item.id, item]));
        setLeads((prev) => prev.map((l) => updatedMap.get(l.id) ?? l));
        if (scoreModalLead && updatedMap.has(scoreModalLead.id)) {
          setScoreModalLead(updatedMap.get(scoreModalLead.id)!);
        }
        if (activeLead && updatedMap.has(activeLead.id)) {
          setActiveLead(updatedMap.get(activeLead.id)!);
        }
        showToast(
          res.message || `Recalculated AI scores for ${res.data.count} leads`,
          'success'
        );
        void fetchLeads();
      } else {
        showToast(res.message || 'Failed to recalculate AI scores', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to recalculate AI scores', 'error');
    } finally {
      setIsRecalculatingAll(false);
    }
  };

  const handleOpenConvertModal = (lead: Lead) => {
    setConvertTargetLead(lead);
    setIsConvertModalOpen(true);
  };

  const handleConvertLead = async (options: {
    createDeal: boolean;
    dealName: string;
    dealValue: number;
  }) => {
    if (!convertTargetLead) return;
    setIsConverting(true);
    try {
      const res = await leadsService.convertLead(convertTargetLead.id, {
        createDeal: options.createDeal,
        dealName: options.dealName || `${convertTargetLead.companyName} CRM Expansion`,
        dealValue: options.dealValue,
        dealStage: 'Qualified',
      });
      showToast(
        `Lead "${convertTargetLead.name}" converted to Contact${options.createDeal ? ' & Qualified Deal' : ''}!`,
        'success'
      );
      setIsConvertModalOpen(false);
      if (activeLead?.id === convertTargetLead.id) {
        setActiveLead({
          ...activeLead,
          status: 'Converted',
          convertedContactId: res.data.contactId,
          convertedCompanyId: res.data.companyId,
          convertedDealId: res.data.dealId,
        });
      }
      setConvertTargetLead(null);
      fetchLeads();
    } catch {
      showToast('Failed to convert lead', 'error');
    } finally {
      setIsConverting(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (deletingLeadRef.current) return;
    deletingLeadRef.current = true;
    setIsDeletingLead(true);
    try {
      if (leadToDelete) {
        await leadsService.deleteLead(leadToDelete);
        showToast('Lead deleted successfully');
        if (activeLead?.id === leadToDelete) setIsDetailOpen(false);
        setLeadToDelete(null);
      } else if (selectedIds.length > 0) {
        await leadsService.bulkDelete(selectedIds);
        showToast(`Deleted ${selectedIds.length} leads`);
        setSelectedIds([]);
      }
      setIsConfirmDeleteOpen(false);
      fetchLeads();
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message ? err.message : 'Failed to delete leads';
      showToast(msg, 'error');
    } finally {
      deletingLeadRef.current = false;
      setIsDeletingLead(false);
    }
  };

  const handleBulkStatusChange = async (status: LeadStatus) => {
    try {
      await leadsService.bulkUpdateStatus(selectedIds, status);
      showToast(`Updated ${selectedIds.length} leads to ${status}`);
      setSelectedIds([]);
      fetchLeads();
    } catch {
      showToast('Failed to update status', 'error');
    }
  };

  const handleExportCsv = () => {
    const today = new Date().toISOString().split('T')[0];
    const rows: Array<Array<string | number>> = [
      ['Name', 'Company', 'Email', 'Phone', 'Title', 'Status', 'Source', 'Score', 'Intent', 'EstimatedValue'],
      ...leads.map((l) => [
        l.name,
        l.companyName,
        l.email,
        l.phone,
        l.title || '',
        l.status,
        l.source,
        l.leadScore,
        getIntentClassification(l.leadScore).label,
        l.estimatedValue,
      ]),
    ];
    const filename = `InboxSalesCRM_Leads_${today}.csv`;
    triggerCsvDownload(filename, buildCsvString(rows));
    showToast(`Exported ${leads.length} leads to ${filename}`);
  };

  const cellPad = density === 'compact' ? 'py-2 px-3' : 'py-3 px-4';

  const handleToggleSort = (field: keyof Lead, defaultDir: 'asc' | 'desc' = 'desc') => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder(defaultDir);
    }
  };

  const handleInspectLead = (lead: Lead) => {
    setActiveLead(lead);
    setIsDetailOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title={t('leads.title', 'Leads Management & AI Scoring')}
        count={totalLeads}
        countLabel={t('common.details', 'records')}
        subtitle={t('leads.subtitle', 'Capture inbound prospects, inspect predictive AI scores, and convert in 1-click.')}
        actions={
          <>
            {/* View Mode Switcher */}
            <div
              role="group"
              aria-label="Leads view mode"
              className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Table View"
                aria-label="Table View"
                aria-pressed={viewMode === 'table'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                title="Card View"
                aria-label="Card View"
                aria-pressed={viewMode === 'cards'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {viewMode === 'table' && (
              <button
                type="button"
                onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
                title={`Density: ${density}`}
                aria-label={`Toggle table density (current: ${density})`}
                aria-pressed={density === 'compact'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline capitalize">{density}</span>
              </button>
            )}

            {canUpdateLead && (
              <button
                id="btn-recalculate-all-leads"
                type="button"
                disabled={isRecalculatingAll}
                onClick={handleRecalculateAllScores}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRecalculatingAll ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {isRecalculatingAll ? 'Recalculating...' : 'Recalculate AI Scores'}
                </span>
              </button>
            )}

            {hasPermission('import.execute') && (
              <button
                type="button"
                onClick={() => setIsBulkImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Import CSV</span>
              </button>
            )}

            {hasPermission('reports.export') && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('leads.export', 'Export Leads CSV')}</span>
              </button>
            )}

            {hasPermission('leads.create') && (
              <button
                id="btn-new-lead"
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t('leads.new_lead_btn', 'New Lead')}</span>
              </button>
            )}
          </>
        }
      />

      <LeadsFiltersBar
        search={search}
        statusFilter={statusFilter}
        sourceFilter={sourceFilter}
        dateRange={dateRange}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
        minScore={minScore}
        selectedCount={selectedIds.length}
        canBulkLeads={canBulkLeads}
        canUpdateLead={canUpdateLead}
        canDeleteLead={canDeleteLead}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        onSelectMatch={(match: UnifiedSearchMatch) => {
          setSearch(match.title);
          setCurrentPage(1);
          setActiveLead(match.record as Lead);
          setIsDetailOpen(true);
        }}
        onStatusChange={(status) => {
          setStatusFilter(status);
          setCurrentPage(1);
        }}
        onSourceChange={(source) => {
          setSourceFilter(source);
          setCurrentPage(1);
        }}
        onDateRangeChange={(range) => {
          setDateRange(range);
          setCurrentPage(1);
        }}
        onCustomStartChange={(date) => {
          setCustomStartDate(date);
          setCurrentPage(1);
        }}
        onCustomEndChange={(date) => {
          setCustomEndDate(date);
          setCurrentPage(1);
        }}
        onMinScoreChange={(score) => {
          setMinScore(score);
          setCurrentPage(1);
        }}
        onRefresh={() => fetchLeads()}
        onClearSelection={() => setSelectedIds([])}
        onBulkStatusChange={handleBulkStatusChange}
        onBulkDeleteClick={() => {
          setLeadToDelete(null);
          setIsConfirmDeleteOpen(true);
        }}
      />

      {/* Leads Content Container */}
      <DataTableShell
        loading={loading}
        isEmpty={leads.length === 0}
        skeletonCount={pageSize}
        skeletonType={viewMode === 'cards' ? 'cards' : 'table-rows'}
        emptyTitle={t('leads.no_leads_match', 'No leads match current filters')}
        emptyDescription={t('leads.no_leads_desc', 'Try adjusting your search query, status filters, date window, or score threshold.')}
        emptyActionLabel={t('leads.reset_filters', 'Reset Filters')}
        onEmptyAction={() => {
          setSearch('');
          setStatusFilter('All');
          setSourceFilter('All');
          setDateRange('All');
          setCustomStartDate('');
          setCustomEndDate('');
          setMinScore(0);
          setCurrentPage(1);
        }}
        currentPage={currentPage}
        totalItems={totalLeads}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
      >
        {viewMode === 'cards' ? (
          <LeadsCardsGrid
            leads={leads}
            canUpdate={canUpdateLead}
            onInspect={handleInspectLead}
            onEdit={handleOpenEdit}
            onConvert={handleOpenConvertModal}
            onOpenScoreBreakdown={handleOpenScoreBreakdown}
            onNavigateDeals={() => navigate('/deals')}
          />
        ) : (
          <LeadsTableView
            leads={leads}
            totalLeads={totalLeads}
            cellPad={cellPad}
            canBulkLeads={canBulkLeads}
            canUpdate={canUpdateLead}
            canDelete={canDeleteLead}
            selectedIds={selectedIds}
            isSelectingAll={isSelectingAll}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onToggleSort={handleToggleSort}
            onSelectAll={handleSelectAll}
            onSelectOne={handleSelectOne}
            onInspect={handleInspectLead}
            onEdit={handleOpenEdit}
            onConvert={handleOpenConvertModal}
            onDelete={(id) => {
              setLeadToDelete(id);
              setIsConfirmDeleteOpen(true);
            }}
            onOpenScoreBreakdown={handleOpenScoreBreakdown}
            onNavigateDeals={() => navigate('/deals')}
          />
        )}
      </DataTableShell>

      <LeadDetailDrawer
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        lead={activeLead}
        insight={activeLead ? getComputedInsight(activeLead) : null}
        canUpdateLead={canUpdateLead}
        canDeleteLead={canDeleteLead}
        isRecalculating={isRecalculating}
        onEdit={handleOpenEdit}
        onDelete={(id) => {
          setLeadToDelete(id);
          setIsConfirmDeleteOpen(true);
        }}
        onOpenScoreBreakdown={handleOpenScoreBreakdown}
        onRecalculateScore={handleRecalculateScore}
        onConvert={handleOpenConvertModal}
        onNavigateContacts={(contactId) => navigate(`/contacts?open=${encodeURIComponent(contactId)}`)}
        onNavigateDeals={() => navigate('/deals')}
      />

      <LeadScoreModal
        isOpen={isScoreModalOpen}
        onClose={() => setIsScoreModalOpen(false)}
        lead={scoreModalLead}
        insight={scoreModalLead ? getComputedInsight(scoreModalLead) : null}
        canRecalculate={canUpdateLead}
        isRecalculating={isRecalculating}
        onRecalculate={handleRecalculateScore}
      />

      <ConvertLeadModal
        isOpen={isConvertModalOpen}
        onClose={() => setIsConvertModalOpen(false)}
        lead={convertTargetLead}
        currentUserName={currentUser?.name || 'User'}
        isConverting={isConverting}
        onConfirm={handleConvertLead}
      />

      <LeadFormModal
        isOpen={isLeadModalOpen}
        onClose={() => {
          setIsLeadModalOpen(false);
          setEditingLead(null);
          clearChatbotLeadPrefill();
        }}
        lead={editingLead}
        chatbotPrefill={chatbotLeadPrefill}
        onSubmit={handleSaveLead}
      />

      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        entity="Lead"
        onImported={() => {
          void fetchLeads();
        }}
      />

      {/* Confirm Deletion Dialog */}
      <ConfirmDialog
        isOpen={isConfirmDeleteOpen}
        onClose={() => {
          if (!deletingLeadRef.current) setIsConfirmDeleteOpen(false);
        }}
        onConfirm={handleDeleteConfirmed}
        title={t('common.delete', 'Delete Lead Record(s)')}
        message={
          leadToDelete
            ? t('leads.confirm_delete_single', 'Are you sure you want to delete this lead? This action cannot be undone.')
            : t('leads.confirm_delete_multiple', `Are you sure you want to delete ${selectedIds.length} selected leads?`, { count: selectedIds.length })
        }
        confirmLabel={t('common.delete', 'Delete')}
        isDestructive={true}
        isLoading={isDeletingLead}
      />
    </div>
  );
};
