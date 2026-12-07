import * as XLSX from 'xlsx';
import { CATEGORY_META, type HealthRecord, type MonthlySummary } from '../types/health';

const BLOOD_SUGAR_CONTEXT_LABEL: Record<string, string> = {
  fasting: '공복',
  post_meal: '식후',
  random: '수시',
};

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

function buildRecordRows(records: HealthRecord[]) {
  return records.map((r) => ({
    측정일시: r.recordedAt.replace('T', ' '),
    월: r.monthKey,
    분류항목: r.categories.map((c) => CATEGORY_META[c]?.label ?? c).join(', '),
    '체중(kg)': r.weightKg ?? '',
    '수축기혈압(mmHg)': r.systolic ?? '',
    '이완기혈압(mmHg)': r.diastolic ?? '',
    '혈당(mg/dL)': r.bloodSugar ?? '',
    혈당구분: r.bloodSugarContext ? BLOOD_SUGAR_CONTEXT_LABEL[r.bloodSugarContext] ?? r.bloodSugarContext : '',
    '심박수(bpm)': r.heartRate ?? '',
    '수면시간(시간)': r.sleepHours ?? '',
    운동종류: r.exerciseType ?? '',
    '운동시간(분)': r.exerciseMinutes ?? '',
    복약여부: r.medicationTaken === true ? '복용함' : r.medicationTaken === false ? '미복용' : '',
    복약메모: r.medicationNote ?? '',
    컨디션: r.conditionRating ? CONDITION_LABEL[r.conditionRating] ?? r.conditionRating : '',
    컨디션메모: r.conditionNote ?? '',
    입력방식: SOURCE_LABEL[r.inputSource] ?? r.inputSource,
    음성원문: r.transcript ?? '',
  }));
}

function buildMonthlyRows(monthly: MonthlySummary[]) {
  return monthly.map((m) => ({
    월: m.monthKey,
    기록건수: m.recordCount,
    '평균체중(kg)': m.avgWeightKg ?? '',
    '최소체중(kg)': m.minWeightKg ?? '',
    '최대체중(kg)': m.maxWeightKg ?? '',
    '평균수축기혈압(mmHg)': m.avgSystolic ?? '',
    '평균이완기혈압(mmHg)': m.avgDiastolic ?? '',
    '평균혈당(mg/dL)': m.avgBloodSugar ?? '',
    '평균심박수(bpm)': m.avgHeartRate ?? '',
    '평균수면(시간)': m.avgSleepHours ?? '',
    '누적운동(분)': m.totalExerciseMinutes,
    복약기록수: m.medicationDays,
  }));
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportToExcel(
  records: HealthRecord[],
  monthlySummaries: MonthlySummary[],
  fileTag = '전체',
): void {
  const wb = XLSX.utils.book_new();
  const recordRows = buildRecordRows(records);
  const wsRecords = XLSX.utils.json_to_sheet(
    recordRows.length > 0
      ? recordRows
      : [{ 안내: '저장된 건강 기록이 없습니다.' }],
  );
  wsRecords['!cols'] = [
    { wch: 18 },
    { wch: 10 },
    { wch: 24 },
    { wch: 11 },
    { wch: 16 },
    { wch: 16 },
    { wch: 13 },
    { wch: 10 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 13 },
    { wch: 10 },
    { wch: 22 },
    { wch: 10 },
    { wch: 28 },
    { wch: 10 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRecords, '전체 건강 기록');

  const monthlyRows = buildMonthlyRows(monthlySummaries);
  const wsMonthly = XLSX.utils.json_to_sheet(
    monthlyRows.length > 0
      ? monthlyRows
      : [{ 안내: '월별 집계 데이터가 없습니다.' }],
  );
  wsMonthly['!cols'] = [
    { wch: 11 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 19 },
    { wch: 19 },
    { wch: 16 },
    { wch: 16 },
    { wch: 15 },
    { wch: 14 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMonthly, '월별 추이 요약');

  const dateStamp = new Date().toISOString().slice(0, 10);
  const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbOut], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `온기록_건강데이터_${fileTag}_${dateStamp}.xlsx`);
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(records: HealthRecord[], fileTag = '전체'): void {
  const rows = buildRecordRows(records);
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell((row as Record<string, unknown>)[h])).join(',')),
  ];
  // UTF-8 BOM prevents Korean text garbling in Microsoft Excel
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `온기록_건강데이터_${fileTag}_${dateStamp}.csv`);
}
