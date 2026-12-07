import { Bar } from 'react-chartjs-2';
import type { ChartOptions } from 'chart.js';
import type { HealthRecord, MonthlySummary } from '../types/health';
import { MonthlyWeightBpChart } from './MonthlyWeightBpChart';
import { ExportBar } from './ExportBar';

interface MonthlyTrendsViewProps {
  records: HealthRecord[];
  monthlySummaries: MonthlySummary[];
  targetWeightKg?: number | null;
  onStartRecording: () => void;
  onExportComplete: (message: string) => void;
}

export function MonthlyTrendsView({
  records,
  monthlySummaries,
  targetWeightKg,
  onStartRecording,
  onExportComplete,
}: MonthlyTrendsViewProps) {
  const recent6 = monthlySummaries.slice(-6);

  const exerciseOptions: ChartOptions<'bar'> = {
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
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: '#EAE4DD' },
        ticks: { color: '#6D645E', font: { size: 12 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: '#F2ECE6' },
        border: { display: false },
        ticks: { color: '#6D645E', font: { family: '"JetBrains Mono", monospace', size: 11 } },
      },
    },
  };

  return (
    <div className="space-y-8">
      <ExportBar
        records={records}
        monthlySummaries={monthlySummaries}
        onExportComplete={onExportComplete}
      />

      {/* Dedicated Chart.js Monthly Weight & Blood Pressure Line Charts */}
      <MonthlyWeightBpChart
        monthlySummaries={monthlySummaries}
        targetWeightKg={targetWeightKg}
        onStartRecording={onStartRecording}
      />

      {/* Secondary Monthly Bar Comparisons (Sleep & Exercise) */}
      {recent6.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-[#2B2522]">월별 평균 수면 시간</h3>
              <p className="text-xs text-[#968B83] mt-0.5">최근 6개월 일평균 수면 (시간)</p>
            </div>
            <div className="h-[220px]">
              <Bar
                data={{
                  labels: recent6.map((m) => m.label),
                  datasets: [
                    {
                      label: '평균 수면 (시간)',
                      data: recent6.map((m) => m.avgSleepHours ?? 0),
                      backgroundColor: 'rgba(108, 155, 196, 0.72)',
                      borderRadius: 6,
                      maxBarThickness: 32,
                    },
                  ],
                }}
                options={exerciseOptions}
              />
            </div>
          </div>

          <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-[#2B2522]">월별 누적 운동 시간</h3>
              <p className="text-xs text-[#968B83] mt-0.5">최근 6개월 합계 (분)</p>
            </div>
            <div className="h-[220px]">
              <Bar
                data={{
                  labels: recent6.map((m) => m.label),
                  datasets: [
                    {
                      label: '누적 운동 (분)',
                      data: recent6.map((m) => m.totalExerciseMinutes),
                      backgroundColor: 'rgba(212, 162, 89, 0.78)',
                      borderRadius: 6,
                      maxBarThickness: 32,
                    },
                  ],
                }}
                options={exerciseOptions}
              />
            </div>
          </div>
        </div>
      )}

      {/* Structured Monthly Comparison Table */}
      {monthlySummaries.length > 0 && (
        <div className="bg-white border border-[#EAE4DD] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EAE4DD]">
            <h3 className="text-sm font-semibold text-[#2B2522]">월별 건강 지표 요약표</h3>
            <p className="text-xs text-[#968B83] mt-0.5">
              각 월의 평균 체중·혈압·혈당·심박수·수면 및 누적 운동량을 한눈에 비교합니다.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#EAE4DD] bg-[#FAF8F6] text-xs text-[#6D645E]">
                  <th className="text-left font-medium px-5 py-3 whitespace-nowrap">월</th>
                  <th className="text-right font-medium px-4 py-3 whitespace-nowrap">기록수</th>
                  <th className="text-right font-medium px-4 py-3 whitespace-nowrap">평균 체중</th>
                  <th className="text-right font-medium px-4 py-3 whitespace-nowrap">최소 / 최대</th>
                  <th className="text-right font-medium px-4 py-3 whitespace-nowrap">평균 혈압</th>
                  <th className="text-right font-medium px-4 py-3 whitespace-nowrap">평균 혈당</th>
                  <th className="text-right font-medium px-4 py-3 whitespace-nowrap">평균 심박</th>
                  <th className="text-right font-medium px-4 py-3 whitespace-nowrap">평균 수면</th>
                  <th className="text-right font-medium px-5 py-3 whitespace-nowrap">누적 운동</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE3]">
                {[...monthlySummaries].reverse().map((m) => (
                  <tr key={m.monthKey} className="hover:bg-[#FAF8F6] transition-colors">
                    <td className="px-5 py-3 font-medium text-[#2B2522] whitespace-nowrap font-mono tabular-nums">
                      {m.monthKey}
                    </td>
                    <td className="px-4 py-3 text-right text-[#6D645E] font-mono tabular-nums">
                      {m.recordCount}건
                    </td>
                    <td className="px-4 py-3 text-right text-[#2B2522] font-mono tabular-nums">
                      {m.avgWeightKg !== null ? `${m.avgWeightKg.toFixed(1)} kg` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-[#6D645E] font-mono text-xs tabular-nums whitespace-nowrap">
                      {m.minWeightKg !== null && m.maxWeightKg !== null
                        ? `${m.minWeightKg.toFixed(1)} / ${m.maxWeightKg.toFixed(1)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-[#2B2522] font-mono tabular-nums whitespace-nowrap">
                      {m.avgSystolic !== null && m.avgDiastolic !== null
                        ? `${m.avgSystolic}/${m.avgDiastolic}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-[#2B2522] font-mono tabular-nums">
                      {m.avgBloodSugar !== null ? `${m.avgBloodSugar}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-[#2B2522] font-mono tabular-nums">
                      {m.avgHeartRate !== null ? `${m.avgHeartRate}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-[#2B2522] font-mono tabular-nums">
                      {m.avgSleepHours !== null ? `${m.avgSleepHours.toFixed(1)}h` : '—'}
                    </td>
                    <td className="px-5 py-3 text-right text-[#2B2522] font-mono tabular-nums">
                      {m.totalExerciseMinutes > 0 ? `${m.totalExerciseMinutes}분` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
