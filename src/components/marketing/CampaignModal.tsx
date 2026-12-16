import React, { useEffect, useRef, useState } from 'react';
import { CampaignChannel, CampaignStatus, CustomerSegment } from '../../types';
import { marketingService } from '../../services/marketingService';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';
import { Modal } from '../common/Modal';

interface CampaignModalProps {
  isOpen: boolean;
  onClose: () => void;
  segments: CustomerSegment[];
  initialSegmentId?: string;
  onCreated: () => Promise<void> | void;
}

export const CampaignModal: React.FC<CampaignModalProps> = React.memo(({
  isOpen,
  onClose,
  segments,
  initialSegmentId = '',
  onCreated,
}) => {
  const { showToast } = useToast();
  const [cmpName, setCmpName] = useState('');
  const [cmpChannel, setCmpChannel] = useState<CampaignChannel>('Email');
  const [cmpStatus, setCmpStatus] = useState<CampaignStatus>('Active');
  const [cmpSegmentId, setCmpSegmentId] = useState(initialSegmentId);
  const [cmpBudget, setCmpBudget] = useState('100000');
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setCmpSegmentId(initialSegmentId);
    }
  }, [isOpen, initialSegmentId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = cmpName.trim();
    if (!trimmedName || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    const chosenSeg = segments.find((s) => s.id === cmpSegmentId);
    try {
      const res = await runWithActionProgress(
        'Launching marketing campaign...',
        () =>
          marketingService.createCampaign({
            name: trimmedName,
            channel: cmpChannel,
            status: cmpStatus,
            segmentId: chosenSeg?.id,
            segmentName: chosenSeg?.name,
            budget: Number(cmpBudget || 0),
            audienceCount: chosenSeg?.matchedCount || 100,
            sentCount: cmpStatus === 'Active' ? chosenSeg?.matchedCount || 100 : 0,
            startDate: new Date().toISOString().split('T')[0],
          }),
        `campaign-create-${trimmedName.toLowerCase()}`
      );
      if (res?.success && res.data) {
        showToast(`Created campaign "${res.data.name}"`, 'success');
        setCmpName('');
        onClose();
        await onCreated();
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to create campaign', 'error');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Launch Marketing Campaign"
      subtitle="Target a customer segment and track campaign conversions."
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <input
          type="text"
          required
          value={cmpName}
          onChange={(e) => setCmpName(e.target.value)}
          placeholder="Campaign Name"
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <div className="grid grid-cols-2 gap-3">
          <select
            value={cmpChannel}
            onChange={(e) => setCmpChannel(e.target.value as CampaignChannel)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="Email">Email</option>
            <option value="Webinar">Webinar</option>
            <option value="Event">Event</option>
            <option value="Social">Social</option>
            <option value="Multi-Channel">Multi-Channel</option>
          </select>
          <select
            value={cmpStatus}
            onChange={(e) => setCmpStatus(e.target.value as CampaignStatus)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="Draft">Draft</option>
            <option value="Active">Active</option>
            <option value="Paused">Paused</option>
          </select>
        </div>
        <select
          value={cmpSegmentId}
          onChange={(e) => setCmpSegmentId(e.target.value)}
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="">All CRM Contacts</option>
          {segments.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.matchedCount})
            </option>
          ))}
        </select>
        <input
          type="number"
          min={0}
          value={cmpBudget}
          onChange={(e) => setCmpBudget(e.target.value)}
          placeholder="Budget"
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Creating...' : 'Create Campaign'}
          </button>
        </div>
      </form>
    </Modal>
  );
});
