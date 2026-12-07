import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { HealthRecord, MonthlySummary } from '../types/health';
import { exportToCsv, exportToExcel } from '../utils/exportData';

interface ExportBarProps {
  records: HealthRecord[];
  monthlySummaries: MonthlySummary[];
  onExportComplete: (message: string) => void;
}

export function ExportBar({ records, monthlySummaries, onExportComplete }: ExportBarProps) {
  const [selectedScope, setSelectedScope] = useState<string>('all');

  const monthOptions = useMemo(() => {
    return [...monthlySummaries].reverse();
  }, [monthlySummaries]);

  const scopedRecords = useMemo(() => {
    if (selectedScope === 'all') return records;
    return records.filter((r) => (r.monthKey || r.recordedAt.slice(0, 7)) === selectedScope);
  }, [records, selectedScope]);

  const scopedMonthly = useMemo(() => {
    if (selectedScope === 'all') return monthlySummaries;
    return monthlySummaries.filter((m) => m.monthKey === selectedScope);
  }, [monthlySummaries, selectedScope]);

  const scopeLabel = selectedScope === 'all' ? '전체' : selectedScope;

  const handleExcel = () => {
    if (scopedRecords.length === 0) {
      onExportComplete('내보낼 건강 기록이 아직 없습니다.');
      return;
    }
    exportToExcel(scopedRecords, scopedMonthly, scopeLabel);
    onExportComplete(`Excel(.xlsx) 파일로 ${scopedRecords.length}건의 기록을 내려받았습니다.`);
  };

  const handleCsv = () => {
    if (scopedRecords.length === 0) {
      onExportComplete('내보낼 건강 기록이 아직 없습니다.');
      return;
    }
    exportToCsv(scopedRecords, scopeLabel);
    onExportComplete(`CSV 파일로 ${scopedRecords.length}건의 기록을 내려받았습니다.`);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-[#EAE4DD] rounded-2xl px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-[#2B2522]">데이터 내보내기</span>
        <span className="text-xs text-[#968B83] tabular-nums">
          선택 범위 {scopedRecords.length}건
        </span>
        {monthOptions.length > 0 && (
          <select
            aria-label="내보낼 기간 선택"
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
            className="text-xs text-[#2B2522] bg-[#FAF8F6] border border-[#EAE4DD] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#DF6E60]"
          >
            <option value="all">전체 기간 ({records.length}건)</option>
            {monthOptions.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                {m.monthKey} ({m.recordCount}건)
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleCsv}
          disabled={scopedRecords.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#2B2522] bg-[#FAF8F6] hover:bg-[#F4EFEA] border border-[#EAE4DD] disabled:opacity-45 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          CSV 다운로드
        </button>
        <button
          type="button"
          onClick={handleExcel}
          disabled={scopedRecords.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#5C9B82] hover:bg-[#4D8870] disabled:opacity-45 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Excel (.xlsx) 다운로드
        </button>
      </div>
    </div>
  );
}
