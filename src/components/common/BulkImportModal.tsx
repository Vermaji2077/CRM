import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Modal } from './Modal';
import { enterpriseService } from '../../services/enterpriseService';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';

interface BulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  entity: 'Lead' | 'Contact' | 'Company';
  onImported: () => void;
}

function splitCsvRow(row: string, delimiter: string): string[] {
  if (delimiter === '\t') {
    return row.split('\t').map((cell) => cell.trim().replace(/^"|"$/g, ''));
  }
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseDelimitedText(text: string): Array<Record<string, string>> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const delimiter = lines[0].includes('\t') ? '\t' : ',';

  const headers = splitCsvRow(lines[0], delimiter).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  return lines.slice(1).map((line) => {
    const vals = splitCsvRow(line, delimiter);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      const val = vals[idx] || '';
      if (h === 'name' || h === 'fullname' || h === 'company') obj.name = val;
      else if (h === 'email' || h === 'workemail') obj.email = val;
      else if (h === 'phone' || h === 'mobile') obj.phone = val;
      else if (h === 'companyname' || h === 'organization') obj.companyName = val;
      else if (h === 'industry') obj.industry = val;
      else if (h === 'source') obj.source = val;
      else if (h === 'status') obj.status = val;
      else if (h === 'jobtitle' || h === 'title') obj.jobTitle = val;
      else if (h === 'estimatedvalue' || h === 'value') obj.estimatedValue = val;
      else obj[h] = val;
    });
    return obj;
  });
}

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  isOpen,
  onClose,
  entity,
  onImported,
}) => {
  const { showToast } = useToast();
  const [parsedRows, setParsedRows] = useState<Array<Record<string, string>>>([]);
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const importLockRef = useRef(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const rows = parseDelimitedText(text);
    setParsedRows(rows);
    if (rows.length === 0) {
      showToast('No data rows detected. Ensure header + at least 1 row in CSV/TSV.', 'error');
    }
  };

  const handleImport = async () => {
    if (importLockRef.current || parsedRows.length === 0) return;
    importLockRef.current = true;
    setImporting(true);
    try {
      const res = await runWithActionProgress(
        `Importing ${parsedRows.length} ${entity.toLowerCase()} record(s)...`,
        () => enterpriseService.bulkImport(entity, parsedRows),
        `bulk-import-${entity}-${parsedRows.length}-${fileName}`
      );
      if (res?.success && res.data) {
        showToast(
          `Imported ${res.data.importedCount} ${entity}(s)${
            res.data.skippedCount ? ` (${res.data.skippedCount} skipped)` : ''
          }`,
          'success'
        );
        setParsedRows([]);
        setFileName('');
        onImported();
        onClose();
      }
    } catch (err: any) {
      showToast(err?.message || 'Bulk import failed', 'error');
    } finally {
      importLockRef.current = false;
      setImporting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Bulk Import ${entity}s (CSV / Excel TSV)`}
      subtitle="Upload a CSV or Excel-exported spreadsheet with columns like name, email, phone, companyName."
    >
      <div className="space-y-4 text-xs">
        <label className="flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 cursor-pointer bg-slate-50 dark:bg-slate-800/40">
          <Upload className="w-6 h-6 text-blue-500 mb-2" />
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {fileName || 'Choose CSV / TSV file'}
          </span>
          <input
            type="file"
            accept=".csv,.tsv,.txt"
            className="hidden"
            onChange={handleFileChange}
          />
        </label>

        {parsedRows.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
            <div className="font-bold text-slate-900 dark:text-white">
              Ready to import {parsedRows.length} row(s)
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              Preview #1: {JSON.stringify(parsedRows[0])}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || parsedRows.length === 0}
            onClick={handleImport}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
          >
            {importing ? 'Importing...' : `Import ${parsedRows.length || ''} Records`}
          </button>
        </div>
      </div>
    </Modal>
  );
};
