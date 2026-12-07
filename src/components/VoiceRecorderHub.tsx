import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Send, Check, RotateCcw, SlidersHorizontal, Loader2 } from 'lucide-react';
import {
  CATEGORY_META,
  type BloodSugarContext,
  type ConditionRating,
  type HealthRecordDraft,
  type ParsedHealthResponse,
} from '../types/health';
import { deriveCategoriesFromDraft, getLocalNowIso } from '../services/healthService';
import { parseKoreanHealthLocal } from '../utils/localKoreanParser';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function emptyDraft(): HealthRecordDraft {
  return {
    recordedAt: getLocalNowIso(),
    inputSource: 'manual',
    transcript: '',
    weightKg: null,
    systolic: null,
    diastolic: null,
    bloodSugar: null,
    bloodSugarContext: null,
    heartRate: null,
    sleepHours: null,
    exerciseType: null,
    exerciseMinutes: null,
    medicationTaken: null,
    medicationNote: null,
    conditionRating: null,
    conditionNote: null,
  };
}

const EXAMPLE_PROMPTS = [
  '오늘 아침 몸무게 64.2키로, 혈압 118에 76, 공복 혈당 94, 7시간 반 자고 30분 산책했어',
  '어제 저녁 혈압 124에 80, 심박수 70, 러닝 40분 뛰고 컨디션 상쾌함',
  '아침 혈압약이랑 비타민 먹었고 몸무게 64.0키로, 어제 6시간 자서 조금 피곤해',
];

interface VoiceRecorderHubProps {
  onSaveRecord: (draft: HealthRecordDraft) => Promise<void>;
  saving: boolean;
}

export function VoiceRecorderHub({ onSaveRecord, saving }: VoiceRecorderHubProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [quickText, setQuickText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [reviewDraft, setReviewDraft] = useState<HealthRecordDraft | null>(null);
  const [engineMode, setEngineMode] = useState<'webspeech' | 'audio'>(() =>
    getSpeechRecognitionCtor() ? 'webspeech' : 'audio',
  );

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTranscriptRef = useRef<string>('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      recognitionRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const parseTextViaApi = async (text: string, source: 'voice' | 'text') => {
    const cleaned = text.trim();
    if (!cleaned) {
      setParseError('인식된 내용이 없습니다. 조금 더 또렷하게 말씀하거나 문장을 입력해 주세요.');
      return;
    }
    setAnalyzing(true);
    setParseError(null);
    const nowIso = getLocalNowIso();
    try {
      const resp = await fetch('/api/parse-health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleaned,
          referenceNow: nowIso,
          inputSource: source,
        }),
      });
      if (resp.status === 404 || resp.status === 405) {
        const localResult = parseKoreanHealthLocal(cleaned, nowIso, source);
        setAiSummary(localResult.summary);
        setReviewDraft(localResult.extracted);
        return;
      }
      const data = (await resp.json()) as ParsedHealthResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || '건강 문장 분석에 실패했습니다.');
      }
      setAiSummary(data.summary);
      setReviewDraft(data.extracted);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '분석 중 오류가 발생했습니다.');
    } finally {
      setAnalyzing(false);
    }
  };

  const parseAudioViaApi = async (blob: Blob) => {
    setAnalyzing(true);
    setParseError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('녹음 데이터를 읽지 못했습니다.'));
        reader.readAsDataURL(blob);
      });

      const resp = await fetch('/api/voice/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: blob.type || 'audio/webm',
          referenceNow: getLocalNowIso(),
        }),
      });
      const data = (await resp.json()) as ParsedHealthResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || '음성 인식 및 분류에 실패했습니다.');
      }
      setLiveTranscript(data.transcript);
      setAiSummary(data.summary);
      setReviewDraft(data.extracted);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '음성 분석 중 오류가 발생했습니다.');
    } finally {
      setAnalyzing(false);
    }
  };

  const startAudioFallbackRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          void parseAudioViaApi(blob);
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setParseError('마이크 권한을 허용해 주세요. 브라우저 설정에서 마이크 접근을 켜거나 아래 문장 입력을 이용할 수 있습니다.');
    }
  };

  const startRecording = async () => {
    setParseError(null);
    setAiSummary(null);
    setLiveTranscript('');
    finalTranscriptRef.current = '';

    const Ctor = getSpeechRecognitionCtor();
    if (Ctor && engineMode === 'webspeech') {
      try {
        const recognition = new Ctor();
        recognition.lang = 'ko-KR';
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event) => {
          let interim = '';
          let finalText = finalTranscriptRef.current;
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const res = event.results[i];
            const piece = res[0]?.transcript ?? '';
            if (res.isFinal) {
              finalText = `${finalText} ${piece}`.trim();
            } else {
              interim += piece;
            }
          }
          finalTranscriptRef.current = finalText;
          setLiveTranscript(`${finalText} ${interim}`.trim());
        };

        recognition.onerror = (event) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setParseError('마이크 권한이 차단되어 있습니다. 브라우저 권한을 허용하거나 아래 문장 입력을 사용해 주세요.');
          } else if (event.error === 'network' || event.error === 'no-speech') {
            setParseError('음성이 감지되지 않았습니다. 다시 한 번 마이크를 누르고 말씀해 주세요.');
          } else {
            // Switch to audio recording fallback if Web Speech fails
            setEngineMode('audio');
            setParseError('브라우저 실시간 음성 인식에 문제가 있어 오디오 녹음 모드로 전환했습니다. 다시 눌러 말씀해 주세요.');
          }
          setIsRecording(false);
          stopTimer();
        };

        recognition.onend = () => {
          setIsRecording(false);
          stopTimer();
          const spoken = finalTranscriptRef.current.trim();
          if (spoken) {
            void parseTextViaApi(spoken, 'voice');
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsRecording(true);
        setRecordingSeconds(0);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);
        return;
      } catch {
        setEngineMode('audio');
      }
    }

    await startAudioFallbackRecording();
  };

  const stopRecording = () => {
    stopTimer();
    setIsRecording(false);
    if (recognitionRef.current) {
      const latestText = (finalTranscriptRef.current || liveTranscript).trim();
      finalTranscriptRef.current = latestText;
      recognitionRef.current.stop();
      recognitionRef.current = null;
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }
  };

  const handleToggleMic = () => {
    if (analyzing || saving) return;
    if (isRecording) {
      stopRecording();
    } else {
      void startRecording();
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim() || analyzing || saving) return;
    setLiveTranscript(quickText.trim());
    void parseTextViaApi(quickText.trim(), 'text');
  };

  const handleConfirmSave = async () => {
    if (!reviewDraft) return;
    const cats = deriveCategoriesFromDraft(reviewDraft);
    if (cats.length === 0) {
      setParseError('최소 한 가지 이상의 건강 수치를 입력해 주세요.');
      return;
    }
    await onSaveRecord(reviewDraft);
    setReviewDraft(null);
    setAiSummary(null);
    setLiveTranscript('');
    setQuickText('');
    setParseError(null);
  };

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const updateField = <K extends keyof HealthRecordDraft>(key: K, value: HealthRecordDraft[K]) => {
    setReviewDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const parseNumInput = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };

  const activeCategories = reviewDraft ? deriveCategoriesFromDraft(reviewDraft) : [];

  return (
    <section className="bg-white border border-[#EAE4DD] rounded-2xl p-6 sm:p-10">
      <div className="max-w-2xl mx-auto text-center">
        <p className="text-xs font-medium text-[#DF6E60] mb-2">
          {engineMode === 'webspeech' ? 'Web Speech 음성 인식 준비 완료' : '오디오 음성 인식 준비 완료'}
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#2B2522] mb-2">
          오늘의 건강을 편하게 말씀해 주세요
        </h1>
        <p className="text-sm text-[#6D645E] mb-8">
          몸무게, 혈압, 혈당, 심박수, 수면, 운동, 복약까지 한 번에 말하면 자동으로 분류됩니다.
        </p>

        {/* Central Microphone Focal Anchor */}
        <div className="relative flex flex-col items-center justify-center my-4">
          <div className="relative flex items-center justify-center w-36 h-36">
            {isRecording && (
              <>
                <span
                  aria-hidden="true"
                  className="absolute inset-2 rounded-full bg-[#DF6E60]/25 animate-voice-ripple"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-2 rounded-full bg-[#DF6E60]/20 animate-voice-ripple-delayed"
                />
              </>
            )}

            <button
              type="button"
              onClick={handleToggleMic}
              disabled={analyzing || saving}
              aria-label={isRecording ? '녹음 중지 및 자동 분류' : '음성 기록 시작'}
              className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center text-white transition-transform duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#DF6E60]/30 active:scale-95 disabled:opacity-60 ${
                isRecording
                  ? 'bg-[#B84339] shadow-lg shadow-[#B84339]/25 scale-105'
                  : 'bg-[#DF6E60] hover:bg-[#CC5B4D] shadow-lg shadow-[#DF6E60]/25'
              }`}
            >
              {analyzing ? (
                <Loader2 className="w-9 h-9 animate-spin" />
              ) : isRecording ? (
                <Square className="w-8 h-8 fill-current" />
              ) : (
                <Mic className="w-9 h-9" />
              )}
            </button>
          </div>

          <div className="mt-3 min-h-[24px] flex items-center justify-center gap-2 text-sm">
            {analyzing ? (
              <span className="text-[#DF6E60] font-medium">
                음성 내용을 항목별로 분류하고 있어요...
              </span>
            ) : isRecording ? (
              <span className="font-mono text-[#B84339] font-medium tabular-nums">
                듣고 있어요 · {formatTimer(recordingSeconds)} · 다시 눌러 완료
              </span>
            ) : (
              <span className="text-[#6D645E]">마이크를 눌러 기록 시작</span>
            )}
          </div>

          {liveTranscript && (
            <div className="mt-4 w-full bg-[#FAF8F6] border border-[#EAE4DD] rounded-xl px-4 py-3 text-left">
              <p className="text-xs text-[#968B83] mb-1">인식된 문장</p>
              <p className="text-sm text-[#2B2522] leading-relaxed">“{liveTranscript}”</p>
            </div>
          )}
        </div>

        {/* Quiet-place text input companion */}
        <form onSubmit={handleTextSubmit} className="mt-6 flex items-center gap-2">
          <input
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="조용한 곳이라면 문장으로 입력해 보세요 (예: 오늘 몸무게 64.2키로, 혈압 118에 76)"
            className="flex-1 min-w-0 bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#DF6E60] focus:bg-white rounded-xl px-4 py-2.5 text-sm text-[#2B2522] placeholder:text-[#968B83] focus:outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={!quickText.trim() || analyzing || saving}
            aria-label="문장 자동 분류"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-[#2B2522] hover:bg-[#3F3733] disabled:opacity-40 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            분류
          </button>
        </form>

        {/* Subtle clickable example sentences & manual entry trigger */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#968B83]">
          <span>예시 눌러보기:</span>
          {EXAMPLE_PROMPTS.map((example, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setQuickText(example);
                setLiveTranscript(example);
                void parseTextViaApi(example, 'text');
              }}
              className="text-[#6D645E] hover:text-[#DF6E60] underline underline-offset-4 decoration-[#EAE4DD] hover:decoration-[#DF6E60] transition-colors cursor-pointer"
            >
              {idx === 0 ? '체중·혈압·혈당·수면' : idx === 1 ? '어제 혈압·심박·운동' : '복약·체중·컨디션'}
            </button>
          ))}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              setParseError(null);
              setAiSummary('원하시는 항목을 직접 입력한 뒤 저장해 주세요.');
              setReviewDraft(emptyDraft());
            }}
            className="inline-flex items-center gap-1 text-[#2B2522] font-medium hover:text-[#DF6E60] transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3 h-3" />
            직접 수치 입력
          </button>
        </div>

        {parseError && (
          <p className="mt-4 text-sm text-[#B84339] bg-[#FCEFF0] border border-[#F2D3D6] rounded-xl px-4 py-3 text-left">
            {parseError}
          </p>
        )}
      </div>

      {/* Auto-Classified Editable Review Panel */}
      {reviewDraft && (
        <div className="mt-8 pt-8 border-t border-[#EAE4DD]">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-medium text-[#5C9B82] mb-1">자동 분류 결과 확인</p>
              <h2 className="text-base font-semibold text-[#2B2522]">
                {aiSummary || '분류된 수치를 확인하고 저장해 주세요.'}
              </h2>
              <p className="text-xs text-[#968B83] mt-1">
                인식 항목:{' '}
                {activeCategories.length > 0
                  ? activeCategories.map((c) => CATEGORY_META[c].label).join(' · ')
                  : '아직 입력된 수치 없음'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setReviewDraft(null);
                setAiSummary(null);
                setParseError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-[#6D645E] hover:text-[#2B2522] px-3 py-1.5 rounded-lg hover:bg-[#FAF8F6] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              다시 입력
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Date & Time */}
            <label className="block">
              <span className="block text-xs font-medium text-[#6D645E] mb-1.5">측정 일시</span>
              <input
                type="datetime-local"
                value={reviewDraft.recordedAt.slice(0, 16)}
                onChange={(e) => updateField('recordedAt', e.target.value)}
                className="w-full font-mono text-xs tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#DF6E60] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
              />
            </label>

            {/* Weight */}
            <label className="block">
              <span className="block text-xs font-medium text-[#6D645E] mb-1.5">체중 (kg)</span>
              <input
                type="number"
                step="0.1"
                min={20}
                max={300}
                placeholder="예: 64.2"
                value={reviewDraft.weightKg ?? ''}
                onChange={(e) => updateField('weightKg', parseNumInput(e.target.value))}
                className="w-full font-mono text-sm tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#5C9B82] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
              />
            </label>

            {/* Systolic BP */}
            <label className="block">
              <span className="block text-xs font-medium text-[#6D645E] mb-1.5">수축기 혈압 (mmHg)</span>
              <input
                type="number"
                min={50}
                max={260}
                placeholder="예: 118"
                value={reviewDraft.systolic ?? ''}
                onChange={(e) => updateField('systolic', parseNumInput(e.target.value))}
                className="w-full font-mono text-sm tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#D97882] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
              />
            </label>

            {/* Diastolic BP */}
            <label className="block">
              <span className="block text-xs font-medium text-[#6D645E] mb-1.5">이완기 혈압 (mmHg)</span>
              <input
                type="number"
                min={30}
                max={180}
                placeholder="예: 76"
                value={reviewDraft.diastolic ?? ''}
                onChange={(e) => updateField('diastolic', parseNumInput(e.target.value))}
                className="w-full font-mono text-sm tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#E5A072] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
              />
            </label>

            {/* Blood Sugar + Context */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">혈당 (mg/dL)</span>
                <input
                  type="number"
                  min={20}
                  max={600}
                  placeholder="예: 95"
                  value={reviewDraft.bloodSugar ?? ''}
                  onChange={(e) => updateField('bloodSugar', parseNumInput(e.target.value))}
                  className="w-full font-mono text-sm tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#E5A072] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">혈당 구분</span>
                <select
                  value={reviewDraft.bloodSugarContext ?? ''}
                  onChange={(e) =>
                    updateField(
                      'bloodSugarContext',
                      (e.target.value || null) as BloodSugarContext | null,
                    )
                  }
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#E5A072] focus:bg-white rounded-xl px-2.5 py-2.5 text-[#2B2522] focus:outline-none"
                >
                  <option value="">선택</option>
                  <option value="fasting">공복</option>
                  <option value="post_meal">식후</option>
                  <option value="random">수시</option>
                </select>
              </label>
            </div>

            {/* Heart Rate */}
            <label className="block">
              <span className="block text-xs font-medium text-[#6D645E] mb-1.5">심박수 (bpm)</span>
              <input
                type="number"
                min={30}
                max={220}
                placeholder="예: 70"
                value={reviewDraft.heartRate ?? ''}
                onChange={(e) => updateField('heartRate', parseNumInput(e.target.value))}
                className="w-full font-mono text-sm tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#8B84C7] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
              />
            </label>

            {/* Sleep */}
            <label className="block">
              <span className="block text-xs font-medium text-[#6D645E] mb-1.5">수면 시간 (시간)</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={24}
                placeholder="예: 7.5"
                value={reviewDraft.sleepHours ?? ''}
                onChange={(e) => updateField('sleepHours', parseNumInput(e.target.value))}
                className="w-full font-mono text-sm tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#6C9BC4] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
              />
            </label>

            {/* Exercise */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">운동 종류</span>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="예: 걷기"
                  value={reviewDraft.exerciseType ?? ''}
                  onChange={(e) => updateField('exerciseType', e.target.value || null)}
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#D4A259] focus:bg-white rounded-xl px-2.5 py-2.5 text-[#2B2522] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">시간 (분)</span>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  placeholder="예: 30"
                  value={reviewDraft.exerciseMinutes ?? ''}
                  onChange={(e) => updateField('exerciseMinutes', parseNumInput(e.target.value))}
                  className="w-full font-mono text-sm tabular-nums bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#D4A259] focus:bg-white rounded-xl px-3 py-2 text-[#2B2522] focus:outline-none"
                />
              </label>
            </div>

            {/* Medication */}
            <div className="sm:col-span-2 grid grid-cols-3 gap-2">
              <label className="block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">복약 여부</span>
                <select
                  value={
                    reviewDraft.medicationTaken === true
                      ? 'yes'
                      : reviewDraft.medicationTaken === false
                        ? 'no'
                        : ''
                  }
                  onChange={(e) =>
                    updateField(
                      'medicationTaken',
                      e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null,
                    )
                  }
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#9D7EA8] focus:bg-white rounded-xl px-2.5 py-2.5 text-[#2B2522] focus:outline-none"
                >
                  <option value="">해당 없음</option>
                  <option value="yes">복용함</option>
                  <option value="no">미복용</option>
                </select>
              </label>
              <label className="col-span-2 block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">복약 메모</span>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="예: 아침 혈압약, 비타민D"
                  value={reviewDraft.medicationNote ?? ''}
                  onChange={(e) => updateField('medicationNote', e.target.value || null)}
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#9D7EA8] focus:bg-white rounded-xl px-3 py-2.5 text-[#2B2522] focus:outline-none"
                />
              </label>
            </div>

            {/* Condition */}
            <div className="sm:col-span-2 grid grid-cols-3 gap-2">
              <label className="block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">컨디션</span>
                <select
                  value={reviewDraft.conditionRating ?? ''}
                  onChange={(e) =>
                    updateField('conditionRating', (e.target.value || null) as ConditionRating | null)
                  }
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#DF6E60] focus:bg-white rounded-xl px-2.5 py-2.5 text-[#2B2522] focus:outline-none"
                >
                  <option value="">선택</option>
                  <option value="good">좋음</option>
                  <option value="normal">보통</option>
                  <option value="tired">피곤</option>
                  <option value="bad">안좋음</option>
                </select>
              </label>
              <label className="col-span-2 block">
                <span className="block text-xs font-medium text-[#6D645E] mb-1.5">증상 · 컨디션 메모</span>
                <input
                  type="text"
                  maxLength={500}
                  placeholder="오늘 몸 상태나 특이사항을 적어주세요"
                  value={reviewDraft.conditionNote ?? ''}
                  onChange={(e) => updateField('conditionNote', e.target.value || null)}
                  className="w-full text-xs bg-[#FAF8F6] border border-[#EAE4DD] focus:border-[#DF6E60] focus:bg-white rounded-xl px-3 py-2.5 text-[#2B2522] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setReviewDraft(null);
                setAiSummary(null);
              }}
              className="px-4 py-2.5 text-sm font-medium text-[#6D645E] hover:text-[#2B2522] bg-[#FAF8F6] hover:bg-[#F4EFEA] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmSave()}
              disabled={saving || activeCategories.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#DF6E60] hover:bg-[#CC5B4D] disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              {saving ? '클라우드 저장 중...' : '클라우드에 기록 저장'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
