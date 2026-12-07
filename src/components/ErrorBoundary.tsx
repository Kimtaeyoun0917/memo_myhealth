import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let display = error.message || '예기치 않은 오류가 발생했습니다.';
    try {
      const parsed = JSON.parse(display) as { error?: string; operationType?: string };
      if (parsed.error) {
        if (parsed.error.toLowerCase().includes('quota exceeded')) {
          display = '오늘의 무료 클라우드 데이터베이스 사용량을 초과했습니다. 내일 자정(태평양 표준시 기준)에 초기화됩니다.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          display = '데이터 접근 권한을 확인하는 중 문제가 발생했습니다. 다시 로그인한 뒤 시도해 주세요.';
        } else {
          display = parsed.error;
        }
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: display };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF8F6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#EAE4DD] rounded-2xl p-8 text-center">
            <h1 className="text-xl font-semibold text-[#2B2522] mb-2">
              잠시 화면을 불러오지 못했습니다
            </h1>
            <p className="text-sm text-[#6D645E] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#DF6E60] hover:bg-[#CC5B4D] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              새로고침
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
