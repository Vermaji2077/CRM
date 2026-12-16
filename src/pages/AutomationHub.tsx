import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Key, Plus, Workflow } from 'lucide-react';
import { ApiKeyRecord, WebhookEndpoint, WorkflowRule } from '../types';
import { enterpriseService } from '../services/enterpriseService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { runWithActionProgress } from '../utils/actionProgress';
import { PageHeader } from '../components/common/PageHeader';
import { WorkflowsPanel } from '../components/automation/WorkflowsPanel';
import { WorkflowModal } from '../components/automation/WorkflowModal';
import { ApiIntegrationsPanel } from '../components/automation/ApiIntegrationsPanel';

export const AutomationHub: React.FC = () => {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'workflows' | 'api'>(() =>
    searchParams.get('tab') === 'api' ? 'api' : 'workflows'
  );
  const [workflows, setWorkflows] = useState<WorkflowRule[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [highlightedWfId, setHighlightedWfId] = useState<string | null>(null);
  const [isWfOpen, setIsWfOpen] = useState(false);
  const [busyWfId, setBusyWfId] = useState<string | null>(null);
  const wfLockRef = useRef<Set<string>>(new Set());

  const canManageWorkflows = hasPermission('workflows.manage');
  const canManageIntegrations = hasPermission('integrations.manage');

  const loadAll = useCallback(async () => {
    try {
      if (canManageWorkflows) {
        const wfRes = await enterpriseService.getWorkflows();
        if (wfRes.success && Array.isArray(wfRes.data)) setWorkflows(wfRes.data);
      }
      if (canManageIntegrations) {
        const [kRes, wRes] = await Promise.all([
          enterpriseService.getApiKeys(),
          enterpriseService.getWebhooks(),
        ]);
        if (kRes.success && Array.isArray(kRes.data)) setApiKeys(kRes.data);
        if (wRes.success && Array.isArray(wRes.data)) setWebhooks(wRes.data);
      }
    } catch {
      // Ignore unauthorized sections
    }
  }, [canManageWorkflows, canManageIntegrations]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    const openId = searchParams.get('open');
    const paramSearch = searchParams.get('search');
    if (paramTab === 'api' && canManageIntegrations) setTab('api');
    else if (paramTab === 'workflows') setTab('workflows');

    if (openId) {
      setTab('workflows');
      setHighlightedWfId(openId);
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    } else if (paramSearch && workflows.length > 0) {
      const needle = paramSearch.toLowerCase();
      const matched = workflows.find(
        (wf) =>
          wf.name.toLowerCase().includes(needle) ||
          wf.trigger.toLowerCase().includes(needle) ||
          wf.description.toLowerCase().includes(needle)
      );
      if (matched) {
        setTab('workflows');
        setHighlightedWfId(matched.id);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('search');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, canManageIntegrations, workflows]);

  const handleToggleWorkflow = useCallback(
    async (wf: WorkflowRule) => {
      const key = `wf-toggle-${wf.id}`;
      if (wfLockRef.current.has(key)) return;
      wfLockRef.current.add(key);
      setBusyWfId(wf.id);
      try {
        await runWithActionProgress(
          `${wf.enabled ? 'Pausing' : 'Enabling'} workflow "${wf.name}"...`,
          async () => {
            await enterpriseService.updateWorkflow(wf.id, { enabled: !wf.enabled });
            await loadAll();
          },
          key
        );
      } finally {
        wfLockRef.current.delete(key);
        setBusyWfId(null);
      }
    },
    [loadAll]
  );

  const handleExecuteWorkflow = useCallback(
    async (wf: WorkflowRule) => {
      const key = `wf-exec-${wf.id}`;
      if (wfLockRef.current.has(key)) return;
      wfLockRef.current.add(key);
      setBusyWfId(wf.id);
      try {
        await runWithActionProgress(
          `Running workflow "${wf.name}"...`,
          async () => {
            await enterpriseService.executeWorkflow(wf.id);
            showToast(`Executed "${wf.name}"`, 'success');
            await loadAll();
          },
          key
        );
      } finally {
        wfLockRef.current.delete(key);
        setBusyWfId(null);
      }
    },
    [loadAll, showToast]
  );

  const handleDeleteWorkflow = useCallback(
    async (id: string) => {
      const key = `wf-delete-${id}`;
      if (wfLockRef.current.has(key)) return;
      wfLockRef.current.add(key);
      setBusyWfId(id);
      try {
        await runWithActionProgress(
          'Deleting workflow rule...',
          async () => {
            await enterpriseService.deleteWorkflow(id);
            await loadAll();
          },
          key
        );
      } finally {
        wfLockRef.current.delete(key);
        setBusyWfId(null);
      }
    },
    [loadAll]
  );

  return (
    <div className="space-y-6 w-full min-w-0">
      <PageHeader
        title="Workflow Automation & API Hub"
        subtitle="Configure event-driven CRM workflows, scoped REST API keys, and outbound webhooks."
        badge="Enterprise Ops"
        actions={
          canManageWorkflows ? (
            <button
              type="button"
              onClick={() => setIsWfOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Workflow Rule</span>
            </button>
          ) : null
        }
      />

      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setTab('workflows')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'workflows' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Workflow className="w-4 h-4" />
          <span>Workflow Rules ({workflows.length})</span>
        </button>
        {canManageIntegrations && (
          <button
            type="button"
            onClick={() => setTab('api')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'api' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Key className="w-4 h-4" />
            <span>API Keys &amp; Webhooks</span>
          </button>
        )}
      </div>

      {tab === 'workflows' ? (
        <WorkflowsPanel
          workflows={workflows}
          highlightedId={highlightedWfId}
          busyId={busyWfId}
          onToggle={handleToggleWorkflow}
          onExecute={handleExecuteWorkflow}
          onDelete={handleDeleteWorkflow}
        />
      ) : (
        <ApiIntegrationsPanel apiKeys={apiKeys} webhooks={webhooks} onRefresh={loadAll} />
      )}

      <WorkflowModal
        isOpen={isWfOpen}
        onClose={() => setIsWfOpen(false)}
        onCreated={loadAll}
      />
    </div>
  );
};
