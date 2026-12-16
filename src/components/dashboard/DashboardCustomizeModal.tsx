import React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { DashboardWidgetConfig } from '../../types';
import { Modal } from '../common/Modal';

interface DashboardCustomizeModalProps {
  isOpen: boolean;
  onClose: () => void;
  widgets: DashboardWidgetConfig[];
  defaultWidgets: DashboardWidgetConfig[];
  onSaveWidgets: (next: DashboardWidgetConfig[]) => void;
}

export const DashboardCustomizeModal: React.FC<DashboardCustomizeModalProps> = React.memo(({
  isOpen,
  onClose,
  widgets,
  defaultWidgets,
  onSaveWidgets,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    title="Customize Dashboard Layout"
    subtitle="Show, hide, or reorder dashboard widgets for your workspace."
  >
    <div className="space-y-2.5 text-xs">
      {widgets.map((widget, idx) => (
        <div
          key={widget.id}
          className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40"
        >
          <label className="flex items-center gap-2.5 font-semibold text-slate-900 dark:text-white cursor-pointer">
            <input
              type="checkbox"
              checked={widget.visible}
              onChange={() =>
                onSaveWidgets(
                  widgets.map((w) => (w.id === widget.id ? { ...w, visible: !w.visible } : w))
                )
              }
            />
            <span>{widget.label}</span>
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => {
                const next = [...widgets];
                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                onSaveWidgets(next);
              }}
              aria-label={`Move ${widget.label} up`}
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={idx === widgets.length - 1}
              onClick={() => {
                const next = [...widgets];
                [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                onSaveWidgets(next);
              }}
              aria-label={`Move ${widget.label} down`}
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
      <div className="flex justify-between pt-2">
        <button
          type="button"
          onClick={() => onSaveWidgets(defaultWidgets)}
          className="text-blue-600 hover:underline font-semibold cursor-pointer"
        >
          Reset Default Layout
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  </Modal>
));
