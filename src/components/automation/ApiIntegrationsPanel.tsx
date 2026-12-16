import React, { useRef, useState } from 'react';
import { Copy, Key, Trash2, Webhook } from 'lucide-react';
import { ApiKeyRecord, WebhookEndpoint } from '../../types';
import { enterpriseService } from '../../services/enterpriseService';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';

interface ApiIntegrationsPanelProps {
  apiKeys: ApiKeyRecord[];
  webhooks: WebhookEndpoint[];
  onRefresh: () => Promise<void> | void;
}

export const ApiIntegrationsPanel: React.FC<ApiIntegrationsPanelProps> = React.memo(({
  apiKeys,
  webhooks,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState('');
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const lockRef = useRef<Set<string>>(new Set());

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newKeyName.trim();
    if (!trimmedName || lockRef.current.has('create-key')) return;
    lockRef.current.add('create-key');
    setBusyKey('create-key');
    try {
      const res = await runWithActionProgress(
        'Generating REST API key...',
        () =>
          enterpriseService.createApiKey({
            name: trimmedName,
            scopes: ['leads:read', 'deals:read', 'tickets:read'],
          }),
        `apikey-create-${trimmedName.toLowerCase()}`
      );
      if (res?.success && res.data) {
        setRevealedKey(res.data.rawKey || null);
        setNewKeyName('');
        showToast('API Key created — copy it now', 'success');
        await onRefresh();
      }
    } finally {
      lockRef.current.delete('create-key');
      setBusyKey(null);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = whName.trim();
    const trimmedUrl = whUrl.trim();
    if (!trimmedName || !trimmedUrl || lockRef.current.has('create-wh')) return;
    lockRef.current.add('create-wh');
    setBusyKey('create-wh');
    try {
      const res = await runWithActionProgress(
        'Registering webhook endpoint...',
        () =>
          enterpriseService.createWebhook({
            name: trimmedName,
            url: trimmedUrl,
            events: ['lead.created', 'deal.stage_changed', 'ticket.sla_breached'],
          }),
        `webhook-create-${trimmedUrl.toLowerCase()}`
      );
      if (res?.success) {
        setWhName('');
        setWhUrl('');
        showToast('Webhook endpoint registered', 'success');
        await onRefresh();
      }
    } finally {
      lockRef.current.delete('create-wh');
      setBusyKey(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
      {/* API Keys */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Key className="w-4 h-4 text-blue-500" />
          <span>REST API Keys</span>
        </h3>
        <form onSubmit={handleCreateApiKey} className="flex gap-2">
          <input
            type="text"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Key label (e.g., ERP Sync Production)"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={busyKey === 'create-key'}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
          >
            {busyKey === 'create-key' ? 'Generating...' : 'Generate'}
          </button>
        </form>
        {revealedKey && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2">
            <code className="font-mono text-[11px] break-all">{revealedKey}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(revealedKey);
                showToast('Copied API key', 'success');
              }}
              className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="space-y-2">
          {apiKeys.map((k) => (
            <div
              key={k.id}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between"
            >
              <div>
                <div className="font-bold text-slate-900 dark:text-white">{k.name}</div>
                <div className="font-mono text-[11px] text-slate-500">{k.prefix}</div>
              </div>
              <button
                type="button"
                disabled={busyKey === `revoke-${k.id}`}
                onClick={async () => {
                  const key = `revoke-${k.id}`;
                  if (lockRef.current.has(key)) return;
                  lockRef.current.add(key);
                  setBusyKey(key);
                  try {
                    await runWithActionProgress(
                      `Revoking API key "${k.name}"...`,
                      async () => {
                        await enterpriseService.revokeApiKey(k.id);
                        showToast('API key revoked', 'info');
                        await onRefresh();
                      },
                      key
                    );
                  } finally {
                    lockRef.current.delete(key);
                    setBusyKey(null);
                  }
                }}
                className="text-rose-600 hover:underline inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Revoke</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Webhooks */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Webhook className="w-4 h-4 text-purple-500" />
          <span>Outbound Webhooks</span>
        </h3>
        <form onSubmit={handleCreateWebhook} className="space-y-2">
          <input
            type="text"
            value={whName}
            onChange={(e) => setWhName(e.target.value)}
            placeholder="Endpoint name"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
          <div className="flex gap-2">
            <input
              type="url"
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              placeholder="https://example.com/webhooks/crm"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={busyKey === 'create-wh'}
              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
            >
              {busyKey === 'create-wh' ? 'Adding...' : 'Add'}
            </button>
          </div>
        </form>
        <div className="space-y-2">
          {webhooks.map((wh) => (
            <div
              key={wh.id}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white">{wh.name}</span>
                <span className="text-[11px] text-emerald-600">{wh.lastDeliveryStatus || 'Pending'}</span>
              </div>
              <div className="font-mono text-[11px] text-slate-500 truncate">{wh.url}</div>
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  disabled={busyKey === `test-wh-${wh.id}`}
                  onClick={async () => {
                    const key = `test-wh-${wh.id}`;
                    if (lockRef.current.has(key)) return;
                    lockRef.current.add(key);
                    setBusyKey(key);
                    try {
                      await runWithActionProgress(
                        `Sending test ping to "${wh.name}"...`,
                        async () => {
                          await enterpriseService.testWebhook(wh.id);
                          showToast('Webhook ping succeeded', 'success');
                          await onRefresh();
                        },
                        key
                      );
                    } finally {
                      lockRef.current.delete(key);
                      setBusyKey(null);
                    }
                  }}
                  className="text-blue-600 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  Test Ping
                </button>
                <button
                  type="button"
                  disabled={busyKey === `del-wh-${wh.id}`}
                  onClick={async () => {
                    const key = `del-wh-${wh.id}`;
                    if (lockRef.current.has(key)) return;
                    lockRef.current.add(key);
                    setBusyKey(key);
                    try {
                      await runWithActionProgress(
                        `Removing webhook "${wh.name}"...`,
                        async () => {
                          await enterpriseService.deleteWebhook(wh.id);
                          await onRefresh();
                        },
                        key
                      );
                    } finally {
                      lockRef.current.delete(key);
                      setBusyKey(null);
                    }
                  }}
                  className="text-rose-600 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
