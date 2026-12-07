import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ALLOWED_CATEGORIES,
  VALIDATION_LIMITS,
  type BloodSugarContext,
  type ConditionRating,
  type HealthCategory,
  type HealthRecord,
  type HealthRecordDraft,
  type InputSource,
  type UserProfile,
} from '../types/health';

function clampOptNum(val: number | null | undefined, min: number, max: number, round = false): number | null {
  if (val === null || val === undefined || Number.isNaN(val) || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return round ? Math.round(val) : Math.round(val * 10) / 10;
}

function cleanOptStr(val: string | null | undefined, maxLen: number): string | null {
  if (!val) return null;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : null;
}

export function deriveCategoriesFromDraft(draft: HealthRecordDraft): HealthCategory[] {
  const cats: HealthCategory[] = [];
  if (draft.weightKg !== null) cats.push('weight');
  if (draft.systolic !== null || draft.diastolic !== null) cats.push('blood_pressure');
  if (draft.bloodSugar !== null) cats.push('blood_sugar');
  if (draft.heartRate !== null) cats.push('heart_rate');
  if (draft.sleepHours !== null) cats.push('sleep');
  if (draft.exerciseType || draft.exerciseMinutes !== null) cats.push('exercise');
  if (draft.medicationTaken !== null || draft.medicationNote) cats.push('medication');
  if (draft.conditionRating || draft.conditionNote) cats.push('condition');
  return cats.filter((c) => ALLOWED_CATEGORIES.includes(c));
}

export function getLocalNowIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function sanitizeDraft(draft: HealthRecordDraft): {
  recordedAt: string;
  monthKey: string;
  categories: HealthCategory[];
  inputSource: InputSource;
  transcript: string;
  weightKg: number | null;
  systolic: number | null;
  diastolic: number | null;
  bloodSugar: number | null;
  bloodSugarContext: BloodSugarContext | null;
  heartRate: number | null;
  sleepHours: number | null;
  exerciseType: string | null;
  exerciseMinutes: number | null;
  medicationTaken: boolean | null;
  medicationNote: string | null;
  conditionRating: ConditionRating | null;
  conditionNote: string | null;
} {
  const rawDate = (draft.recordedAt || getLocalNowIso()).trim();
  const recordedAt = VALIDATION_LIMITS.recordedAtPattern.test(rawDate)
    ? rawDate.slice(0, 30)
    : getLocalNowIso();
  const monthKey = recordedAt.slice(0, 7);

  let systolic = clampOptNum(draft.systolic, VALIDATION_LIMITS.systolicMin, VALIDATION_LIMITS.systolicMax, true);
  let diastolic = clampOptNum(draft.diastolic, VALIDATION_LIMITS.diastolicMin, VALIDATION_LIMITS.diastolicMax, true);
  if (systolic !== null && diastolic !== null && systolic < diastolic) {
    const tmp = systolic;
    systolic = diastolic;
    diastolic = tmp;
  }

  const bloodSugar = clampOptNum(draft.bloodSugar, VALIDATION_LIMITS.bloodSugarMin, VALIDATION_LIMITS.bloodSugarMax, true);
  const validContexts: BloodSugarContext[] = ['fasting', 'post_meal', 'random'];
  const bloodSugarContext: BloodSugarContext | null =
    bloodSugar !== null
      ? draft.bloodSugarContext && validContexts.includes(draft.bloodSugarContext)
        ? draft.bloodSugarContext
        : 'random'
      : null;

  const validRatings: ConditionRating[] = ['good', 'normal', 'tired', 'bad'];
  const conditionRating: ConditionRating | null =
    draft.conditionRating && validRatings.includes(draft.conditionRating) ? draft.conditionRating : null;

  const validSources: InputSource[] = ['voice', 'text', 'manual'];
  const inputSource: InputSource = validSources.includes(draft.inputSource) ? draft.inputSource : 'manual';

  const normalized: HealthRecordDraft = {
    recordedAt,
    inputSource,
    transcript: (draft.transcript || '').trim().slice(0, VALIDATION_LIMITS.transcriptMax),
    weightKg: clampOptNum(draft.weightKg, VALIDATION_LIMITS.weightMin, VALIDATION_LIMITS.weightMax, false),
    systolic,
    diastolic,
    bloodSugar,
    bloodSugarContext,
    heartRate: clampOptNum(draft.heartRate, VALIDATION_LIMITS.heartRateMin, VALIDATION_LIMITS.heartRateMax, true),
    sleepHours: clampOptNum(draft.sleepHours, VALIDATION_LIMITS.sleepMin, VALIDATION_LIMITS.sleepMax, false),
    exerciseType: cleanOptStr(draft.exerciseType, VALIDATION_LIMITS.exerciseTypeMax),
    exerciseMinutes: clampOptNum(draft.exerciseMinutes, VALIDATION_LIMITS.exerciseMin, VALIDATION_LIMITS.exerciseMax, true),
    medicationTaken: typeof draft.medicationTaken === 'boolean' ? draft.medicationTaken : null,
    medicationNote: cleanOptStr(draft.medicationNote, VALIDATION_LIMITS.medicationNoteMax),
    conditionRating,
    conditionNote: cleanOptStr(draft.conditionNote, VALIDATION_LIMITS.conditionNoteMax),
  };

  const categories = deriveCategoriesFromDraft(normalized);
  return {
    ...normalized,
    monthKey,
    categories,
  };
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const cleanName = (user.displayName || '사용자').trim().slice(0, VALIDATION_LIMITS.displayNameMax) || '사용자';
    const newProfile = {
      userId: user.uid,
      displayName: cleanName,
      targetWeightKg: null,
      targetSleepHours: 7.5,
      sampleSeeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    return {
      userId: user.uid,
      displayName: cleanName,
      targetWeightKg: null,
      targetSleepHours: 7.5,
      sampleSeeded: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserGoals(
  uid: string,
  displayName: string,
  targetWeightKg: number | null,
  targetSleepHours: number | null,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.trim().slice(0, VALIDATION_LIMITS.displayNameMax) || '사용자',
      targetWeightKg: clampOptNum(targetWeightKg, 20, 300, false),
      targetSleepHours: clampOptNum(targetSleepHours, 1, 24, false),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeHealthRecords(
  uid: string,
  onData: (records: HealthRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/records`;
  const q = query(collection(db, 'users', uid, 'records'), where('userId', '==', uid), limit(365));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: HealthRecord[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<HealthRecord, 'id'>),
      }));
      items.sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || ''));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createHealthRecord(uid: string, draft: HealthRecordDraft): Promise<string> {
  const sanitized = sanitizeDraft(draft);
  if (sanitized.categories.length === 0) {
    throw new Error('최소 한 가지 이상의 건강 수치를 입력해 주세요.');
  }
  const recordRef = doc(collection(db, 'users', uid, 'records'));
  const path = `users/${uid}/records/${recordRef.id}`;
  try {
    await setDoc(recordRef, {
      userId: uid,
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return recordRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHealthRecord(uid: string, recordId: string, draft: HealthRecordDraft): Promise<void> {
  const sanitized = sanitizeDraft(draft);
  if (sanitized.categories.length === 0) {
    throw new Error('최소 한 가지 이상의 건강 수치를 입력해 주세요.');
  }
  const path = `users/${uid}/records/${recordId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'records', recordId), {
      recordedAt: sanitized.recordedAt,
      monthKey: sanitized.monthKey,
      categories: sanitized.categories,
      transcript: sanitized.transcript,
      weightKg: sanitized.weightKg,
      systolic: sanitized.systolic,
      diastolic: sanitized.diastolic,
      bloodSugar: sanitized.bloodSugar,
      bloodSugarContext: sanitized.bloodSugarContext,
      heartRate: sanitized.heartRate,
      sleepHours: sanitized.sleepHours,
      exerciseType: sanitized.exerciseType,
      exerciseMinutes: sanitized.exerciseMinutes,
      medicationTaken: sanitized.medicationTaken,
      medicationNote: sanitized.medicationNote,
      conditionRating: sanitized.conditionRating,
      conditionNote: sanitized.conditionNote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHealthRecord(uid: string, recordId: string): Promise<void> {
  const path = `users/${uid}/records/${recordId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'records', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function formatMonthOffsetDate(monthsAgo: number, day: number, time: string): string {
  const base = new Date();
  const target = new Date(base.getFullYear(), base.getMonth() - monthsAgo, day);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${time}`;
}

export async function seedSampleRecords(uid: string): Promise<void> {
  const path = `users/${uid}/records`;
  const samples: HealthRecordDraft[] = [
    {
      recordedAt: formatMonthOffsetDate(4, 14, '08:15'),
      inputSource: 'voice',
      transcript: '아침 체중 67.4키로, 혈압 129에 84, 공복 혈당 104, 어제 6시간 반 자고 25분 걷기 했어',
      weightKg: 67.4,
      systolic: 129,
      diastolic: 84,
      bloodSugar: 104,
      bloodSugarContext: 'fasting',
      heartRate: 74,
      sleepHours: 6.5,
      exerciseType: '걷기',
      exerciseMinutes: 25,
      medicationTaken: true,
      medicationNote: '아침 비타민D, 혈압약',
      conditionRating: 'normal',
      conditionNote: '조금 피곤하지만 무난함',
    },
    {
      recordedAt: formatMonthOffsetDate(3, 10, '08:05'),
      inputSource: 'voice',
      transcript: '몸무게 66.8키로 혈압 126에 82 심박수 72 공복 혈당 101 7시간 수면',
      weightKg: 66.8,
      systolic: 126,
      diastolic: 82,
      bloodSugar: 101,
      bloodSugarContext: 'fasting',
      heartRate: 72,
      sleepHours: 7.0,
      exerciseType: '스트레칭',
      exerciseMinutes: 20,
      medicationTaken: true,
      medicationNote: '아침 혈압약',
      conditionRating: 'normal',
      conditionNote: '가벼운 아침 스트레칭으로 상쾌함',
    },
    {
      recordedAt: formatMonthOffsetDate(3, 24, '19:20'),
      inputSource: 'voice',
      transcript: '저녁 몸무게 66.5키로 혈압 124에 80 러닝 35분 뛰었어 컨디션 좋음',
      weightKg: 66.5,
      systolic: 124,
      diastolic: 80,
      bloodSugar: 118,
      bloodSugarContext: 'post_meal',
      heartRate: 70,
      sleepHours: 7.2,
      exerciseType: '러닝',
      exerciseMinutes: 35,
      medicationTaken: true,
      medicationNote: '아침 혈압약',
      conditionRating: 'good',
      conditionNote: '저녁 러닝 후 개운함',
    },
    {
      recordedAt: formatMonthOffsetDate(2, 12, '08:10'),
      inputSource: 'voice',
      transcript: '체중 65.9키로 혈압 122에 79 공복 혈당 98 수면 7.5시간 요가 40분',
      weightKg: 65.9,
      systolic: 122,
      diastolic: 79,
      bloodSugar: 98,
      bloodSugarContext: 'fasting',
      heartRate: 69,
      sleepHours: 7.5,
      exerciseType: '요가',
      exerciseMinutes: 40,
      medicationTaken: true,
      medicationNote: '혈압약, 오메가3',
      conditionRating: 'good',
      conditionNote: '수면 질이 좋아져 컨디션 최상',
    },
    {
      recordedAt: formatMonthOffsetDate(1, 8, '08:20'),
      inputSource: 'voice',
      transcript: '몸무게 65.2키로 혈압 120에 78 심박수 68 공복 혈당 96 7시간 반 잤고 산책 30분',
      weightKg: 65.2,
      systolic: 120,
      diastolic: 78,
      bloodSugar: 96,
      bloodSugarContext: 'fasting',
      heartRate: 68,
      sleepHours: 7.5,
      exerciseType: '산책',
      exerciseMinutes: 30,
      medicationTaken: true,
      medicationNote: '혈압약 복용 완료',
      conditionRating: 'good',
      conditionNote: '혈압이 안정적으로 유지됨',
    },
    {
      recordedAt: formatMonthOffsetDate(1, 22, '08:00'),
      inputSource: 'voice',
      transcript: '오늘 체중 64.9키로 혈압 119에 77 수면 6시간 피곤함',
      weightKg: 64.9,
      systolic: 119,
      diastolic: 77,
      bloodSugar: 99,
      bloodSugarContext: 'fasting',
      heartRate: 71,
      sleepHours: 6.0,
      exerciseType: '걷기',
      exerciseMinutes: 20,
      medicationTaken: true,
      medicationNote: '아침 혈압약',
      conditionRating: 'tired',
      conditionNote: '늦게 잠들어 약간 나른함',
    },
    {
      recordedAt: formatMonthOffsetDate(0, Math.max(1, new Date().getDate() - 3), '08:15'),
      inputSource: 'voice',
      transcript: '몸무게 64.5키로 혈압 118에 76 공복 혈당 94 심박수 67 수면 7.5시간 헬스 45분',
      weightKg: 64.5,
      systolic: 118,
      diastolic: 76,
      bloodSugar: 94,
      bloodSugarContext: 'fasting',
      heartRate: 67,
      sleepHours: 7.5,
      exerciseType: '헬스',
      exerciseMinutes: 45,
      medicationTaken: true,
      medicationNote: '혈압약, 종합비타민',
      conditionRating: 'good',
      conditionNote: '꾸준한 운동 덕분에 몸이 가벼움',
    },
    {
      recordedAt: formatMonthOffsetDate(0, Math.max(1, new Date().getDate() - 1), '08:10'),
      inputSource: 'voice',
      transcript: '어제 체중 64.2키로 혈압 117에 75 공복 혈당 93 8시간 푹 자고 30분 걷기 했어',
      weightKg: 64.2,
      systolic: 117,
      diastolic: 75,
      bloodSugar: 93,
      bloodSugarContext: 'fasting',
      heartRate: 66,
      sleepHours: 8.0,
      exerciseType: '걷기',
      exerciseMinutes: 30,
      medicationTaken: true,
      medicationNote: '아침 혈압약',
      conditionRating: 'good',
      conditionNote: '충분한 수면으로 하루 컨디션 매우 좋음',
    },
  ];

  try {
    const batch = writeBatch(db);
    for (const item of samples) {
      const sanitized = sanitizeDraft(item);
      const ref = doc(collection(db, 'users', uid, 'records'));
      batch.set(ref, {
        userId: uid,
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'users', uid), {
      sampleSeeded: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
