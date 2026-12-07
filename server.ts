import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY 환경 변수가 설정되어 있지 않습니다. Settings > Secrets 패널을 확인해 주세요.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const HEALTH_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    recordedAt: {
      type: Type.STRING,
      description:
        'Measurement date and time in YYYY-MM-DDTHH:mm format. Resolve relative Korean dates like 오늘, 어제, 그제, 아침, 저녁 against the provided referenceNow. If not mentioned, use referenceNow.',
    },
    summary: {
      type: Type.STRING,
      description: 'Warm, concise 1-sentence Korean confirmation summarizing all extracted metrics.',
    },
    weightKg: {
      type: Type.NUMBER,
      nullable: true,
      description: 'Body weight in kilograms (20-300). Null if not mentioned.',
    },
    systolic: {
      type: Type.INTEGER,
      nullable: true,
      description: 'Systolic (upper) blood pressure in mmHg (50-260). Null if not mentioned.',
    },
    diastolic: {
      type: Type.INTEGER,
      nullable: true,
      description: 'Diastolic (lower) blood pressure in mmHg (30-180). Null if not mentioned.',
    },
    bloodSugar: {
      type: Type.INTEGER,
      nullable: true,
      description: 'Blood glucose level in mg/dL (20-600). Null if not mentioned.',
    },
    bloodSugarContext: {
      type: Type.STRING,
      nullable: true,
      enum: ['fasting', 'post_meal', 'random'],
      description: 'fasting for 공복/식전, post_meal for 식후, random otherwise. Null if bloodSugar is null.',
    },
    heartRate: {
      type: Type.INTEGER,
      nullable: true,
      description: 'Heart rate / pulse in bpm (30-220). Null if not mentioned.',
    },
    sleepHours: {
      type: Type.NUMBER,
      nullable: true,
      description: 'Sleep duration in hours (0-24, e.g. 7.5 for 7시간 반). Null if not mentioned.',
    },
    exerciseType: {
      type: Type.STRING,
      nullable: true,
      description: 'Short Korean name of exercise (e.g. 걷기, 러닝, 요가, 헬스, 수영). Null if not mentioned.',
    },
    exerciseMinutes: {
      type: Type.INTEGER,
      nullable: true,
      description: 'Exercise duration in minutes (0-1440). Null if not mentioned.',
    },
    medicationTaken: {
      type: Type.BOOLEAN,
      nullable: true,
      description: 'True if user took medication, false if explicitly skipped/missed, null if not mentioned.',
    },
    medicationNote: {
      type: Type.STRING,
      nullable: true,
      description: 'Name or detail of medication mentioned in Korean (max 200 chars). Null if not mentioned.',
    },
    conditionRating: {
      type: Type.STRING,
      nullable: true,
      enum: ['good', 'normal', 'tired', 'bad'],
      description: 'Overall daily condition inferred from speech: good(좋음/상쾌), normal(보통/무난), tired(피곤/나른), bad(안좋음/두통/어지러움). Null if not mentioned.',
    },
    conditionNote: {
      type: Type.STRING,
      nullable: true,
      description: 'Any symptom, mood, or general health memo in Korean (max 500 chars). Null if not mentioned.',
    },
  },
  required: ['recordedAt', 'summary'],
};

function clampNumber(val: unknown, min: number, max: number, round = false): number | null {
  if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return round ? Math.round(val) : Math.round(val * 10) / 10;
}

function normalizeRecordedAt(raw: unknown, fallbackNow: string): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw.trim())) {
    return raw.trim().slice(0, 16);
  }
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return `${raw.trim()}T09:00`;
  }
  return fallbackNow.slice(0, 16);
}

function deriveCategories(extracted: {
  weightKg: number | null;
  systolic: number | null;
  diastolic: number | null;
  bloodSugar: number | null;
  heartRate: number | null;
  sleepHours: number | null;
  exerciseType: string | null;
  exerciseMinutes: number | null;
  medicationTaken: boolean | null;
  medicationNote: string | null;
  conditionRating: string | null;
  conditionNote: string | null;
}): string[] {
  const cats: string[] = [];
  if (extracted.weightKg !== null) cats.push('weight');
  if (extracted.systolic !== null || extracted.diastolic !== null) cats.push('blood_pressure');
  if (extracted.bloodSugar !== null) cats.push('blood_sugar');
  if (extracted.heartRate !== null) cats.push('heart_rate');
  if (extracted.sleepHours !== null) cats.push('sleep');
  if (extracted.exerciseType || extracted.exerciseMinutes !== null) cats.push('exercise');
  if (extracted.medicationTaken !== null || extracted.medicationNote) cats.push('medication');
  if (extracted.conditionRating || extracted.conditionNote) cats.push('condition');
  return cats;
}

async function parseHealthTextWithGemini(
  text: string,
  referenceNow: string,
  inputSource: 'voice' | 'text',
) {
  const ai = getGeminiClient();

  const systemInstruction = [
    '당신은 한국어 건강 기록 전문 구조화 파서입니다.',
    '사용자가 말하거나 입력한 자연어 문장에서 건강 지표와 측정 날짜·시간을 정확하게 추출하여 지정된 JSON 스키마로만 반환하세요.',
    '규칙:',
    '- 언급되지 않은 항목은 반드시 null로 두세요. 절대 수치를 추측하거나 임의로 생성하지 마세요.',
    '- 혈압은 보통 높은 숫자가 수축기(systolic), 낮은 숫자가 이완기(diastolic)입니다. 예: "120에 80", "118/76", "혈압 125 82".',
    '- 소수점 체중("64점 2키로", "64.2kg")을 정확히 숫자로 변환하세요.',
    '- 날짜가 "어제", "그제", "3월 5일 아침"처럼 말해진 경우 기준 현재 시각(referenceNow)을 바탕으로 YYYY-MM-DDTHH:mm 형식으로 계산하세요. 아침=08:00, 점심=12:30, 저녁=19:00, 밤=22:00 정도로 자연스럽게 반영하세요.',
    '- summary는 추출된 내용을 따뜻하고 간결한 1문장 한국어로 요약하세요.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `기준 현재 시각(referenceNow): ${referenceNow}\n사용자 입력 문장: "${text}"`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: HEALTH_EXTRACTION_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Record<string, unknown>;

  const bloodSugar = clampNumber(parsed.bloodSugar, 20, 600, true);
  const validContexts = ['fasting', 'post_meal', 'random'];
  const bloodSugarContext =
    bloodSugar !== null &&
    typeof parsed.bloodSugarContext === 'string' &&
    validContexts.includes(parsed.bloodSugarContext)
      ? parsed.bloodSugarContext
      : bloodSugar !== null
        ? 'random'
        : null;

  const validRatings = ['good', 'normal', 'tired', 'bad'];
  const conditionRating =
    typeof parsed.conditionRating === 'string' && validRatings.includes(parsed.conditionRating)
      ? parsed.conditionRating
      : null;

  let systolic = clampNumber(parsed.systolic, 50, 260, true);
  let diastolic = clampNumber(parsed.diastolic, 30, 180, true);
  if (systolic !== null && diastolic !== null && systolic < diastolic) {
    const tmp = systolic;
    systolic = diastolic;
    diastolic = tmp;
  }

  const exerciseType =
    typeof parsed.exerciseType === 'string' && parsed.exerciseType.trim()
      ? parsed.exerciseType.trim().slice(0, 80)
      : null;
  const medicationNote =
    typeof parsed.medicationNote === 'string' && parsed.medicationNote.trim()
      ? parsed.medicationNote.trim().slice(0, 200)
      : null;
  const conditionNote =
    typeof parsed.conditionNote === 'string' && parsed.conditionNote.trim()
      ? parsed.conditionNote.trim().slice(0, 500)
      : null;

  const extracted = {
    recordedAt: normalizeRecordedAt(parsed.recordedAt, referenceNow),
    inputSource,
    transcript: text.trim().slice(0, 1000),
    weightKg: clampNumber(parsed.weightKg, 20, 300, false),
    systolic,
    diastolic,
    bloodSugar,
    bloodSugarContext,
    heartRate: clampNumber(parsed.heartRate, 30, 220, true),
    sleepHours: clampNumber(parsed.sleepHours, 0, 24, false),
    exerciseType,
    exerciseMinutes: clampNumber(parsed.exerciseMinutes, 0, 1440, true),
    medicationTaken: typeof parsed.medicationTaken === 'boolean' ? parsed.medicationTaken : null,
    medicationNote,
    conditionRating,
    conditionNote,
  };

  const categories = deriveCategories(extracted);
  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : categories.length > 0
        ? '건강 수치가 항목별로 자동 분류되었습니다.'
        : '인식된 건강 수치가 없습니다. 수치를 포함해 다시 말씀해 주세요.';

  return {
    transcript: extracted.transcript,
    summary,
    extracted,
    categories,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Text / Web Speech API transcript -> Structured JSON health extraction
  app.post('/api/parse-health', async (req, res) => {
    try {
      const { text, referenceNow, inputSource } = req.body as {
        text?: string;
        referenceNow?: string;
        inputSource?: 'voice' | 'text';
      };

      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: '분석할 텍스트를 입력해 주세요.' });
        return;
      }

      if (text.length > 1500) {
        res.status(400).json({ error: '입력 문장이 너무 깁니다. 1,500자 이내로 입력해 주세요.' });
        return;
      }

      const nowIso =
        typeof referenceNow === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(referenceNow)
          ? referenceNow
          : new Date().toISOString().slice(0, 16);

      const source = inputSource === 'voice' ? 'voice' : 'text';
      const result = await parseHealthTextWithGemini(text.trim(), nowIso, source);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : '건강 문장 분석 중 오류가 발생했습니다.';
      console.error('POST /api/parse-health error:', err);
      res.status(500).json({ error: message });
    }
  });

  // 2. Audio recording fallback (MediaRecorder base64 -> gemini-3.5-transcribe -> structured JSON)
  app.post('/api/voice/parse', async (req, res) => {
    try {
      const { audioBase64, mimeType, referenceNow } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        referenceNow?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: '음성 데이터가 비어 있습니다.' });
        return;
      }

      const allowedMime = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/mp3'];
      const cleanMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim() : 'audio/webm';
      const safeMime = allowedMime.includes(cleanMime) ? cleanMime : 'audio/webm';

      const ai = getGeminiClient();
      const transcribeResp = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: audioBase64,
              },
            },
            {
              text: 'Transcribe this Korean health log audio accurately, preserving all numbers, decimals, dates, blood pressure readings, and medication or exercise names.',
            },
          ],
        },
      });

      const transcript = (transcribeResp.text ?? '').trim();
      if (!transcript) {
        res.status(422).json({ error: '음성에서 텍스트를 인식하지 못했습니다. 조금 더 또렷하게 말씀해 주세요.' });
        return;
      }

      const nowIso =
        typeof referenceNow === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(referenceNow)
          ? referenceNow
          : new Date().toISOString().slice(0, 16);

      const result = await parseHealthTextWithGemini(transcript, nowIso, 'voice');
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : '음성 인식 및 분석 중 오류가 발생했습니다.';
      console.error('POST /api/voice/parse error:', err);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
