import { deriveCategoriesFromDraft } from '../services/healthService';
import type {
  BloodSugarContext,
  ConditionRating,
  HealthRecordDraft,
  ParsedHealthResponse,
} from '../types/health';

const EXERCISE_KEYWORDS = [
  '걷기',
  '산책',
  '러닝',
  '조깅',
  '달리기',
  '요가',
  '필라테스',
  '헬스',
  '웨이트',
  '수영',
  '자전거',
  '등산',
  '스트레칭',
  '배드민턴',
  '테니스',
];

function extractRecordedAt(text: string, referenceNow: string): string {
  const base = new Date(referenceNow);
  const target = Number.isNaN(base.getTime()) ? new Date() : new Date(base.getTime());

  const fullDate = text.match(/(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?/);
  const monthDay = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);

  if (fullDate) {
    target.setFullYear(Number(fullDate[1]));
    target.setMonth(Math.min(11, Math.max(0, Number(fullDate[2]) - 1)));
    target.setDate(Math.min(31, Math.max(1, Number(fullDate[3]))));
  } else if (monthDay) {
    target.setMonth(Math.min(11, Math.max(0, Number(monthDay[1]) - 1)));
    target.setDate(Math.min(31, Math.max(1, Number(monthDay[2]))));
  } else if (text.includes('그제') || text.includes('그저께')) {
    target.setDate(target.getDate() - 2);
  } else if (text.includes('어제')) {
    target.setDate(target.getDate() - 1);
  }

  const timeMatch = text.match(/(오전|오후|아침|저녁|밤)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?/);
  if (timeMatch) {
    let hour = Number(timeMatch[2]);
    const minute = timeMatch[3] ? Number(timeMatch[3]) : 0;
    if (['오후', '저녁', '밤'].includes(timeMatch[1] || '') && hour < 12) {
      hour += 12;
    }
    target.setHours(Math.min(23, hour), Math.min(59, minute), 0, 0);
  } else if (text.includes('아침') || text.includes('공복')) {
    target.setHours(8, 0, 0, 0);
  } else if (text.includes('점심')) {
    target.setHours(12, 30, 0, 0);
  } else if (text.includes('저녁')) {
    target.setHours(19, 0, 0, 0);
  } else if (text.includes('밤')) {
    target.setHours(22, 0, 0, 0);
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

/**
 * Deterministic Korean health text parser used only when deployed on static-only
 * hosts (such as GitHub Pages) where no Express /api/* backend exists.
 */
export function parseKoreanHealthLocal(
  text: string,
  referenceNow: string,
  inputSource: 'voice' | 'text',
): ParsedHealthResponse {
  const normalized = text.replace(/점\s+/g, '.').replace(/점/g, '.');
  const recordedAt = extractRecordedAt(text, referenceNow);

  let weightKg: number | null = null;
  const weightMatch = normalized.match(
    /(?:몸무게|체중)\s*(?:은|는|이|가|:)?\s*(\d{2,3}(?:\.\d{1,2})?)\s*(?:kg|키로|킬로)?|(\d{2,3}(?:\.\d{1,2})?)\s*(?:kg|키로|킬로)/i,
  );
  if (weightMatch) {
    const val = Number(weightMatch[1] || weightMatch[2]);
    if (val >= 20 && val <= 300) weightKg = Math.round(val * 10) / 10;
  }

  let systolic: number | null = null;
  let diastolic: number | null = null;
  const bpMatch =
    normalized.match(/혈압\s*(?:은|는|이|가|:)?\s*(\d{2,3})\s*(?:\/|에|에서|,|\s+대\s+|\s+)\s*(\d{2,3})/) ||
    normalized.match(/수축기\s*(\d{2,3}).*?이완기\s*(\d{2,3})/);
  if (bpMatch) {
    const a = Number(bpMatch[1]);
    const b = Number(bpMatch[2]);
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    if (hi >= 50 && hi <= 260 && lo >= 30 && lo <= 180) {
      systolic = hi;
      diastolic = lo;
    }
  }

  let bloodSugar: number | null = null;
  let bloodSugarContext: BloodSugarContext | null = null;
  const bsMatch = normalized.match(/(공복|식전|식후)?\s*혈당\s*(?:은|는|이|가|:)?\s*(\d{2,3})/);
  if (bsMatch) {
    const val = Number(bsMatch[2]);
    if (val >= 20 && val <= 600) {
      bloodSugar = val;
      if (bsMatch[1] === '공복' || bsMatch[1] === '식전' || text.includes('공복')) {
        bloodSugarContext = 'fasting';
      } else if (bsMatch[1] === '식후' || text.includes('식후')) {
        bloodSugarContext = 'post_meal';
      } else {
        bloodSugarContext = 'random';
      }
    }
  }

  let heartRate: number | null = null;
  const hrMatch = normalized.match(/(?:심박수|맥박)\s*(?:은|는|이|가|:)?\s*(\d{2,3})/);
  if (hrMatch) {
    const val = Number(hrMatch[1]);
    if (val >= 30 && val <= 220) heartRate = val;
  }

  let sleepHours: number | null = null;
  const sleepMatch = normalized.match(
    /(?:수면|잠|잤|자고)\D{0,6}(\d{1,2}(?:\.\d)?)\s*시간(?:\s*(반|30분))?|(\d{1,2}(?:\.\d)?)\s*시간(?:\s*(반|30분))?\s*(?:잤|수면|자고)/,
  );
  if (sleepMatch) {
    const hrs = Number(sleepMatch[1] || sleepMatch[3]) + (sleepMatch[2] || sleepMatch[4] ? 0.5 : 0);
    if (hrs >= 0 && hrs <= 24) sleepHours = Math.round(hrs * 10) / 10;
  }

  let exerciseType: string | null = null;
  let exerciseMinutes: number | null = null;
  for (const kw of EXERCISE_KEYWORDS) {
    if (text.includes(kw)) {
      exerciseType = kw;
      break;
    }
  }
  const exMatch = normalized.match(
    /(?:운동|걷기|산책|러닝|조깅|요가|필라테스|헬스|수영|자전거|등산|스트레칭)\D{0,8}(\d{1,3})\s*분|(\d{1,3})\s*분\s*(?:운동|걸었|걷기|산책|뛰었|러닝|요가|헬스|수영)/,
  );
  if (exMatch) {
    const mins = Number(exMatch[1] || exMatch[2]);
    if (mins >= 0 && mins <= 1440) {
      exerciseMinutes = mins;
      if (!exerciseType) exerciseType = '운동';
    }
  }

  let medicationTaken: boolean | null = null;
  let medicationNote: string | null = null;
  if (/약|복약|비타민|영양제/.test(text)) {
    medicationTaken = !/안\s*먹|못\s*먹|빼먹|미복용|걸렀/.test(text);
    const medMatch = text.match(/([가-힣a-zA-Z0-9]+(?:약|비타민[A-Z0-9]*|영양제|오메가3))/);
    medicationNote = medMatch ? medMatch[1] : '복약 기록';
  }

  let conditionRating: ConditionRating | null = null;
  let conditionNote: string | null = null;
  if (/상쾌|최상|개운|컨디션\s*좋|기분\s*좋/.test(text)) conditionRating = 'good';
  else if (/피곤|나른|졸림|무거움/.test(text)) conditionRating = 'tired';
  else if (/두통|어지럼|어지러|안\s*좋|아프|통증/.test(text)) conditionRating = 'bad';
  else if (/무난|보통|괜찮/.test(text)) conditionRating = 'normal';

  if (conditionRating || /컨디션|증상|두통|피곤/.test(text)) {
    conditionNote = text.trim().slice(0, 500);
  }

  const extracted: HealthRecordDraft = {
    recordedAt,
    inputSource,
    transcript: text.trim().slice(0, 1000),
    weightKg,
    systolic,
    diastolic,
    bloodSugar,
    bloodSugarContext,
    heartRate,
    sleepHours,
    exerciseType,
    exerciseMinutes,
    medicationTaken,
    medicationNote,
    conditionRating,
    conditionNote,
  };

  const categories = deriveCategoriesFromDraft(extracted);
  return {
    transcript: extracted.transcript,
    summary:
      categories.length > 0
        ? '건강 수치가 항목별로 자동 분류되었습니다.'
        : '인식된 건강 수치가 없습니다. 숫자와 항목을 포함해 다시 말씀해 주세요.',
    extracted,
    categories,
  };
}
