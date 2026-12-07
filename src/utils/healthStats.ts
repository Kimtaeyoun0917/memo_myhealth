import type { HealthRecord, MonthlySummary } from '../types/health';

function avg(nums: number[], decimals = 1): number | null {
  if (nums.length === 0) return null;
  const sum = nums.reduce((acc, v) => acc + v, 0);
  const factor = Math.pow(10, decimals);
  return Math.round((sum / nums.length) * factor) / factor;
}

export function computeMonthlySummaries(records: HealthRecord[]): MonthlySummary[] {
  const grouped = new Map<string, HealthRecord[]>();
  for (const r of records) {
    const key = r.monthKey || r.recordedAt.slice(0, 7);
    const list = grouped.get(key) ?? [];
    list.push(r);
    grouped.set(key, list);
  }

  const keys = Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b));

  return keys.map((monthKey) => {
    const list = grouped.get(monthKey) ?? [];
    const weights = list.map((r) => r.weightKg).filter((v): v is number => v !== null);
    const systolics = list.map((r) => r.systolic).filter((v): v is number => v !== null);
    const diastolics = list.map((r) => r.diastolic).filter((v): v is number => v !== null);
    const sugars = list.map((r) => r.bloodSugar).filter((v): v is number => v !== null);
    const hrs = list.map((r) => r.heartRate).filter((v): v is number => v !== null);
    const sleeps = list.map((r) => r.sleepHours).filter((v): v is number => v !== null);
    const totalExerciseMinutes = list.reduce((acc, r) => acc + (r.exerciseMinutes ?? 0), 0);
    const medicationDays = list.filter((r) => r.medicationTaken === true).length;

    const [year, month] = monthKey.split('-');
    const label = `${year.slice(2)}년 ${Number(month)}월`;

    return {
      monthKey,
      label,
      recordCount: list.length,
      avgWeightKg: avg(weights, 1),
      minWeightKg: weights.length ? Math.min(...weights) : null,
      maxWeightKg: weights.length ? Math.max(...weights) : null,
      avgSystolic: avg(systolics, 0),
      avgDiastolic: avg(diastolics, 0),
      avgBloodSugar: avg(sugars, 0),
      avgHeartRate: avg(hrs, 0),
      avgSleepHours: avg(sleeps, 1),
      totalExerciseMinutes,
      medicationDays,
    };
  });
}

export function filterRecordsByDays(records: HealthRecord[], days: number | 'all'): HealthRecord[] {
  if (days === 'all') return records;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffIso = cutoff.toISOString().slice(0, 10);
  return records.filter((r) => r.recordedAt.slice(0, 10) >= cutoffIso);
}

export function getBpStatus(systolic: number | null, diastolic: number | null): {
  label: string;
  tone: 'good' | 'warn' | 'alert' | 'neutral';
} {
  if (systolic === null || diastolic === null) return { label: '미기록', tone: 'neutral' };
  if (systolic < 120 && diastolic < 80) return { label: '정상 범위', tone: 'good' };
  if (systolic < 130 && diastolic < 85) return { label: '주의 혈압', tone: 'warn' };
  if (systolic < 140 && diastolic < 90) return { label: '고혈압 전단계', tone: 'warn' };
  return { label: '관리 필요', tone: 'alert' };
}

export function getBloodSugarStatus(value: number | null, context: string | null): {
  label: string;
  tone: 'good' | 'warn' | 'alert' | 'neutral';
} {
  if (value === null) return { label: '미기록', tone: 'neutral' };
  if (context === 'fasting') {
    if (value < 100) return { label: '공복 정상', tone: 'good' };
    if (value < 126) return { label: '공복 주의', tone: 'warn' };
    return { label: '관리 필요', tone: 'alert' };
  }
  if (value < 140) return { label: '정상 범위', tone: 'good' };
  if (value < 200) return { label: '식후 주의', tone: 'warn' };
  return { label: '관리 필요', tone: 'alert' };
}

export function formatShortDateTime(recordedAt: string): string {
  if (!recordedAt) return '';
  const [datePart, timePart] = recordedAt.split('T');
  const parts = datePart.split('-');
  if (parts.length !== 3) return recordedAt;
  const [, m, d] = parts;
  return `${Number(m)}월 ${Number(d)}일${timePart ? ` ${timePart.slice(0, 5)}` : ''}`;
}
