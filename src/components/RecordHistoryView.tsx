import { useMemo, useState } from 'react';
import { Pencil, Search, Trash2, X } from 'lucide-react';
import {
  ALLOWED_CATEGORIES,
  CATEGORY_META,
  type BloodSugarContext,
  type ConditionRating,
  type HealthCategory,
  type HealthRecord,
  type HealthRecordDraft,
  type MonthlySummary,
} from '../types/health';
import { formatShortDateTime } from '../utils/healthStats';
import { ExportBar } from './ExportBar';

interface RecordHistoryViewProps {
  records: HealthRecord[];
  monthlySummaries: MonthlySummary[];
  onUpdateRecord: (recordId: string, draft: HealthRecordDraft) => Promise<void>;
  onDeleteRecord: (recordId: string) => Promise<void>;
  onExportComplete: (message: string) => void;
}

const CONDITION_LABEL: Record<string, string> = {
  good: '좋음',
  normal: '보통',
  tired: '피곤',
  bad: '안좋음',
};

const SOURCE_LABEL: Record<string, string> = {
  voice: '음성',
  text: '문장',
  manual: '직접입력',
};

export function RecordHistoryView({
  records,
  monthlySummaries,
  onUpdateRecord,
  onDeleteRecord,
  onExportComplete,
}: RecordHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<HealthCategory | 'all'>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [editing, setEditing] = useState<{ id: string; draft: HealthRecordDraft } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (categoryFilter !== 'all' && !r.categories.includes(categoryFilter)) return false;
      if (monthFilter !== 'all' && (r.monthKey || r.recordedAt.slice(0, 7)) !== monthFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        r.recordedAt,
        r.transcript,
        r.exerciseType,
        r.medicationNote,
        r.conditionNote,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, search, categoryFilter, monthFilter]);

  const parseNumInput = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    try {
      await onUpdateRecord(editing.id, editing.draft);
      setEditing(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    await onDeleteRecord(id);
    setDeletingId(null);
  };

  return (
    <div className="space-y-6">
      <ExportBar
        records={records}
        monthlySummaries={monthlySummaries}
        onExportComplete={onExportComplete}
      />

      {/* Search & Filter Controls */}
      <div className="bg-white border border-[#EAE4DD] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#968B83] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="날짜, 음성 원문, 운동명, 복약·컨디션 메모 검색..."
              className="w-full bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#DF6E60] focus:bg-white rounded-xl pl-10 pr-4 py-2 text-sm text-[#2B2522] placeholder:text-[#968B83] focus:outline-none"
            />
          </div>

          <select
            aria-label="월별 필터"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="text-xs text-[#2B2522] bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#DF6E60]"
          >
            <option value="all">전체 월</option>
            {[...monthlySummaries].reverse().map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                {m.monthKey} ({m.recordCount}건)
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              categoryFilter === 'all'
                ? 'bg-[#2B2522] text-white'
                : 'bg-[#FAF8F6] text-[#6D645E] hover:text-[#2B2522]'
            }`}
          >
            전체 ({records.length})
          </button>
          {ALLOWED_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#2B2522] text-white'
                  : 'bg-[#FAF8F6] text-[#6D645E] hover:text-[#2B2522]'
              }`}
            >
              {CATEGORY_META[cat].label}
            </button>
          ))}
        </div>
      </div>

      {/* Record List */}
      <div className="bg-white border border-[#EAE4DD] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EAE4DD] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#2B2522]">기록 내역</h2>
          <span className="text-xs text-[#968B83] tabular-nums">표시 {filtered.length}건</span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#968B83]">
            조건에 맞는 건강 기록이 없습니다.
          </div>
        ) : (
          <div className="divide-y divide-[#F0EAE3]">
            {filtered.map((r) => (
              <div
                key={r.id}
                className="px-6 py-4 hover:bg-[#FAF8F6]/70 transition-colors flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6D645E]">
                    <span className="font-mono font-medium text-[#2B2522] tabular-nums">
                      {formatShortDateTime(r.recordedAt)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{SOURCE_LABEL[r.inputSource] ?? r.inputSource}</span>
                    <span aria-hidden="true">·</span>
                    <span>{r.categories.map((c) => CATEGORY_META[c]?.label ?? c).join(', ')}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          id: r.id,
                          draft: {
                            recordedAt: r.recordedAt,
                            inputSource: r.inputSource,
                            transcript: r.transcript,
                            weightKg: r.weightKg,
                            systolic: r.systolic,
                            diastolic: r.diastolic,
                            bloodSugar: r.bloodSugar,
                            bloodSugarContext: r.bloodSugarContext,
                            heartRate: r.heartRate,
                            sleepHours: r.sleepHours,
                            exerciseType: r.exerciseType,
                            exerciseMinutes: r.exerciseMinutes,
                            medicationTaken: r.medicationTaken,
                            medicationNote: r.medicationNote,
                            conditionRating: r.conditionRating,
                            conditionNote: r.conditionNote,
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs text-[#6D645E] hover:text-[#2B2522] px-2.5 py-1 rounded-lg hover:bg-[#F4EFEA] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      수정
                    </button>

                    {deletingId === r.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(r.id)}
                          className="text-xs font-medium text-white bg-[#B84339] hover:bg-[#9D372E] px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          삭제 확인
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingId(null)}
                          className="text-xs text-[#6D645E] px-2 py-1 cursor-pointer whitespace-nowrap"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeletingId(r.id)}
                        className="inline-flex items-center gap-1 text-xs text-[#968B83] hover:text-[#B84339] px-2.5 py-1 rounded-lg hover:bg-[#FCEFF0] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        삭제
                      </button>
                    )}
                  </div>
                </div>

                {/* Structured metrics inline summary */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-[#2B2522] tabular-nums">
                  {r.weightKg !== null && (
                    <span>
                      <span className="text-xs text-[#5C9B82] mr-1">체중</span>
                      <strong className="font-mono font-semibold">{r.weightKg.toFixed(1)}</strong> kg
                    </span>
                  )}
                  {(r.systolic !== null || r.diastolic !== null) && (
                    <span>
                      <span className="text-xs text-[#D97882] mr-1">혈압</span>
                      <strong className="font-mono font-semibold">
                        {r.systolic ?? '-'}/{r.diastolic ?? '-'}
                      </strong>{' '}
                      mmHg
                    </span>
                  )}
                  {r.bloodSugar !== null && (
                    <span>
                      <span className="text-xs text-[#E5A072] mr-1">혈당</span>
                      <strong className="font-mono font-semibold">{r.bloodSugar}</strong> mg/dL
                    </span>
                  )}
                  {r.heartRate !== null && (
                    <span>
                      <span className="text-xs text-[#8B84C7] mr-1">심박</span>
                      <strong className="font-mono font-semibold">{r.heartRate}</strong> bpm
                    </span>
                  )}
                  {r.sleepHours !== null && (
                    <span>
                      <span className="text-xs text-[#6C9BC4] mr-1">수면</span>
                      <strong className="font-mono font-semibold">{r.sleepHours}</strong> 시간
                    </span>
                  )}
                  {(r.exerciseType || r.exerciseMinutes !== null) && (
                    <span>
                      <span className="text-xs text-[#D4A259] mr-1">운동</span>
                      {r.exerciseType ?? '운동'}
                      {r.exerciseMinutes !== null ? ` ${r.exerciseMinutes}분` : ''}
                    </span>
                  )}
                  {(r.medicationTaken !== null || r.medicationNote) && (
                    <span>
                      <span className="text-xs text-[#9D7EA8] mr-1">복약</span>
                      {r.medicationTaken === false ? '미복용' : '복용'}
                      {r.medicationNote ? ` (${r.medicationNote})` : ''}
                    </span>
                  )}
                  {(r.conditionRating || r.conditionNote) && (
                    <span>
                      <span className="text-xs text-[#DF6E60] mr-1">컨디션</span>
                      {r.conditionRating ? CONDITION_LABEL[r.conditionRating] : ''}
                      {r.conditionNote ? ` ${r.conditionNote}` : ''}
                    </span>
                  )}
                </div>

                {r.transcript && (
                  <p className="text-xs text-[#968B83] leading-relaxed">원문: “{r.transcript}”</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-[#2B2522]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="건강 기록 수정"
        >
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-[#EAE4DD] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6"
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-semibold text-[#2B2522]">건강 기록 수정</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="닫기"
                className="p-1.5 text-[#6D645E] hover:text-[#2B2522] rounded-lg hover:bg-[#FAF8F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">측정 일시</span>
                <input
                  type="datetime-local"
                  value={editing.draft.recordedAt.slice(0, 16)}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, recordedAt: e.target.value },
                    })
                  }
                  className="w-full font-mono text-xs bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">체중 (kg)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editing.draft.weightKg ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, weightKg: parseNumInput(e.target.value) },
                    })
                  }
                  className="w-full font-mono text-sm bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">수축기 혈압 (mmHg)</span>
                <input
                  type="number"
                  value={editing.draft.systolic ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, systolic: parseNumInput(e.target.value) },
                    })
                  }
                  className="w-full font-mono text-sm bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">이완기 혈압 (mmHg)</span>
                <input
                  type="number"
                  value={editing.draft.diastolic ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, diastolic: parseNumInput(e.target.value) },
                    })
                  }
                  className="w-full font-mono text-sm bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-xs text-[#6D645E] mb-1">혈당 (mg/dL)</span>
                  <input
                    type="number"
                    value={editing.draft.bloodSugar ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, bloodSugar: parseNumInput(e.target.value) },
                      })
                    }
                    className="w-full font-mono text-sm bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs text-[#6D645E] mb-1">구분</span>
                  <select
                    value={editing.draft.bloodSugarContext ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        draft: {
                          ...editing.draft,
                          bloodSugarContext: (e.target.value || null) as BloodSugarContext | null,
                        },
                      })
                    }
                    className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-2.5 py-2.5"
                  >
                    <option value="">선택</option>
                    <option value="fasting">공복</option>
                    <option value="post_meal">식후</option>
                    <option value="random">수시</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">심박수 (bpm)</span>
                <input
                  type="number"
                  value={editing.draft.heartRate ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, heartRate: parseNumInput(e.target.value) },
                    })
                  }
                  className="w-full font-mono text-sm bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">수면 시간 (시간)</span>
                <input
                  type="number"
                  step="0.5"
                  value={editing.draft.sleepHours ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, sleepHours: parseNumInput(e.target.value) },
                    })
                  }
                  className="w-full font-mono text-sm bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-xs text-[#6D645E] mb-1">운동 종류</span>
                  <input
                    type="text"
                    value={editing.draft.exerciseType ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, exerciseType: e.target.value || null },
                      })
                    }
                    className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2.5"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs text-[#6D645E] mb-1">운동 (분)</span>
                  <input
                    type="number"
                    value={editing.draft.exerciseMinutes ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, exerciseMinutes: parseNumInput(e.target.value) },
                      })
                    }
                    className="w-full font-mono text-sm bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">복약 메모</span>
                <input
                  type="text"
                  value={editing.draft.medicationNote ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, medicationNote: e.target.value || null },
                    })
                  }
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2.5"
                />
              </label>

              <label className="block">
                <span className="block text-xs text-[#6D645E] mb-1">컨디션</span>
                <select
                  value={editing.draft.conditionRating ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: {
                        ...editing.draft,
                        conditionRating: (e.target.value || null) as ConditionRating | null,
                      },
                    })
                  }
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-2.5 py-2.5"
                >
                  <option value="">선택</option>
                  <option value="good">좋음</option>
                  <option value="normal">보통</option>
                  <option value="tired">피곤</option>
                  <option value="bad">안좋음</option>
                </select>
              </label>

              <label className="sm:col-span-2 block">
                <span className="block text-xs text-[#6D645E] mb-1">컨디션 · 증상 메모</span>
                <input
                  type="text"
                  value={editing.draft.conditionNote ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, conditionNote: e.target.value || null },
                    })
                  }
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-3 py-2.5"
                />
              </label>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-[#6D645E] bg-[#FAF8F6] hover:bg-[#F4EFEA] rounded-xl cursor-pointer whitespace-nowrap"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#DF6E60] hover:bg-[#CC5B4D] disabled:opacity-50 rounded-xl cursor-pointer whitespace-nowrap"
              >
                {savingEdit ? '저장 중...' : '변경사항 저장'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
