export const TARGET_ROUNDS = [1, 2, 3, 4];

export const WEEKDAY_ROUND_LABELS: Record<number, { pickUp: string; dropOff: string }> = {
    1: { pickUp: "15:40", dropOff: "17:35" },
    2: { pickUp: "16:40", dropOff: "19:05" },
    3: { pickUp: "18:30", dropOff: "20:45" },
    4: { pickUp: "20:30", dropOff: "22:10" }
};

export const WEEKEND_ROUND_LABELS: Record<number, { pickUp: string; dropOff: string }> = {
    1: { pickUp: "09:30", dropOff: "11:35" },
    2: { pickUp: "11:00", dropOff: "13:05" },
    3: { pickUp: "12:30", dropOff: "14:35" },
    4: { pickUp: "14:15", dropOff: "16:05" }
};

// 하위 호환용 기본 라벨 (평일 기준)
export const ROUND_LABELS = WEEKDAY_ROUND_LABELS;

export const VEHICLE_PHONES: Record<string, string> = {
    "1호 차량": "0397 262 759",
    "3호 차량": "0961 599 306",
    "5호 차량": "0327 968 083",
    "기타 차량": ""
};

export function getRoundLabels(dayOfWeek?: string | null): Record<number, { pickUp: string; dropOff: string }> {
    const day = (dayOfWeek || "").toUpperCase();
    if (day === "SAT" || day === "SUN") {
        return WEEKEND_ROUND_LABELS;
    }
    return WEEKDAY_ROUND_LABELS;
}

export const timeToMins = (t: string): number => {
    if (!t || !t.includes(":")) return -1;
    const [h, m] = t.trim().split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return -1;
    return h * 60 + m;
};

export function normalizeShuttleTime(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;

    if (typeof raw === "number" && raw >= 0 && raw < 1) {
        const totalSeconds = Math.round(raw * 24 * 3600);
        const h = Math.floor(totalSeconds / 3600) % 24;
        const m = Math.floor((totalSeconds % 3600) / 60);
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }

    const str = String(raw).trim();
    if (!str) return null;

    // Match "9:40", "09:40", "17:05:00", "9:40 AM", etc.
    const m = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
    if (!m) return null;

    let hour = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ampm = m[3]?.toUpperCase();

    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;

    if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
    return `${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export const getRoundByTime = (
    timeStr: string,
    runType: "PICKUP" | "DROPOFF" | string,
    dayOfWeek?: string | null,
    fallbackRound = 1
): number => {
    const mins = timeToMins(timeStr);
    if (mins < 0) {
        return TARGET_ROUNDS.includes(fallbackRound) ? fallbackRound : 1;
    }

    const day = (dayOfWeek || "").toUpperCase();
    const isWeekend = day === "SAT" || day === "SUN";

    // 토·일요일 오전~오후 수업 시간표 라운드 배정
    if (isWeekend) {
        if (runType === "PICKUP") {
            if (mins < 10 * 60 + 30) return 1; // 09:20 ~ 09:55
            if (mins < 12 * 60 + 0) return 2;  // 10:55 ~ 11:25
            if (mins < 13 * 60 + 30) return 3; // 12:20 ~ 12:50
            return 4;                          // 14:00 ~ 14:35+
        } else {
            if (mins < 12 * 60 + 20) return 1; // 11:35
            if (mins < 13 * 60 + 50) return 2; // 13:05
            if (mins < 15 * 60 + 20) return 3; // 14:35
            return 4;                          // 16:05+
        }
    }

    // 평일(월~금) 오후~야간 수업 시간표 라운드 배정
    if (runType === "PICKUP") {
        if (mins < 16 * 60 + 40) return 1; // ~ 16:39 (15:15, 15:40 등)
        if (mins < 18 * 60 + 0) return 2;  // 16:40 ~ 17:59 (16:55, 17:05, 17:20 등)
        if (mins < 20 * 60 + 0) return 3;  // 18:00 ~ 19:59 (18:25, 18:50, 19:00 등)
        return 4;                          // 20:00 ~ (20:30 등)
    } else {
        if (mins < 18 * 60 + 30) return 1; // ~ 18:29 (16:05, 17:35 등)
        if (mins < 20 * 60 + 0) return 2;  // 18:30 ~ 19:59 (19:05 등)
        if (mins < 21 * 60 + 25) return 3; // 20:00 ~ 21:24 (20:45 등)
        return 4;                          // 21:25 ~ (21:40, 22:10 등)
    }
};

export interface GroupedStopStudent {
    name: string;
    color: string;
    scheduleId?: string;
}

export interface GroupedShuttleStop<T> {
    key: string;
    time: string;
    locationName: string;
    students: GroupedStopStudent[];
    items: T[];
}

/**
 * 동일 시간 + 동일 정류장(locationName) 항목을 하나의 정류장 행으로 묶되,
 * 학생별 고유 배경색(강사 구분 색상)은 각각 그대로 유지합니다.
 */
export function groupShuttleStops<
    T extends {
        id?: string;
        time: string;
        locationName: string;
        students: string | null;
        color?: string | null;
        instructor?: { color: string | null } | null;
    }
>(stops: T[], defaultColor = "#E2E8F0"): GroupedShuttleStop<T>[] {
    const sorted = [...stops].sort((a, b) => a.time.localeCompare(b.time));
    const groups: GroupedShuttleStop<T>[] = [];

    for (const stop of sorted) {
        const cleanLoc = (stop.locationName || "").trim();
        const existing = groups.find(
            (g) => g.time === stop.time && g.locationName.trim() === cleanLoc
        );
        const bg = stop.color || stop.instructor?.color || defaultColor;
        const studentList: GroupedStopStudent[] = (stop.students || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((name) => ({
                name,
                color: bg,
                scheduleId: stop.id
            }));

        if (existing) {
            existing.items.push(stop);
            existing.students.push(...studentList);
        } else {
            groups.push({
                key: `${stop.time}|${cleanLoc}|${stop.id || groups.length}`,
                time: stop.time,
                locationName: cleanLoc,
                students: studentList,
                items: [stop]
            });
        }
    }

    return groups;
}
