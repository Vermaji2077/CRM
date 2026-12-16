import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Filter, Megaphone, Plus, Target, Users } from 'lucide-react';
import { CustomerSegment, MarketingCampaign } from '../types';
import { marketingService } from '../services/marketingService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { runWithActionProgress } from '../utils/actionProgress';
import { PageHeader } from '../components/common/PageHeader';
import { KpiCard } from '../components/common/KpiCard';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { CampaignsGrid } from '../components/marketing/CampaignsGrid';
import { SegmentsGrid } from '../components/marketing/SegmentsGrid';
import { SegmentModal } from '../components/marketing/SegmentModal';
import { CampaignModal } from '../components/marketing/CampaignModal';

export const Marketing: React.FC = () => {
  const { hasPermission, role } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'campaigns' | 'segments'>(() =>
    searchParams.get('tab') === 'segments' ? 'segments' : 'campaigns'
  );
  const [segments, setSegments] = useState<CustomerSegment[]>([]);
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [loading, setLoading] = useState(true);

  const [expandedSegmentId, setExpandedSegmentId] = useState<string | null>(null);
  const [highlightedCampaignId, setHighlightedCampaignId] = useState<string | null>(null);
  const [isSegModalOpen, setIsSegModalOpen] = useState(false);
  const [isCmpModalOpen, setIsCmpModalOpen] = useState(false);
  const [presetSegmentId, setPresetSegmentId] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyLockRef = useRef<Set<string>>(new Set());

  const canManageSegments = hasPermission('segments.manage');
  const canCreateCampaign = hasPermission('campaigns.create');
  const canUpdateCampaign = hasPermission('campaigns.update');
  const canDeleteCampaign = hasPermission('campaigns.delete');
  const canDeleteSegment = canDeleteCampaign || role === 'Manager';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [segRes, cmpRes] = await Promise.all([
        marketingService.getSegments(),
        marketingService.getCampaigns(),
      ]);
      if (segRes.success && Array.isArray(segRes.data)) setSegments(segRes.data);
      if (cmpRes.success && Array.isArray(cmpRes.data)) setCampaigns(cmpRes.data);
    } catch {
      showToast('Failed to load marketing data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    const openId = searchParams.get('open');
    const paramSearch = searchParams.get('search');
    if (paramTab === 'segments') setTab('segments');
    else if (paramTab === 'campaigns') setTab('campaigns');

    const hasLoaded = segments.length > 0 || campaigns.length > 0;
    if (openId && hasLoaded) {
      if (segments.some((s) => s.id === openId)) {
        setTab('segments');
        setExpandedSegmentId(openId);
      } else if (campaigns.some((c) => c.id === openId)) {
        setTab('campaigns');
        setHighlightedCampaignId(openId);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    } else if (paramSearch && hasLoaded) {
      const needle = paramSearch.toLowerCase();
      const matchedCmp = campaigns.find((c) => c.name.toLowerCase().includes(needle));
      const matchedSeg = segments.find((s) => s.name.toLowerCase().includes(needle));
      if (matchedCmp) {
        setTab('campaigns');
        setHighlightedCampaignId(matchedCmp.id);
      } else if (matchedSeg) {
        setTab('segments');
        setExpandedSegmentId(matchedSeg.id);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('search');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, segments, campaigns]);

  const handleSelectSegmentFromCampaign = useCallback((segmentId: string) => {
    setTab('segments');
    setExpandedSegmentId(segmentId);
  }, []);

  const handleToggleCampaignStatus = useCallback(
    async (c: MarketingCampaign) => {
      const key = `campaign-status-${c.id}`;
      if (busyLockRef.current.has(key)) return;
      busyLockRef.current.add(key);
      setBusyId(c.id);
      try {
        const next = c.status === 'Active' ? 'Paused' : 'Active';
        await runWithActionProgress(
          `${next === 'Active' ? 'Activating' : 'Pausing'} "${c.name}"...`,
          async () => {
            await marketingService.updateCampaign(c.id, { status: next });
            await loadData();
          },
          key
        );
      } finally {
        busyLockRef.current.delete(key);
        setBusyId(null);
      }
    },
    [loadData]
  );

  const handleDeleteCampaign = useCallback(
    async (id: string) => {
      const key = `campaign-delete-${id}`;
      if (busyLockRef.current.has(key)) return;
      busyLockRef.current.add(key);
      setBusyId(id);
      try {
        await runWithActionProgress(
          'Deleting marketing campaign...',
          async () => {
            await marketingService.deleteCampaign(id);
            showToast('Campaign deleted', 'info');
            await loadData();
          },
          key
        );
      } finally {
        busyLockRef.current.delete(key);
        setBusyId(null);
      }
    },
    [loadData, showToast]
  );

  const handleDeleteSegment = useCallback(
    async (id: string) => {
      const key = `segment-delete-${id}`;
      if (busyLockRef.current.has(key)) return;
      busyLockRef.current.add(key);
      setBusyId(id);
      try {
        await runWithActionProgress(
          'Deleting customer segment...',
          async () => {
            await marketingService.deleteSegment(id);
            showToast('Segment removed', 'info');
            await loadData();
          },
          key
        );
      } finally {
        busyLockRef.current.delete(key);
        setBusyId(null);
      }
    },
    [loadData, showToast]
  );

  const handleToggleExpandSegment = useCallback((segmentId: string) => {
    setExpandedSegmentId((prev) => (prev === segmentId ? null : segmentId));
  }, []);

  const handleLaunchCampaignForSegment = useCallback((segmentId: string) => {
    setPresetSegmentId(segmentId);
    setIsCmpModalOpen(true);
  }, []);

  const totalAudience = segments.reduce((s, x) => s + (x.matchedCount || 0), 0);
  const totalConversions = campaigns.reduce((s, c) => s + (c.conversionCount || 0), 0);
  const activeCampaigns = campaigns.filter((c) => c.status === 'Active').length;

  return (
    <div className="space-y-6 w-full min-w-0">
      <PageHeader
        title="Marketing & Customer Segmentation"
        subtitle="Build dynamic customer segments and track multi-channel marketing campaigns."
        badge="Growth Ops"
        actions={
          <div className="flex items-center gap-2">
            {canManageSegments && (
              <button
                type="button"
                onClick={() => setIsSegModalOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Filter className="w-4 h-4 text-blue-500" />
                <span>New Segment</span>
              </button>
            )}
            {canCreateCampaign && (
              <button
                type="button"
                onClick={() => {
                  setPresetSegmentId('');
                  setIsCmpModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Campaign</span>
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Saved Segments"
          value={String(segments.length)}
          icon={Filter}
          iconBg="bg-blue-50 dark:bg-blue-950/50"
          iconColor="text-blue-600 dark:text-blue-400"
          onClick={() => setTab('segments')}
        />
        <KpiCard
          title="Segmented Audience"
          value={String(totalAudience)}
          icon={Users}
          iconBg="bg-purple-50 dark:bg-purple-950/50"
          iconColor="text-purple-600 dark:text-purple-400"
          onClick={() => setTab('segments')}
        />
        <KpiCard
          title="Active Campaigns"
          value={String(activeCampaigns)}
          icon={Megaphone}
          iconBg="bg-amber-50 dark:bg-amber-950/50"
          iconColor="text-amber-600 dark:text-amber-400"
          onClick={() => setTab('campaigns')}
        />
        <KpiCard
          title="Conversions"
          value={String(totalConversions)}
          icon={Target}
          iconBg="bg-emerald-50 dark:bg-emerald-950/50"
          iconColor="text-emerald-600 dark:text-emerald-400"
          onClick={() => navigate('/reports')}
        />
      </div>

      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setTab('campaigns')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
            tab === 'campaigns'
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Campaigns ({campaigns.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('segments')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
            tab === 'segments'
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Customer Segments ({segments.length})
        </button>
      </div>

      {loading ? (
        <LoadingSkeleton count={4} />
      ) : tab === 'campaigns' ? (
        <CampaignsGrid
          campaigns={campaigns}
          highlightedId={highlightedCampaignId}
          busyId={busyId}
          canUpdate={canUpdateCampaign}
          canDelete={canDeleteCampaign}
          onSelectSegment={handleSelectSegmentFromCampaign}
          onToggleStatus={handleToggleCampaignStatus}
          onDelete={handleDeleteCampaign}
        />
      ) : (
        <SegmentsGrid
          segments={segments}
          expandedSegmentId={expandedSegmentId}
          busyId={busyId}
          onToggleExpand={handleToggleExpandSegment}
          canCreateCampaign={canCreateCampaign}
          canDeleteSegment={canDeleteSegment}
          onLaunchCampaignForSegment={handleLaunchCampaignForSegment}
          onDeleteSegment={handleDeleteSegment}
        />
      )}

      <SegmentModal
        isOpen={isSegModalOpen}
        onClose={() => setIsSegModalOpen(false)}
        onCreated={loadData}
      />

      <CampaignModal
        isOpen={isCmpModalOpen}
        onClose={() => setIsCmpModalOpen(false)}
        segments={segments}
        initialSegmentId={presetSegmentId}
        onCreated={loadData}
      />
    </div>
  );
};
