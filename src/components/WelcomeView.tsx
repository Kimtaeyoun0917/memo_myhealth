import { useState } from 'react';
import { Mic, TrendingUp, FileSpreadsheet, Cloud } from 'lucide-react';
import wellnessMorningDesk from '../assets/images/wellness_morning_desk_1796551249104.jpg';

interface WelcomeViewProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
}

export function WelcomeView({ onSignIn, signingIn, authError }: WelcomeViewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#FAF8F6] flex flex-col">
      <header className="w-full border-b border-[#EAE4DD] bg-[#FAF8F6]/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-[#2B2522] whitespace-nowrap shrink-0">
            온기록
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm text-[#6D645E]">
            <a href="#features" className="hover:text-[#2B2522] transition-colors whitespace-nowrap shrink-0">
              음성 기록
            </a>
            <a href="#features" className="hover:text-[#2B2522] transition-colors whitespace-nowrap shrink-0">
              월별 추이
            </a>
            <a href="#features" className="hover:text-[#2B2522] transition-colors whitespace-nowrap shrink-0">
              엑셀 내보내기
            </a>
            <a href="#features" className="hover:text-[#2B2522] transition-colors whitespace-nowrap shrink-0">
              클라우드 연동
            </a>
          </nav>
          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-[#DF6E60] hover:bg-[#CC5B4D] disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {signingIn ? '로그인 중...' : 'Google 로그인'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto px-6 py-12 lg:py-16 w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-[#DF6E60] mb-3">
                매일의 건강을 말 한마디로
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-[#2B2522] leading-[1.2] mb-5">
                마이크 버튼 하나로
                <br />
                체중부터 혈압까지 자동 기록
              </h1>
              <p className="text-base text-[#6D645E] leading-relaxed mb-8 max-w-xl">
                “오늘 몸무게 64.2키로, 혈압 118에 76, 7시간 자고 30분 걸었어.”
                자연스럽게 말하면 체중·혈압·혈당·심박수·수면·운동·복약 기록을 항목별로 나누어
                클라우드에 저장하고, 월별 라인 차트와 엑셀 파일로 정리해 드립니다.
              </p>

              <div className="flex flex-wrap items-center gap-4 mb-6">
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  disabled={signingIn}
                  className="inline-flex items-center justify-center gap-3 px-6 py-3.5 text-sm font-semibold text-white bg-[#DF6E60] hover:bg-[#CC5B4D] disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.71 4.34-5.27 4.34-3.17 0-5.76-2.62-5.76-5.85s2.59-5.85 5.76-5.85c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.2 14.69 3.3 12.17 3.3 7.05 3.3 2.9 7.45 2.9 12.57s4.15 9.27 9.27 9.27c5.35 0 8.9-3.76 8.9-9.05 0-.61-.07-1.08-.15-1.69z"
                    />
                  </svg>
                  {signingIn ? 'Google 계정 연결 중...' : 'Google 계정으로 시작하기'}
                </button>
                <span className="text-xs text-[#968B83]">
                  PC · 모바일 실시간 클라우드 동기화
                </span>
              </div>

              {authError && (
                <p className="text-sm text-[#B84339] bg-[#FCEFF0] border border-[#F2D3D6] rounded-xl px-4 py-3 mb-4">
                  {authError}
                </p>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] rounded-2xl overflow-hidden border border-[#EAE4DD] bg-[#F4EFEA]">
                {!imgFailed ? (
                  <img
                    src={wellnessMorningDesk}
                    alt="따뜻한 아침 햇살 아래 놓인 허브티와 건강 기록 노트"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-10 text-center bg-gradient-to-br from-[#FBECE9] via-[#FAF8F6] to-[#EEF6F2]">
                    <Mic className="w-10 h-10 text-[#DF6E60] mb-3" />
                    <p className="text-sm font-medium text-[#2B2522]">따뜻한 하루의 건강 기록, 온기록</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <section id="features" className="mt-14 pt-10 border-t border-[#EAE4DD]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#FBECE9] text-[#DF6E60] flex items-center justify-center mb-3">
                  <Mic className="w-4 h-4" />
                </div>
                <h2 className="text-base font-semibold text-[#2B2522] mb-1.5">실시간 음성 자동 분류</h2>
                <p className="text-sm text-[#6D645E] leading-relaxed">
                  체중, 혈압, 혈당, 심박수, 수면, 운동, 복약까지 한 문장으로 말하면 항목별로 정리됩니다.
                </p>
              </div>
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#EEF6F2] text-[#5C9B82] flex items-center justify-center mb-3">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <h2 className="text-base font-semibold text-[#2B2522] mb-1.5">월별 라인 차트 분석</h2>
                <p className="text-sm text-[#6D645E] leading-relaxed">
                  Chart.js 기반 일별·월별 추이 그래프로 체중과 수축기·이완기 혈압 변화를 한눈에 확인합니다.
                </p>
              </div>
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#FDF3EC] text-[#D48A55] flex items-center justify-center mb-3">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <h2 className="text-base font-semibold text-[#2B2522] mb-1.5">원클릭 CSV · Excel 내보내기</h2>
                <p className="text-sm text-[#6D645E] leading-relaxed">
                  병원 진료나 개인 보관을 위해 전체 기록과 월별 요약을 버튼 한 번으로 내려받습니다.
                </p>
              </div>
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#EEF5FA] text-[#5B8AB4] flex items-center justify-center mb-3">
                  <Cloud className="w-4 h-4" />
                </div>
                <h2 className="text-base font-semibold text-[#2B2522] mb-1.5">개인별 안전 클라우드</h2>
                <p className="text-sm text-[#6D645E] leading-relaxed">
                  본인 계정으로만 접근 가능한 클라우드 저장소에 기록이 안전하게 동기화됩니다.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
