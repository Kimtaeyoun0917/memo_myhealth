import { useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  type ChartOptions,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import type { MonthlySummary } from '../types/health';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
);

interface MonthlyWeightBpChartProps {
  monthlySummaries: MonthlySummary[];
  targetWeightKg?: number | null;
  onStartRecording?: () => void;
}

type MonthRange = '6' | '12' | 'all';

export function MonthlyWeightBpChart({
  monthlySummaries,
  targetWeightKg,
  onStartRecording,
}: MonthlyWeightBpChartProps) {
  const [range, setRange] = useState<MonthRange>('6');

  const sliced = useMemo(() => {
    if (range === 'all') return monthlySummaries;
    const count = Number(range);
    return monthlySummaries.slice(-count);
  }, [monthlySummaries, range]);

  const labels = useMemo(() => sliced.map((m) => m.label), [sliced]);

  const weightChartData = useMemo(() => {
    const datasets = [
      {
        label: '월 평균 체중 (kg)',
        data: sliced.map((m) => m.avgWeightKg),
        borderColor: '#5C9B82',
        backgroundColor: 'rgba(92, 155, 130, 0.14)',
        pointBackgroundColor: '#FFFFFF',
        pointBorderColor: '#5C9B82',
        pointBorderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6,
        borderWidth: 2.5,
        tension: 0.35,
        fill: true,
        spanGaps: true,
      },
    ];

    if (targetWeightKg && sliced.length > 0) {
      datasets.push({
        label: `목표 체중 (${targetWeightKg} kg)`,
        data: sliced.map(() => targetWeightKg),
        borderColor: '#968B83',
        backgroundColor: 'transparent',
        pointBackgroundColor: 'transparent',
        pointBorderColor: 'transparent',
        pointBorderWidth: 0,
        pointRadius: 0,
        pointHoverRadius: 0,
        borderWidth: 1.5,
        tension: 0,
        fill: false,
        spanGaps: true,
      });
    }

    return { labels, datasets };
  }, [labels, sliced, targetWeightKg]);

  const bpChartData = useMemo(
    () => ({
      labels,
      datasets: [
        {
          label: '수축기 혈압 (mmHg)',
          data: sliced.map((m) => m.avgSystolic),
          borderColor: '#D97882',
          backgroundColor: 'rgba(217, 120, 130, 0.10)',
          pointBackgroundColor: '#FFFFFF',
          pointBorderColor: '#D97882',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 2.5,
          tension: 0.35,
          fill: false,
          spanGaps: true,
        },
        {
          label: '이완기 혈압 (mmHg)',
          data: sliced.map((m) => m.avgDiastolic),
          borderColor: '#E5A072',
          backgroundColor: 'rgba(229, 160, 114, 0.10)',
          pointBackgroundColor: '#FFFFFF',
          pointBorderColor: '#E5A072',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 2.5,
          tension: 0.35,
          fill: false,
          spanGaps: true,
        },
      ],
    }),
    [labels, sliced],
  );

  const sharedOptions = (unit: string): ChartOptions<'line'> => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          pointStyle: 'circle',
          color: '#6D645E',
          font: {
            family: '"IBM Plex Sans KR", sans-serif',
            size: 12,
          },
        },
      },
      tooltip: {
        backgroundColor: '#2B2522',
        titleColor: '#FAF8F6',
        bodyColor: '#FAF8F6',
        padding: 10,
        cornerRadius: 10,
        titleFont: { family: '"IBM Plex Sans KR", sans-serif', size: 12, weight: 'bold' },
        bodyFont: { family: '"JetBrains Mono", "IBM Plex Sans KR", monospace', size: 12 },
        callbacks: {
          label: (ctx) => {
            const val = ctx.parsed.y;
            if (val === null || val === undefined) return `${ctx.dataset.label}: 기록 없음`;
            return `${ctx.dataset.label}: ${val} ${unit}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: '#EAE4DD' },
        ticks: {
          color: '#6D645E',
          font: { family: '"IBM Plex Sans KR", sans-serif', size: 12 },
        },
      },
      y: {
        grid: { color: '#F2ECE6' },
        border: { display: false },
        ticks: {
          color: '#6D645E',
          font: { family: '"JetBrains Mono", monospace', size: 11 },
        },
      },
    },
  });

  const hasWeight = sliced.some((m) => m.avgWeightKg !== null);
  const hasBp = sliced.some((m) => m.avgSystolic !== null || m.avgDiastolic !== null);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#2B2522]">월별 체중 · 혈압 추이</h2>
          <p className="text-xs text-[#6D645E] mt-0.5">
            월별 평균 체중(kg)과 수축기·이완기 혈압(mmHg) 변화를 Chart.js 라인 차트로 비교합니다.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#F4EFEA] rounded-xl">
          {(
            [
              { id: '6', label: '최근 6개월' },
              { id: '12', label: '최근 12개월' },
              { id: 'all', label: '전체' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRange(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                range === tab.id
                  ? 'bg-white text-[#2B2522] shadow-xs'
                  : 'text-[#6D645E] hover:text-[#2B2522]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {sliced.length === 0 ? (
        <div className="bg-white border border-[#EAE4DD] rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-[#2B2522] mb-1">
            아직 월별 추이를 그릴 건강 기록이 없습니다
          </p>
          <p className="text-xs text-[#6D645E] mb-5">
            마이크 버튼으로 첫 체중과 혈압을 기록하면 월별 라인 차트가 자동으로 그려집니다.
          </p>
          {onStartRecording && (
            <button
              type="button"
              onClick={onStartRecording}
              className="px-4 py-2 text-xs font-medium text-white bg-[#DF6E60] hover:bg-[#CC5B4D] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              첫 기록 남기기
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Monthly Weight Chart.js Line */}
          <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
            <div className="flex items-baseline justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#2B2522]">월별 평균 체중</h3>
                <p className="text-xs text-[#968B83] mt-0.5">단위: kg · 월간 측정 평균</p>
              </div>
              {hasWeight && (
                <span className="font-mono text-sm font-semibold text-[#5C9B82] tabular-nums">
                  최근 {sliced.filter((m) => m.avgWeightKg !== null).at(-1)?.avgWeightKg} kg
                </span>
              )}
            </div>
            <div className="h-[260px]">
              {hasWeight ? (
                <Line data={weightChartData} options={sharedOptions('kg')} />
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                  선택한 기간에 체중 기록이 없습니다.
                </div>
              )}
            </div>
          </div>

          {/* Monthly Blood Pressure Chart.js Line */}
          <div className="bg-white border border-[#EAE4DD] rounded-2xl p-6">
            <div className="flex items-baseline justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#2B2522]">월별 평균 혈압</h3>
                <p className="text-xs text-[#968B83] mt-0.5">단위: mmHg · 정상 기준 120 / 80 미만</p>
              </div>
              {hasBp && (
                <span className="font-mono text-sm font-semibold text-[#D97882] tabular-nums">
                  최근 {sliced.filter((m) => m.avgSystolic !== null).at(-1)?.avgSystolic ?? '-'} /{' '}
                  {sliced.filter((m) => m.avgDiastolic !== null).at(-1)?.avgDiastolic ?? '-'}
                </span>
              )}
            </div>
            <div className="h-[260px]">
              {hasBp ? (
                <Line data={bpChartData} options={sharedOptions('mmHg')} />
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#968B83]">
                  선택한 기간에 혈압 기록이 없습니다.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
