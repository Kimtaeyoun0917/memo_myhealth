import { useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  type ChartOptions,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import type { HealthRecord } from '../types/health';
import {
  filterRecordsByDays,
  formatShortDateTime,
  getBloodSugarStatus,
  getBpStatus,
} from '../utils/healthStats';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
);

type DayRange = 7 | 30 | 90 | 'all';
type FocusGroup = 'all' | 'weight_bp' | 'sugar_hr' | 'sleep_exercise' | 'med_condition';

interface DashboardChartsProps {
  records: HealthRecord[];
  onJumpToRecord?: () => void;
}

const CONDITION_TEXT: Record<string, string> = {
  good: '좋음',
  normal: '보통',
  tired: '피곤',
  bad: '안좋음',
};

function statusTextColor(tone: 'good' | 'warn' | 'alert' | 'neutral') {
  if (tone === 'good') return 'text-[#4B856E]';
  if (tone === 'warn') return 'text-[#B97B2F]';
  if (tone === 'alert') return 'text-[#B84339]';
  return 'text-[#968B83]';
}

export function DashboardCharts({ records, onJumpToRecord }: DashboardChartsProps) {
  const [dayRange, setDayRange] = useState<DayRange>('all');
  const [focusGroup, setFocusGroup] = useState<FocusGroup>('all');

  const filtered = useMemo(() => {
    const list = filterRecordsByDays(records, dayRange);
    return [...list].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  }, [records, dayRange]);

  const latestWeight = useMemo(() => records.find((r) => r.weightKg !== null) ?? null, [records]);
  const prevWeight = useMemo(
    () => records.filter((r) => r.weightKg !== null)[1] ?? null,
    [records],
  );
  const latestBp = useMemo(
    () => records.find((r) => r.systolic !== null && r.diastolic !== null) ?? null,
    [records],
  );
  const latestSugar = useMemo(() => records.find((r) => r.bloodSugar !== null) ?? null, [records]);
  const latestSleep = useMemo(() => records.find((r) => r.sleepHours !== null) ?? null, [records]);

  const weightDelta =
    latestWeight?.weightKg !== null &&
    latestWeight?.weightKg !== undefined &&
    prevWeight?.weightKg !== null &&
    prevWeight?.weightKg !== undefined
      ? Math.round((latestWeight.weightKg - prevWeight.weightKg) * 10) / 10
      : null;

  const bpStatus = getBpStatus(latestBp?.systolic ?? null, latestBp?.diastolic ?? null);
  const sugarStatus = getBloodSugarStatus(
    latestSugar?.bloodSugar ?? null,
    latestSugar?.bloodSugarContext ?? null,
  );

  const lineOptions = (unit: string): ChartOptions<'line'> => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 8,
          boxHeight: 8,
          color: '#6D645E',
          font: { family: '"IBM Plex Sans KR", sans-serif', size: 12 },
        },
      },
      tooltip: {
        backgroundColor: '#2B2522',
        padding: 10,
        cornerRadius: 10,
        titleFont: { family: '"IBM Plex Sans KR", sans-serif', size: 12 },
        bodyFont: { family: '"JetBrains Mono", "IBM Plex Sans KR", monospace', size: 12 },
        callbacks: {
          label: (ctx) =>
            ctx.parsed.y === null ? `${ctx.dataset.label}: -` : `${ctx.dataset.label}: ${ctx.parsed.y} ${unit}`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: '#EAE4DD' },
        ticks: { color: '#6D645E', maxRotation: 0, autoSkipPadding: 14, font: { size: 11 } },
      },
      y: {
        grid: { color: '#F2ECE6' },
        border: { display: false },
        ticks: { color: '#6D645E', font: { family: '"JetBrains Mono", monospace', size: 11 } },
      },
    },
  });

  const barOptions = (unit: string): ChartOptions<'bar'> => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 8,
          boxHeight: 8,
          color: '#6D645E',
          font: { family: '"IBM Plex Sans KR", sans-serif', size: 12 },
        },
      },
      tooltip: {
        backgroundColor: '#2B2522',
        padding: 10,
        cornerRadius: 10,
        bodyFont: { family: '"JetBrains Mono", "IBM Plex Sans KR", monospace', size: 12 },
        callbacks: {
          label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y ?? 0} ${unit}`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: '#EAE4DD' },
        ticks: { color: '#6D645E', font: { size: 11 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: '#F2ECE6' },
        border: { display: false },
        ticks: { color: '#6D645E', font: { family: '"JetBrains Mono", monospace', size: 11 } },
      },
    },
  });

  const weightSeries = filtered.filter((r) => r.weightKg !== null);
  const bpSeries = filtered.filter((r) => r.systolic !== null || r.diastolic !== null);
  const sugarHrSeries = filtered.filter((r) => r.bloodSugar !== null || r.heartRate !== null);
  const sleepExSeries = filtered.filter((r) => r.sleepHours !== null || r.exerciseMinutes !== null);
  const medCondSeries = [...filtered]
    .reverse()
    .filter((r) => r.medicationTaken !== null || r.medicationNote || r.conditionRating || r.conditionNote)
    .slice(0, 8);

  const shortAxisLabel = (iso: string) => {
    const [, m, d] = iso.slice(0, 10).split('-');
    return `${Number(m)}/${Number(d)}`;
  };

  return (
    <div className="space-y-8">
      {/* Latest 4-Column Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#EAE4DD] rounded-2xl p-5">
          <p className="text-xs text-[#6D645E] mb-2">최근 체중</p>
          <p className="font-mono text-2xl font-semibold text-[#2B2522] tabular-nums">
            {latestWeight?.weightKg !== null && latestWeight?.weightKg !== undefined
              ? `${latestWeight.weightKg.toFixed(1)}`
              : '—'}
            <span className="text-xs font-sans font-normal text-[#968B83] ml-1">kg</span>
          </p>
          <p className="text-xs text-[#6D645E] mt-2 tabular-nums">
            {weightDelta !== null
              ? `직전 대비 ${weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg`
              : latestWeight
                ? formatShortDateTime(latestWeight.recordedAt)
                : '기록 대기 중'}
          </p>
        </div>

        <div className="bg-white border border-[#EAE4DD] rounded-2xl p-5">
          <p className="text-xs text-[#6D645E] mb-2">최근 혈압</p>
          <p className="font-mono text-2xl font-semibold text-[#2B2522] tabular-nums">
            {latestBp ? `${latestBp.systolic}/${latestBp.diastolic}` : '—'}
            <span className="text-xs font-sans font-normal text-[#968B83] ml-1">mmHg</span>
          </p>
          <p className={`text-xs font-medium mt-2 ${statusTextColor(bpStatus.tone)}`}>
            {bpStatus.label}
            {latestBp && (
              <span className="font-normal text-[#968B83] ml-1.5">
                · {formatShortDateTime(latestBp.recordedAt)}
              </span>
            )}
          </p>
        </div>

        <div className="bg-white border border-[#EAE4DD] rounded-2xl p-5">
          <p className="text-xs text-[#6D645E] mb-2">최근 혈당</p>
          <p className="font-mono text-2xl font-semibold text-[#2B2522] tabular-nums">
            {latestSugar?.bloodSugar ?? '—'}
            <span className="text-xs font-sans font-normal text-[#968B83] ml-1">mg/dL</span>
          </p>
          <p className={`text-xs font-medium mt-2 ${statusTextColor(sugarStatus.tone)}`}>
            {sugarStatus.label}
            {latestSugar && (
              <span className="font-normal text-[#968B83] ml-1.5">
                · {formatShortDateTime(latestSugar.recordedAt)}
              </span>
            )}
          </p>
        </div>

        <div className="bg-white border border-[#EAE4DD] rounded-2xl p-5">
          <p className="text-xs text-[#6D645E] mb-2">최근 수면</p>
          <p className="font-mono text-2xl font-semibold text-[#2B2522] tabular-nums">
            {latestSleep?.sleepHours !== null && latestSleep?.sleepHours !== undefined
              ? `${latestSleep.sleepHours.toFixed(1)}`
              : '—'}
            <span className="text-xs font-sans font-normal text-[#968B83] ml-1">시간</span>
          </p>
          <p className="text-xs text-[#6D645E] mt-2">
            {latestSleep
              ? latestSleep.sleepHours && latestSleep.sleepHours >= 7
                ? '충분한 수면'
                : '수면 보충 권장'
              : '기록 대기 중'}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F4EFEA] rounded-xl">
          {(
            [
              { id: 'all', label: '전체 보기' },
              { id: 'weight_bp', label: '체중 · 혈압' },
              { id: 'sugar_hr', label: '혈당 · 심박수' },
              { id: 'sleep_exercise', label: '수면 · 운동' },
              { id: 'med_condition', label: '복약 · 컨디션' },
            ] as const
          ).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setFocusGroup(g.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                focusGroup === g.id
                  ? 'bg-white text-[#2B2522] shadow-xs'
                  : 'text-[#6D645E] hover:text-[#2B2522]'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#F4EFEA] rounded-xl">
          {(
            [
              { id: 7, label: '7일' },
              { id: 30, label: '30일' },
              { id: 90, label: '90일' },
              { id: 'all', label: '전체' },
            ] as const
          ).map((r) => (
            <button
              key={String(r.id)}
              type="button"
              onClick={() => setDayRange(r.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                dayRange === r.id
                  ? 'bg-white text-[#2B2522] shadow-xs'
                  : 'text-[#6D645E] hover:text-[#2B2522]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {records.length === 0 ? (
        <div className="bg-white border border-[#EAE4DD] rounded-2xl p-12 text-center">
          <p className="text-base font-semibold text-[#2B2522] mb-1">
            아직 기록된 건강 데이터가 없습니다
          </p>
          <p className="text-sm text-[#6D645E] mb-6">
            오늘 기록 화면의 중앙 마이크를 눌러 체중이나 혈압을 말씀해 보세요.
          </p>
          {onJumpToRecord && (
            <button
              type="button"
              onClick={onJumpToRecord}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#DF6E60] hover:bg-[#CC5B4D] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              음성으로 첫 기록하기
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {(focusGroup === 'all' || focusGroup === 'weight_bp') && (
            <>
              <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-[#2B2522]">체중 변화 그래프</h3>
                  <p className="text-xs text-[#968B83] mt-0.5">측정 시점별 체중 추이 (kg)</p>
                </div>
                <div className="h-[240px]">
                  {weightSeries.length > 0 ? (
                    <Line
                      data={{
                        labels: weightSeries.map((r) => shortAxisLabel(r.recordedAt)),
                        datasets: [
                          {
                            label: '체중',
                            data: weightSeries.map((r) => r.weightKg),
                            borderColor: '#5C9B82',
                            backgroundColor: 'rgba(92, 155, 130, 0.14)',
                            pointBackgroundColor: '#FFFFFF',
                            pointBorderColor: '#5C9B82',
                            pointBorderWidth: 2,
                            pointRadius: 3.5,
                            borderWidth: 2.5,
                            tension: 0.32,
                            fill: true,
                          },
                        ],
                      }}
                      options={lineOptions('kg')}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                      해당 기간에 체중 기록이 없습니다.
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-[#2B2522]">혈압 변화 그래프</h3>
                  <p className="text-xs text-[#968B83] mt-0.5">수축기 · 이완기 혈압 (mmHg)</p>
                </div>
                <div className="h-[240px]">
                  {bpSeries.length > 0 ? (
                    <Line
                      data={{
                        labels: bpSeries.map((r) => shortAxisLabel(r.recordedAt)),
                        datasets: [
                          {
                            label: '수축기',
                            data: bpSeries.map((r) => r.systolic),
                            borderColor: '#D97882',
                            pointBackgroundColor: '#FFFFFF',
                            pointBorderColor: '#D97882',
                            pointBorderWidth: 2,
                            pointRadius: 3.5,
                            borderWidth: 2.5,
                            tension: 0.32,
                            spanGaps: true,
                          },
                          {
                            label: '이완기',
                            data: bpSeries.map((r) => r.diastolic),
                            borderColor: '#E5A072',
                            pointBackgroundColor: '#FFFFFF',
                            pointBorderColor: '#E5A072',
                            pointBorderWidth: 2,
                            pointRadius: 3.5,
                            borderWidth: 2.5,
                            tension: 0.32,
                            spanGaps: true,
                          },
                        ],
                      }}
                      options={lineOptions('mmHg')}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                      해당 기간에 혈압 기록이 없습니다.
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {(focusGroup === 'all' || focusGroup === 'sugar_hr') && (
            <>
              <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-[#2B2522]">혈당 추이</h3>
                  <p className="text-xs text-[#968B83] mt-0.5">공복·식후 측정 혈당 (mg/dL)</p>
                </div>
                <div className="h-[240px]">
                  {sugarHrSeries.some((r) => r.bloodSugar !== null) ? (
                    <Line
                      data={{
                        labels: sugarHrSeries
                          .filter((r) => r.bloodSugar !== null)
                          .map((r) => shortAxisLabel(r.recordedAt)),
                        datasets: [
                          {
                            label: '혈당',
                            data: sugarHrSeries
                              .filter((r) => r.bloodSugar !== null)
                              .map((r) => r.bloodSugar),
                            borderColor: '#E5A072',
                            backgroundColor: 'rgba(229, 160, 114, 0.14)',
                            pointBackgroundColor: '#FFFFFF',
                            pointBorderColor: '#E5A072',
                            pointBorderWidth: 2,
                            pointRadius: 3.5,
                            borderWidth: 2.5,
                            tension: 0.3,
                            fill: true,
                          },
                        ],
                      }}
                      options={lineOptions('mg/dL')}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                      해당 기간에 혈당 기록이 없습니다.
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-[#2B2522]">심박수 추이</h3>
                  <p className="text-xs text-[#968B83] mt-0.5">안정 시 맥박 변화 (bpm)</p>
                </div>
                <div className="h-[240px]">
                  {sugarHrSeries.some((r) => r.heartRate !== null) ? (
                    <Line
                      data={{
                        labels: sugarHrSeries
                          .filter((r) => r.heartRate !== null)
                          .map((r) => shortAxisLabel(r.recordedAt)),
                        datasets: [
                          {
                            label: '심박수',
                            data: sugarHrSeries
                              .filter((r) => r.heartRate !== null)
                              .map((r) => r.heartRate),
                            borderColor: '#8B84C7',
                            backgroundColor: 'rgba(139, 132, 199, 0.14)',
                            pointBackgroundColor: '#FFFFFF',
                            pointBorderColor: '#8B84C7',
                            pointBorderWidth: 2,
                            pointRadius: 3.5,
                            borderWidth: 2.5,
                            tension: 0.3,
                            fill: true,
                          },
                        ],
                      }}
                      options={lineOptions('bpm')}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                      해당 기간에 심박수 기록이 없습니다.
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {(focusGroup === 'all' || focusGroup === 'sleep_exercise') && (
            <>
              <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-[#2B2522]">수면 시간</h3>
                  <p className="text-xs text-[#968B83] mt-0.5">일별 수면 시간 (시간)</p>
                </div>
                <div className="h-[240px]">
                  {sleepExSeries.some((r) => r.sleepHours !== null) ? (
                    <Bar
                      data={{
                        labels: sleepExSeries
                          .filter((r) => r.sleepHours !== null)
                          .map((r) => shortAxisLabel(r.recordedAt)),
                        datasets: [
                          {
                            label: '수면',
                            data: sleepExSeries
                              .filter((r) => r.sleepHours !== null)
                              .map((r) => r.sleepHours ?? 0),
                            backgroundColor: 'rgba(108, 155, 196, 0.72)',
                            borderRadius: 6,
                            maxBarThickness: 28,
                          },
                        ],
                      }}
                      options={barOptions('시간')}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                      해당 기간에 수면 기록이 없습니다.
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-[#2B2522]">운동 시간</h3>
                  <p className="text-xs text-[#968B83] mt-0.5">활동량 누적 (분)</p>
                </div>
                <div className="h-[240px]">
                  {sleepExSeries.some((r) => r.exerciseMinutes !== null) ? (
                    <Bar
                      data={{
                        labels: sleepExSeries
                          .filter((r) => r.exerciseMinutes !== null)
                          .map((r) => shortAxisLabel(r.recordedAt)),
                        datasets: [
                          {
                            label: '운동',
                            data: sleepExSeries
                              .filter((r) => r.exerciseMinutes !== null)
                              .map((r) => r.exerciseMinutes ?? 0),
                            backgroundColor: 'rgba(212, 162, 89, 0.78)',
                            borderRadius: 6,
                            maxBarThickness: 28,
                          },
                        ],
                      }}
                      options={barOptions('분')}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                      해당 기간에 운동 기록이 없습니다.
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {(focusGroup === 'all' || focusGroup === 'med_condition') && (
            <div className="lg:col-span-2 bg-white border border-[#EAE4DD] rounded-2xl p-6">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-[#2B2522]">최근 복약 · 컨디션 메모</h3>
                <p className="text-xs text-[#968B83] mt-0.5">
                  복약 체크와 일일 몸 상태 기록을 시간순으로 모아 봅니다.
                </p>
              </div>
              {medCondSeries.length === 0 ? (
                <p className="text-xs text-[#968B83] py-6 text-center">
                  아직 복약 또는 컨디션 메모 기록이 없습니다.
                </p>
              ) : (
                <div className="divide-y divide-[#F0EAE3]">
                  {medCondSeries.map((r) => (
                    <div
                      key={r.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6D645E]">
                        <span className="font-mono tabular-nums text-[#2B2522]">
                          {formatShortDateTime(r.recordedAt)}
                        </span>
                        {r.medicationTaken !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                r.medicationTaken ? 'text-[#5C9B82] font-medium' : 'text-[#B84339] font-medium'
                              }
                            >
                              {r.medicationTaken ? '복약 완료' : '미복용'}
                            </span>
                          </>
                        )}
                        {r.medicationNote && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{r.medicationNote}</span>
                          </>
                        )}
                        {r.conditionRating && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#9D7EA8] font-medium">
                              컨디션 {CONDITION_TEXT[r.conditionRating] ?? r.conditionRating}
                            </span>
                          </>
                        )}
                      </div>
                      {r.conditionNote && (
                        <p className="text-xs text-[#2B2522] sm:text-right">{r.conditionNote}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
