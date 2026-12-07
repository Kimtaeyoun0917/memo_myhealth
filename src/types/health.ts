import type { Timestamp } from 'firebase/firestore';

export type HealthCategory =
  | 'weight'
  | 'blood_pressure'
  | 'blood_sugar'
  | 'heart_rate'
  | 'sleep'
  | 'exercise'
  | 'medication'
  | 'condition';

export type InputSource = 'voice' | 'text' | 'manual';
export type BloodSugarContext = 'fasting' | 'post_meal' | 'random';
export type ConditionRating = 'good' | 'normal' | 'tired' | 'bad';

export const ALLOWED_CATEGORIES: readonly HealthCategory[] = [
  'weight',
  'blood_pressure',
  'blood_sugar',
  'heart_rate',
  'sleep',
  'exercise',
  'medication',
  'condition',
] as const;

export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  monthKeyPattern: /^[0-9]{4}-[0-9]{2}$/,
  recordedAtPattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}(:[0-9]{2})?(\.[0-9]{1,3})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$/,
  displayNameMax: 100,
  transcriptMax: 1000,
  exerciseTypeMax: 80,
  medicationNoteMax: 200,
  conditionNoteMax: 500,
  categoriesMax: 8,
  weightMin: 20,
  weightMax: 300,
  systolicMin: 50,
  systolicMax: 260,
  diastolicMin: 30,
  diastolicMax: 180,
  bloodSugarMin: 20,
  bloodSugarMax: 600,
  heartRateMin: 30,
  heartRateMax: 220,
  sleepMin: 0,
  sleepMax: 24,
  exerciseMin: 0,
  exerciseMax: 1440,
} as const;

export const CATEGORY_META: Record<
  HealthCategory,
  { label: string; shortLabel: string; color: string; bgSoft: string }
> = {
  weight: {
    label: '체중',
    shortLabel: '체중',
    color: '#5C9B82',
    bgSoft: '#EEF6F2',
  },
  blood_pressure: {
    label: '혈압',
    shortLabel: '혈압',
    color: '#D97882',
    bgSoft: '#FCEFF0',
  },
  blood_sugar: {
    label: '혈당',
    shortLabel: '혈당',
    color: '#E5A072',
    bgSoft: '#FDF3EC',
  },
  heart_rate: {
    label: '심박수',
    shortLabel: '심박수',
    color: '#8B84C7',
    bgSoft: '#F2F1FA',
  },
  sleep: {
    label: '수면',
    shortLabel: '수면',
    color: '#6C9BC4',
    bgSoft: '#EEF5FA',
  },
  exercise: {
    label: '운동',
    shortLabel: '운동',
    color: '#D4A259',
    bgSoft: '#FBF5EA',
  },
  medication: {
    label: '복약',
    shortLabel: '복약',
    color: '#9D7EA8',
    bgSoft: '#F6F1F8',
  },
  condition: {
    label: '컨디션',
    shortLabel: '컨디션',
    color: '#DF6E60',
    bgSoft: '#FBECE9',
  },
};

export interface HealthRecordDraft {
  recordedAt: string; // YYYY-MM-DDTHH:mm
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
}

export interface HealthRecord extends HealthRecordDraft {
  id: string;
  userId: string;
  monthKey: string;
  categories: HealthCategory[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  targetWeightKg: number | null;
  targetSleepHours: number | null;
  sampleSeeded: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ParsedHealthResponse {
  transcript: string;
  summary: string;
  extracted: HealthRecordDraft;
  categories: HealthCategory[];
}

export interface MonthlySummary {
  monthKey: string;
  label: string;
  recordCount: number;
  avgWeightKg: number | null;
  minWeightKg: number | null;
  maxWeightKg: number | null;
  avgSystolic: number | null;
  avgDiastolic: number | null;
  avgBloodSugar: number | null;
  avgHeartRate: number | null;
  avgSleepHours: number | null;
  totalExerciseMinutes: number;
  medicationDays: number;
}
