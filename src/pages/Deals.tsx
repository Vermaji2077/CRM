import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Kanban as KanbanIcon,
  List,
  Download,
} from 'lucide-react';
import {
  dealsService,
  DealDetail,
  LossReason,
} from '../services/dealsService';
import { companiesService } from '../services/companiesService';
import { CRM_DATA_CHANGED_EVENT } from '../services/api';
import { contactsService } from '../services/contactsService';
import { Deal, Company, Contact, DealStage, RevenueIntelligenceReport } from '../types';
import { aiService } from '../services/aiService';
import { useTeamUsers } from '../hooks/useTeamUsers';
import { useDeleteConfirm } from '../hooks/useDeleteConfirm';
import { useDebounce } from '../hooks/useDebounce';
import { useUrlDeepLink } from '../hooks/useUrlDeepLink';
import { useChatbotFormListener } from '../hooks/useChatbotFormListener';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { CustomDateRangeInputs, DateRangeSelect } from '../components/common/DateRangeFilter';
import { Pagination } from '../components/common/Pagination';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { DealWinCelebration } from '../components/deals/DealWinCelebration';
import { DealLossModal } from '../components/deals/DealLossModal';
import { DealFormModal, DealFormValues } from '../components/deals/DealFormModal';
import { DealDetailDrawer } from '../components/deals/DealDetailDrawer';
import { DealsKanbanBoard } from '../components/deals/DealsKanbanBoard';
import { DealPipelineMetricsBar } from '../components/deals/DealPipelineMetricsBar';
import { DealsTableView } from '../components/deals/DealsTableView';
import {
  PIPELINE_STAGES,
  formatINR,
  formatLakhs,
  getClosingCountdown,
  getDaysInStage,
  getWeightedValue,
} from '../components/deals/dealUtils';
import { buildCsvString, triggerCsvDownload } from '../utils/csvExport';

type SortField = 'value' | 'expectedCloseDate' | 'probability';

export const Deals: React.FC = () => {
  const { t, tStage } = useLanguage();
  const { showToast } = useToast();
  const { hasPermission, currentUser, currentOrg } = useAuth();
  const [searchParams] = useSearchParams();
  const canDragDeals = hasPermission('deals.create') || hasPermission('deals.update');

  const initialStage = (searchParams.get('stage') as DealStage) || 'All';
  const initialOwnerId = searchParams.get('ownerId') || 'All';
  const initialSearch = searchParams.get('search') || '';
  const initialView =
    searchParams.get('view') === 'table' || (initialStage !== 'All' && searchParams.get('view') !== 'kanban')
      ? 'table'
      : 'kanban';

  const [deals, setDeals] = useState<Deal[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [intelligence, setIntelligence] = useState<RevenueIntelligenceReport | null>(null);
  const owners = useTeamUsers();
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>(initialView);

  // Filters & sorting
  const [search, setSearch] = useState(initialSearch);
  const debouncedSearch = useDebounce(search, 250);
  const [stageFilter, setStageFilter] = useState<DealStage | 'All'>(initialStage);
  const [ownerFilter, setOwnerFilter] = useState<string>(initialOwnerId);

  useEffect(() => {
    const paramStage = searchParams.get('stage');
    const paramOwnerId = searchParams.get('ownerId');
    const paramSearch = searchParams.get('search');
    const paramView = searchParams.get('view');

    if (paramStage) setStageFilter(paramStage as DealStage);
    if (paramOwnerId) setOwnerFilter(paramOwnerId);
    if (paramSearch !== null) setSearch(paramSearch);
    if (paramView === 'table' || paramView === 'kanban') {
      setViewMode(paramView);
    } else if (paramStage && paramStage !== 'All') {
      setViewMode('table');
    }
  }, [searchParams]);
  const [dateRange, setDateRange] = useState<string>('All');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortField>('value');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals & Drawers
  const [activeDeal, setActiveDeal] = useState<Deal | null>(null);
  const [dealDetail, setDealDetail] = useState<DealDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    deal: Deal | null;
  }>({ isOpen: false, mode: 'create', deal: null });

  const handleChatbotDealOpen = useCallback(() => {
    setFormModalState({ isOpen: true, mode: 'create', deal: null });
  }, []);
  const { chatbotPrefill: chatbotDealPrefill, clearChatbotPrefill: clearChatbotDealPrefill } =
    useChatbotFormListener('deal', handleChatbotDealOpen);

  const [lossModalDeal, setLossModalDeal] = useState<Deal | null>(null);
  const [wonCelebration, setWonCelebration] = useState<{
    name: string;
    companyName: string;
    value: number;
  } | null>(null);

  // Drag & Drop state
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<DealStage | null>(null);

  const requestIdRef = useRef(0);
  const skipNextSelfSyncRef = useRef(false);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setDeals([]);
      setCompanies([]);
      setContacts([]);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  const loadReferenceData = useCallback(async () => {
    try {
      const [compRes, contRes] = await Promise.all([
        companiesService.getCompanies({ pageSize: 100 }),
        contactsService.getContacts({ pageSize: 100 }),
      ]);
      setCompanies(compRes.data || []);
      setContacts(contRes.data || []);
    } catch {
      // Optional dropdown enrichment; form allows custom entry fallback
    }
  }, [currentOrg?.id]);

  const fetchDeals = useCallback(async (opts?: { silent?: boolean }) => {
    const reqId = ++requestIdRef.current;
    const isSilent = Boolean(opts?.silent);
    if (!isSilent) {
      setLoading(true);
    }
    try {
      const res = await dealsService.getDeals({
        search: debouncedSearch,
        stage: stageFilter,
        ownerId: ownerFilter,
        dateRange,
        startDate: dateRange === 'Custom' ? customStartDate : undefined,
        endDate: dateRange === 'Custom' ? customEndDate : undefined,
        sortBy,
        sortOrder,
      });
      if (reqId !== requestIdRef.current) return;
      setDeals(res.data || []);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error(err);
      if (!isSilent) {
        showToast('Failed to load deals pipeline', 'error');
      }
    } finally {
      if (!isSilent && reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, stageFilter, ownerFilter, dateRange, customStartDate, customEndDate, sortBy, sortOrder, currentOrg?.id, showToast]);

  useEffect(() => {
    if (formModalState.isOpen && (companies.length === 0 || contacts.length === 0)) {
      loadReferenceData();
    }
  }, [formModalState.isOpen, companies.length, contacts.length, loadReferenceData]);

  useEffect(() => {
    fetchDeals();
  }, [fetchDeals]);

  useEffect(() => {
    const onDataChanged = () => {
      if (skipNextSelfSyncRef.current) {
        skipNextSelfSyncRef.current = false;
        return;
      }
      void fetchDeals({ silent: true });
    };
    window.addEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
    return () => window.removeEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
  }, [fetchDeals]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, stageFilter, ownerFilter, dateRange, customStartDate, customEndDate, sortBy, sortOrder, currentOrg?.id]);

  // Auto-hide win celebration banner after 5.5s
  useEffect(() => {
    if (!wonCelebration) return;
    const timer = setTimeout(() => setWonCelebration(null), 5500);
    return () => clearTimeout(timer);
  }, [wonCelebration]);

  const openDealDetail = async (deal: Deal) => {
    setActiveDeal(deal);
    setDealDetail(null);
    setIsDetailOpen(true);
    setLoadingDetail(true);
    try {
      const res = await dealsService.getDealById(deal.id);
      setDealDetail(res.data);
    } catch {
      // Fallback already handled via activeDeal
    } finally {
      setLoadingDetail(false);
    }
  };

  useUrlDeepLink({
    currentSearch: search,
    onSearchParam: (val) => {
      setSearch(val);
      setCurrentPage(1);
    },
    onOpenId: async (openId) => {
      try {
        const res = await dealsService.getDealById(openId);
        if (res.success && res.data) {
          if (searchParams.get('edit') === '1' && hasPermission('deals.update')) {
            setFormModalState({ isOpen: true, mode: 'edit', deal: res.data });
          } else {
            setActiveDeal(res.data);
            setDealDetail(res.data);
            setIsDetailOpen(true);
          }
        }
      } catch {
        // Fallback already handled if deal is missing
      }
    },
  });

  useEffect(() => {
    if (searchParams.get('new') === '1' && hasPermission('deals.create')) {
      setFormModalState({ isOpen: true, mode: 'create', deal: null });
    }
  }, [searchParams, hasPermission]);

  useEffect(() => {
    let cancelled = false;
    const loadIntel = () => {
      aiService
        .getRevenueIntelligence()
        .then((res) => {
          if (!cancelled && res.success && res.data) {
            setIntelligence(res.data);
          }
        })
        .catch(() => {});
    };
    loadIntel();
    window.addEventListener(CRM_DATA_CHANGED_EVENT, loadIntel);
    return () => {
      cancelled = true;
      window.removeEventListener(CRM_DATA_CHANGED_EVENT, loadIntel);
    };
  }, [currentOrg?.id]);

  // Real-time revenue velocity metrics
  const pipelineMetrics = useMemo(() => {
    const activeDeals = deals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
    const wonDeals = deals.filter((d) => d.stage === 'Won');
    const lostDeals = deals.filter((d) => d.stage === 'Lost');

    const activeTotal = activeDeals.reduce((sum, d) => sum + (d.value || 0), 0);
    const weightedTotal = activeDeals.reduce((sum, d) => sum + getWeightedValue(d), 0);
    const wonTotal = wonDeals.reduce((sum, d) => sum + (d.value || 0), 0);
    const overdueCount = activeDeals.filter((d) => getClosingCountdown(d).isOverdue).length;

    const closedCount = wonDeals.length + lostDeals.length;
    const winRate = closedCount > 0 ? Math.round((wonDeals.length / closedCount) * 100) : 0;

    return {
      activeCount: activeDeals.length,
      activeTotal,
      weightedTotal,
      wonTotal,
      wonCount: wonDeals.length,
      overdueCount,
      winRate,
      aiAdjustedForecast: intelligence?.forecast.aiAdjustedForecast,
      forecastDeltaPercent: intelligence?.forecast.forecastDeltaPercent,
      slippageCount: intelligence?.slippageAlerts.length,
    };
  }, [deals, intelligence]);

  // Sort deals cleanly on client as well for instant UI consistency
  const sortedDeals = useMemo(() => {
    const copy = [...deals];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'value') {
        cmp = (a.value || 0) - (b.value || 0);
      } else if (sortBy === 'probability') {
        cmp = (a.probability || 0) - (b.probability || 0);
      } else {
        cmp = (a.expectedCloseDate || '').localeCompare(b.expectedCloseDate || '');
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [deals, sortBy, sortOrder]);

  const totalDealPages = Math.max(1, Math.ceil(sortedDeals.length / pageSize));
  const effectiveDealPage = Math.min(currentPage, totalDealPages);
  const paginatedDeals = useMemo(() => {
    const start = (effectiveDealPage - 1) * pageSize;
    return sortedDeals.slice(start, start + pageSize);
  }, [sortedDeals, effectiveDealPage, pageSize]);

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'expectedCloseDate' ? 'asc' : 'desc');
    }
  };

  const applyDealUpdateLocally = (updated: Deal) => {
    setDeals((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    if (activeDeal?.id === updated.id) {
      setActiveDeal(updated);
      setDealDetail((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
    }
  };

  const handleStageTransition = async (deal: Deal, targetStage: DealStage) => {
    if (!canDragDeals || deal.stage === targetStage) return;

    if (targetStage === 'Lost') {
      setLossModalDeal(deal);
      return;
    }

    const optimisticProb =
      PIPELINE_STAGES.find((s) => s.id === targetStage)?.defaultProbability ?? deal.probability;
    applyDealUpdateLocally({
      ...deal,
      stage: targetStage,
      probability: optimisticProb,
      stageUpdatedAt: new Date().toISOString(),
    });

    try {
      skipNextSelfSyncRef.current = true;
      const res = await dealsService.updateDealStage(deal.id, targetStage);
      skipNextSelfSyncRef.current = false;
      applyDealUpdateLocally(res.data);

      if (targetStage === 'Won') {
        setWonCelebration({
          name: res.data.name,
          companyName: res.data.companyName,
          value: res.data.value,
        });
        showToast(`Deal "${res.data.name}" closed WON for ${formatINR(res.data.value)}!`);
      } else {
        showToast(`Deal moved to ${targetStage} (${res.data.probability}%)`);
      }

      if (isDetailOpen && activeDeal?.id === deal.id) {
        const detailRes = await dealsService.getDealById(deal.id);
        setDealDetail(detailRes.data);
      }
    } catch {
      skipNextSelfSyncRef.current = false;
      applyDealUpdateLocally(deal);
      showToast('Failed to update deal stage', 'error');
    }
  };

  const handleConfirmLost = async (dealId: string, reason: LossReason, notes?: string) => {
    if (!canDragDeals) return;
    try {
      skipNextSelfSyncRef.current = true;
      const res = await dealsService.markDealLost(dealId, reason, notes);
      skipNextSelfSyncRef.current = false;
      applyDealUpdateLocally(res.data);
      showToast(`Deal marked Closed Lost (${reason})`);
      if (isDetailOpen && activeDeal?.id === dealId) {
        const detailRes = await dealsService.getDealById(dealId);
        setDealDetail(detailRes.data);
      }
    } catch {
      skipNextSelfSyncRef.current = false;
      showToast('Failed to mark deal as lost', 'error');
    }
  };

  const handleSaveDealForm = async (values: DealFormValues) => {
    if (
      formModalState.mode === 'create'
        ? !hasPermission('deals.create')
        : !hasPermission('deals.update')
    ) {
      return;
    }
    try {
      if (formModalState.mode === 'create') {
        skipNextSelfSyncRef.current = true;
        const res = await dealsService.createDeal(values);
        skipNextSelfSyncRef.current = false;
        showToast('New sales deal created!');
        if (res.data.stage === 'Won') {
          setWonCelebration({
            name: res.data.name,
            companyName: res.data.companyName,
            value: res.data.value,
          });
        }
        await fetchDeals({ silent: true });
      } else if (formModalState.deal) {
        skipNextSelfSyncRef.current = true;
        const prevStage = formModalState.deal.stage;
        const res = await dealsService.updateDeal(formModalState.deal.id, values);
        skipNextSelfSyncRef.current = false;
        applyDealUpdateLocally(res.data);
        showToast('Deal updated successfully');
        if (prevStage !== 'Won' && res.data.stage === 'Won') {
          setWonCelebration({
            name: res.data.name,
            companyName: res.data.companyName,
            value: res.data.value,
          });
        }
        await fetchDeals({ silent: true });
      }
    } catch {
      skipNextSelfSyncRef.current = false;
      showToast(
        formModalState.mode === 'create' ? 'Failed to create deal' : 'Failed to update deal',
        'error'
      );
    }
  };

  const deleteConfirm = useDeleteConfirm<string>(async (id) => {
    try {
      skipNextSelfSyncRef.current = true;
      await dealsService.deleteDeal(id);
      skipNextSelfSyncRef.current = false;
      showToast('Deal deleted from pipeline');
      if (activeDeal?.id === id) setIsDetailOpen(false);
      setDeals((prev) => prev.filter((d) => d.id !== id));
    } catch (err: unknown) {
      skipNextSelfSyncRef.current = false;
      const msg = err instanceof Error && err.message ? err.message : 'Error deleting deal';
      showToast(msg, 'error');
    }
  });

  const handleDropOnColumn = (targetStage: DealStage, transferredDealId?: string) => {
    setDragOverStage(null);
    if (!canDragDeals) {
      setDraggedDealId(null);
      return;
    }
    const dealIdToMove = transferredDealId || draggedDealId;
    if (!dealIdToMove) return;
    const draggedDeal = deals.find((d) => d.id === dealIdToMove);
    setDraggedDealId(null);
    if (draggedDeal) {
      handleStageTransition(draggedDeal, targetStage);
    }
  };

  const handleExportDealsCsv = () => {
    const today = new Date().toISOString().split('T')[0];
    const rows: Array<Array<string | number>> = [
      [
        'Deal Title',
        'Company',
        'Primary Contact',
        'Stage',
        'Value (INR)',
        'Probability (%)',
        'Weighted Value (INR)',
        'Days in Stage',
        'Expected Close Date',
        'Owner',
        'Loss Reason',
      ],
      ...sortedDeals.map((d) => [
        d.name,
        d.companyName,
        d.contactName,
        d.stage,
        d.value,
        d.probability,
        getWeightedValue(d),
        getDaysInStage(d),
        d.expectedCloseDate,
        d.ownerName,
        d.lostReason || '',
      ]),
    ];
    const filename = `InboxSalesCRM_Deals_${today}.csv`;
    triggerCsvDownload(filename, buildCsvString(rows));
    showToast(`Exported ${sortedDeals.length} deals to ${filename}`);
  };

  return (
    <div className="space-y-4">
      <DealWinCelebration wonDeal={wonCelebration} onDismiss={() => setWonCelebration(null)} />

      {/* Top Header */}
      <PageHeader
        title={t('deals.title', 'Sales Pipeline & Revenue Velocity')}
        count={deals.length}
        countLabel="deals"
        subtitle={t('deals.subtitle', 'Drag deals across stages, forecast weighted revenue, and track close dates.')}
        actions={
          <>
            <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 shadow-xs">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`p-1.5 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  viewMode === 'kanban'
                    ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <KanbanIcon className="w-3.5 h-3.5" />
                <span>{t('deals.kanban', 'Kanban')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  viewMode === 'table'
                    ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>{t('deals.list', 'List')}</span>
              </button>
            </div>

            {hasPermission('reports.export') && (
              <button
                type="button"
                onClick={handleExportDealsCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg shadow-xs transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export Deals CSV</span>
              </button>
            )}

            {hasPermission('deals.create') && (
              <button
                id="btn-new-deal"
                type="button"
                onClick={() => setFormModalState({ isOpen: true, mode: 'create', deal: null })}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{t('deals.new_deal', 'New Deal')}</span>
              </button>
            )}
          </>
        }
      />

      {/* Real-time Revenue Velocity Metrics Bar */}
      <DealPipelineMetricsBar metrics={pipelineMetrics} />

      {/* Filter Bar */}
      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchScope="deal"
        searchPlaceholder={t('common.search', 'Search deals, company, contact, or owner...')}
        onRefresh={fetchDeals}
        refreshTitle="Refresh pipeline"
        filters={
          <>
            <select
              aria-label="Filter by deal stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as DealStage | 'All')}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              <option value="All">All Stages</option>
              {PIPELINE_STAGES.map((st) => (
                <option key={st.id} value={st.id}>
                  {tStage(st.id)} ({st.defaultProbability}%)
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by deal owner"
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              <option value="All">All Owners</option>
              {owners.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>

            <DateRangeSelect
              value={dateRange}
              onChange={setDateRange}
              ariaLabel="Filter by close date window"
            />

            {dateRange === 'Custom' && (
              <CustomDateRangeInputs
                startDate={customStartDate}
                endDate={customEndDate}
                onStartChange={setCustomStartDate}
                onEndChange={setCustomEndDate}
                startAriaLabel="Filter deals from close date"
                endAriaLabel="Filter deals to close date"
              />
            )}
          </>
        }
      />

      {loading ? (
        viewMode === 'kanban' ? (
          <LoadingSkeleton count={4} type="cards" />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <LoadingSkeleton count={6} />
          </div>
        )
      ) : viewMode === 'kanban' ? (
        <DealsKanbanBoard
          deals={sortedDeals}
          canUpdate={hasPermission('deals.update')}
          canDrag={canDragDeals}
          canStageMove={canDragDeals}
          draggedDealId={draggedDealId}
          dragOverStage={dragOverStage}
          onSetDraggedDealId={setDraggedDealId}
          onSetDragOverStage={setDragOverStage}
          onDropOnColumn={handleDropOnColumn}
          onOpenDealDetail={openDealDetail}
          onEditDeal={(deal) => setFormModalState({ isOpen: true, mode: 'edit', deal })}
          onStageTransition={handleStageTransition}
        />
      ) : (
        <DealsTableView
          deals={paginatedDeals}
          canUpdate={hasPermission('deals.update')}
          canDelete={hasPermission('deals.delete')}
          onToggleSort={toggleSort}
          onOpenDealDetail={openDealDetail}
          onEditDeal={(deal) => setFormModalState({ isOpen: true, mode: 'edit', deal })}
          onDeleteDeal={(dealId) => {
            deleteConfirm.requestDelete(dealId);
          }}
          footer={
            <Pagination
              currentPage={effectiveDealPage}
              totalItems={sortedDeals.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          }
        />
      )}

      {/* Deal Detail Drawer */}
      <DealDetailDrawer
        deal={activeDeal}
        detail={dealDetail}
        dealInsight={
          activeDeal
            ? intelligence?.dealInsights.find((di) => di.dealId === activeDeal.id) || null
            : null
        }
        loadingDetail={loadingDetail}
        isOpen={isDetailOpen}
        canUpdate={hasPermission('deals.update')}
        canStageMove={canDragDeals}
        canDelete={hasPermission('deals.delete')}
        onClose={() => setIsDetailOpen(false)}
        onStageSelect={handleStageTransition}
        onEdit={(deal) => {
          setIsDetailOpen(false);
          setFormModalState({ isOpen: true, mode: 'edit', deal });
        }}
        onDelete={(dealId) => {
          deleteConfirm.requestDelete(dealId);
        }}
      />

      {/* New / Edit Deal Modal */}
      <DealFormModal
        isOpen={formModalState.isOpen}
        mode={formModalState.mode}
        initialDeal={formModalState.deal}
        companies={companies}
        contacts={contacts}
        owners={owners}
        defaultOwner={currentUser}
        chatbotPrefill={chatbotDealPrefill}
        onClose={() => {
          setFormModalState({ isOpen: false, mode: 'create', deal: null });
          clearChatbotDealPrefill();
        }}
        onSubmit={handleSaveDealForm}
      />

      {/* Loss Reason Modal */}
      <DealLossModal
        deal={lossModalDeal}
        isOpen={Boolean(lossModalDeal)}
        onClose={() => setLossModalDeal(null)}
        onConfirmLost={handleConfirmLost}
      />

      <ConfirmDialog
        isOpen={deleteConfirm.isOpen}
        onClose={deleteConfirm.close}
        onConfirm={deleteConfirm.confirm}
        title={t('common.delete', 'Delete Opportunity')}
        message={t(
          'deals.confirm_delete',
          'Are you sure you want to permanently delete this deal from the sales pipeline?'
        )}
        confirmLabel={t('common.delete', 'Delete')}
        isDestructive={true}
        isLoading={deleteConfirm.isConfirming}
      />
    </div>
  );
};
