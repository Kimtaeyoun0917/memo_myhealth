"""
온기록 (OnRecord) — Python FastAPI 백엔드 건강 음성 텍스트 추출 및 DB 저장 모듈

Web Speech API에서 변환된 한국어 텍스트로부터 '몸무게', '혈압', '날짜', '혈당',
'심박수', '수면', '운동', '복약', '컨디션' 키워드와 수치를 추출하여 정형화된 JSON으로
변환하고 SQLite 데이터베이스에 영구 저장하는 독립 실행형 FastAPI 서버입니다.

실행 방법:
  pip install -r backend/requirements.txt
  uvicorn backend.health_parser:app --reload --port 8000
"""

from __future__ import annotations

import json
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

DB_PATH = Path(__file__).parent / "health_records.db"

app = FastAPI(
    title="온기록 건강 텍스트 파싱 API",
    version="1.0.0",
    description="Web Speech API 한국어 음성 텍스트에서 건강 키워드와 수치를 추출해 정형 JSON으로 저장합니다.",
)


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class ParseTextRequest(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=128)
    transcript: str = Field(..., min_length=1, max_length=1500)
    reference_now: Optional[str] = Field(
        default=None,
        description="기준 시각 (YYYY-MM-DDTHH:MM). 생략 시 서버 현재 시각 사용.",
    )
    input_source: Literal["voice", "text", "manual"] = "voice"


class StructuredHealthData(BaseModel):
    recorded_at: str
    month_key: str
    categories: list[str]
    weight_kg: Optional[float] = None
    systolic: Optional[int] = None
    diastolic: Optional[int] = None
    blood_sugar: Optional[int] = None
    blood_sugar_context: Optional[Literal["fasting", "post_meal", "random"]] = None
    heart_rate: Optional[int] = None
    sleep_hours: Optional[float] = None
    exercise_type: Optional[str] = None
    exercise_minutes: Optional[int] = None
    medication_taken: Optional[bool] = None
    medication_note: Optional[str] = None
    condition_rating: Optional[Literal["good", "normal", "tired", "bad"]] = None
    condition_note: Optional[str] = None
    transcript: str


class SavedHealthResponse(BaseModel):
    id: int
    user_id: str
    data: StructuredHealthData


# ---------------------------------------------------------------------------
# Database Layer (Parameterized SQLite)
# ---------------------------------------------------------------------------
@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS health_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                recorded_at TEXT NOT NULL,
                month_key TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_health_user_month ON health_records (user_id, month_key)"
        )


init_db()


# ---------------------------------------------------------------------------
# Korean Keyword & Value Extraction Engine
# ---------------------------------------------------------------------------
EXERCISE_KEYWORDS = [
    "걷기", "산책", "러닝", "조깅", "달리기", "요가", "필라테스",
    "헬스", "웨이트", "수영", "자전거", "등산", "스트레칭", "배드민턴", "테니스",
]


def extract_recorded_at(text: str, reference_dt: datetime) -> str:
    """'어제', '그제', '2026년 12월 5일', '12월 3일', '아침/점심/저녁' 등을 ISO 시각으로 해석합니다."""
    target = reference_dt

    # 명시적 연/월/일
    full_date = re.search(r"(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?", text)
    month_day = re.search(r"(\d{1,2})\s*월\s*(\d{1,2})\s*일", text)

    if full_date:
        year, month, day = map(int, full_date.groups())
        target = target.replace(year=year, month=min(12, max(1, month)), day=min(28, max(1, day)))
    elif month_day:
        month, day = map(int, month_day.groups())
        target = target.replace(month=min(12, max(1, month)), day=min(28, max(1, day)))
    elif "그제" in text or "그저께" in text:
        target = target - timedelta(days=2)
    elif "어제" in text:
        target = target - timedelta(days=1)

    # 시간대 보정
    hour_match = re.search(r"(오전|오후|아침|저녁|밤)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?", text)
    if hour_match:
        meridiem, raw_hour, raw_min = hour_match.groups()
        hour = int(raw_hour)
        minute = int(raw_min) if raw_min else 0
        if meridiem in ("오후", "저녁", "밤") and hour < 12:
            hour += 12
        target = target.replace(hour=min(23, hour), minute=min(59, minute))
    elif "아침" in text or "공복" in text:
        target = target.replace(hour=8, minute=0)
    elif "점심" in text:
        target = target.replace(hour=12, minute=30)
    elif "저녁" in text:
        target = target.replace(hour=19, minute=0)
    elif "밤" in text:
        target = target.replace(hour=22, minute=0)

    return target.strftime("%Y-%m-%dT%H:%M")


def parse_korean_health_text(text: str, reference_dt: datetime) -> StructuredHealthData:
    """한국어 자연어 문장에서 몸무게·혈압·날짜·혈당·심박수·수면·운동·복약·컨디션을 추출합니다."""
    normalized = text.replace("점 ", ".").replace("점", ".")
    recorded_at = extract_recorded_at(text, reference_dt)
    month_key = recorded_at[:7]

    # 1. 몸무게 / 체중 (kg)
    weight_kg: Optional[float] = None
    weight_match = re.search(
        r"(?:몸무게|체중)\s*(?:은|는|이|가|:)?\s*(\d{2,3}(?:\.\d{1,2})?)\s*(?:kg|키로|킬로)?|"
        r"(\d{2,3}(?:\.\d{1,2})?)\s*(?:kg|키로|킬로)",
        normalized,
        re.IGNORECASE,
    )
    if weight_match:
        raw_w = float(weight_match.group(1) or weight_match.group(2))
        if 20.0 <= raw_w <= 300.0:
            weight_kg = round(raw_w, 1)

    # 2. 혈압 (수축기 / 이완기 mmHg)
    systolic: Optional[int] = None
    diastolic: Optional[int] = None
    bp_match = re.search(
        r"혈압\s*(?:은|는|이|가|:)?\s*(\d{2,3})\s*(?:/|에|에서|,|\s+대\s+|\s+)\s*(\d{2,3})",
        normalized,
    )
    if not bp_match:
        bp_match = re.search(r"수축기\s*(\d{2,3}).*?이완기\s*(\d{2,3})", normalized)
    if bp_match:
        a, b = int(bp_match.group(1)), int(bp_match.group(2))
        hi, lo = max(a, b), min(a, b)
        if 50 <= hi <= 260 and 30 <= lo <= 180:
            systolic, diastolic = hi, lo

    # 3. 혈당 (mg/dL)
    blood_sugar: Optional[int] = None
    blood_sugar_context: Optional[Literal["fasting", "post_meal", "random"]] = None
    bs_match = re.search(
        r"(공복|식전|식후)?\s*혈당\s*(?:은|는|이|가|:)?\s*(\d{2,3})",
        normalized,
    )
    if bs_match:
        ctx_raw, val_raw = bs_match.groups()
        val = int(val_raw)
        if 20 <= val <= 600:
            blood_sugar = val
            if ctx_raw in ("공복", "식전") or "공복" in text:
                blood_sugar_context = "fasting"
            elif ctx_raw == "식후" or "식후" in text:
                blood_sugar_context = "post_meal"
            else:
                blood_sugar_context = "random"

    # 4. 심박수 / 맥박 (bpm)
    heart_rate: Optional[int] = None
    hr_match = re.search(r"(?:심박수|맥박)\s*(?:은|는|이|가|:)?\s*(\d{2,3})", normalized)
    if hr_match:
        hr_val = int(hr_match.group(1))
        if 30 <= hr_val <= 220:
            heart_rate = hr_val

    # 5. 수면 시간 (hr)
    sleep_hours: Optional[float] = None
    sleep_match = re.search(
        r"(?:수면|잠|잤|자고)\D{0,6}(\d{1,2}(?:\.\d)?)\s*시간(?:\s*(반|30분))?|"
        r"(\d{1,2}(?:\.\d)?)\s*시간(?:\s*(반|30분))?\s*(?:잤|수면|자고)",
        normalized,
    )
    if sleep_match:
        hrs_raw = sleep_match.group(1) or sleep_match.group(3)
        half_raw = sleep_match.group(2) or sleep_match.group(4)
        hrs = float(hrs_raw) + (0.5 if half_raw else 0.0)
        if 0.0 <= hrs <= 24.0:
            sleep_hours = round(hrs, 1)

    # 6. 운동 종류 및 시간 (min)
    exercise_type: Optional[str] = None
    exercise_minutes: Optional[int] = None
    for kw in EXERCISE_KEYWORDS:
        if kw in text:
            exercise_type = kw
            break
    ex_min_match = re.search(
        r"(?:운동|걷기|산책|러닝|조깅|요가|필라테스|헬스|수영|자전거|등산|스트레칭)\D{0,8}(\d{1,3})\s*분|"
        r"(\d{1,3})\s*분\s*(?:운동|걸었|걷기|산책|뛰었|러닝|요가|헬스|수영)",
        normalized,
    )
    if ex_min_match:
        mins = int(ex_min_match.group(1) or ex_min_match.group(2))
        if 0 <= mins <= 1440:
            exercise_minutes = mins
            if not exercise_type:
                exercise_type = "운동"

    # 7. 복약 여부 및 메모
    medication_taken: Optional[bool] = None
    medication_note: Optional[str] = None
    if re.search(r"약|복약|비타민|영양제", text):
        if re.search(r"안\s*먹|못\s*먹|빼먹|미복용|걸렀", text):
            medication_taken = False
        else:
            medication_taken = True
        med_match = re.search(r"([가-힣a-zA-Z0-9]+(?:약|비타민[A-Z0-9]*|영양제|오메가3))", text)
        medication_note = med_match.group(1) if med_match else "복약 기록"

    # 8. 컨디션
    condition_rating: Optional[Literal["good", "normal", "tired", "bad"]] = None
    condition_note: Optional[str] = None
    if re.search(r"상쾌|최상|개운|컨디션\s*좋|기분\s*좋", text):
        condition_rating = "good"
    elif re.search(r"피곤|나른|졸림|무거움", text):
        condition_rating = "tired"
    elif re.search(r"두통|어지럼|어지러|안\s*좋|아프|통증", text):
        condition_rating = "bad"
    elif re.search(r"무난|보통|괜찮", text):
        condition_rating = "normal"

    if condition_rating or re.search(r"컨디션|증상|두통|피곤", text):
        condition_note = text.strip()[:500]

    categories: list[str] = []
    if weight_kg is not None:
        categories.append("weight")
    if systolic is not None or diastolic is not None:
        categories.append("blood_pressure")
    if blood_sugar is not None:
        categories.append("blood_sugar")
    if heart_rate is not None:
        categories.append("heart_rate")
    if sleep_hours is not None:
        categories.append("sleep")
    if exercise_type or exercise_minutes is not None:
        categories.append("exercise")
    if medication_taken is not None or medication_note:
        categories.append("medication")
    if condition_rating or condition_note:
        categories.append("condition")

    return StructuredHealthData(
        recorded_at=recorded_at,
        month_key=month_key,
        categories=categories,
        weight_kg=weight_kg,
        systolic=systolic,
        diastolic=diastolic,
        blood_sugar=blood_sugar,
        blood_sugar_context=blood_sugar_context,
        heart_rate=heart_rate,
        sleep_hours=sleep_hours,
        exercise_type=exercise_type,
        exercise_minutes=exercise_minutes,
        medication_taken=medication_taken,
        medication_note=medication_note,
        condition_rating=condition_rating,
        condition_note=condition_note,
        transcript=text.strip()[:1000],
    )


# ---------------------------------------------------------------------------
# FastAPI Routes
# ---------------------------------------------------------------------------
@app.post("/api/health/parse-and-save", response_model=SavedHealthResponse)
def parse_and_save_health(req: ParseTextRequest):
    """Web Speech API 변환 텍스트에서 건강 수치를 추출하여 정형 JSON으로 DB에 저장합니다."""
    if req.reference_now:
        try:
            ref_dt = datetime.fromisoformat(req.reference_now[:16])
        except ValueError:
            ref_dt = datetime.now()
    else:
        ref_dt = datetime.now()

    structured = parse_korean_health_text(req.transcript, ref_dt)
    if not structured.categories:
        raise HTTPException(
            status_code=422,
            detail="텍스트에서 추출 가능한 건강 항목(몸무게, 혈압 등)을 찾지 못했습니다.",
        )

    now_iso = datetime.now().isoformat(timespec="seconds")
    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO health_records (user_id, recorded_at, month_key, payload_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                req.user_id,
                structured.recorded_at,
                structured.month_key,
                structured.model_dump_json(),
                now_iso,
            ),
        )
        record_id = int(cur.lastrowid)

    return SavedHealthResponse(id=record_id, user_id=req.user_id, data=structured)


@app.get("/api/health/records")
def list_health_records(
    user_id: str = Query(..., min_length=1, max_length=128),
    month_key: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
):
    """저장된 정형 JSON 건강 기록을 조회합니다."""
    with get_db() as conn:
        if month_key:
            rows = conn.execute(
                """
                SELECT id, user_id, recorded_at, month_key, payload_json
                FROM health_records
                WHERE user_id = ? AND month_key = ?
                ORDER BY recorded_at DESC
                """,
                (user_id, month_key),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, user_id, recorded_at, month_key, payload_json
                FROM health_records
                WHERE user_id = ?
                ORDER BY recorded_at DESC
                LIMIT 365
                """,
                (user_id,),
            ).fetchall()

    return [
        {
            "id": row["id"],
            "user_id": row["user_id"],
            "data": json.loads(row["payload_json"]),
        }
        for row in rows
    ]
