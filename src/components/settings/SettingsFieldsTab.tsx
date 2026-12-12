import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CustomFieldConfig } from '../../types';

interface SettingsFieldsTabProps {
  customFields: CustomFieldConfig[];
  onAddField: (field: { label: string; type: string; entity: string }) => Promise<void> | void;
  onRemoveField: (fieldId: string) => void;
}

export const SettingsFieldsTab: React.FC<SettingsFieldsTabProps> = ({
  customFields,
  onAddField,
  onRemoveField,
}) => {
  const [newField, setNewField] = useState({
    label: '',
    type: 'Text',
    entity: 'Leads',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newField.label.trim()) return;
    await onAddField(newField);
    setNewField({ label: '', type: 'Text', entity: 'Leads' });
  };

  return (
    <div className="space-y-4 max-w-4xl text-xs">
      <div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Custom CRM Fields Schema
        </h2>
        <p className="text-xs text-slate-500">
          Define custom key-value attributes attached to Leads, Deals, or Companies.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div className="sm:col-span-2">
          <label htmlFor="custom-field-label" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Field Label *
          </label>
          <input
            id="custom-field-label"
            type="text"
            required
            placeholder="e.g. SOC2 Audit Status"
            value={newField.label}
            onChange={(e) => setNewField({ ...newField, label: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label htmlFor="custom-field-entity" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Entity
          </label>
          <select
            id="custom-field-entity"
            value={newField.entity}
            onChange={(e) => setNewField({ ...newField, entity: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="Leads">Leads</option>
            <option value="Deals">Deals</option>
            <option value="Companies">Companies</option>
          </select>
        </div>
        <div className="flex gap-2">
          <select
            aria-label="Custom field type"
            value={newField.type}
            onChange={(e) => setNewField({ ...newField, type: e.target.value })}
            className="flex-1 px-2.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="Text">Text</option>
            <option value="Number">Number</option>
            <option value="Dropdown">Dropdown</option>
            <option value="Currency">Currency</option>
            <option value="Date">Date</option>
            <option value="Phone">Phone</option>
          </select>
          <button
            type="submit"
            className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {customFields.map((cf) => (
          <div
            key={cf.id}
            className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-start justify-between gap-2"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs text-slate-900 dark:text-white">{cf.label}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                  {cf.type}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Entity: <strong className="text-slate-600 dark:text-slate-300">{cf.entity}</strong>
                {cf.key ? ` • Key: ${cf.key}` : ''}
              </p>
            </div>
            <button
              type="button"
              title="Remove custom field"
              aria-label={`Remove custom field ${cf.label}`}
              onClick={() => onRemoveField(cf.id)}
              className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
