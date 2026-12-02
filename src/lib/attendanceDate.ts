/**
 * 하루 단위(YYYY-MM-DD) 출결 날짜 유틸리티
 * 모든 출결 날짜를 UTC 정오(12:00:00.000Z)로 정규화하여
 * UTC(서버), 베트남(UTC+7), 한국(UTC+9) 어느 시간대에서도 동일한 달력 날짜(YYYY-MM-DD)로 해석되도록 보장합니다.
 */

export function extractDateYmd(input: string | Date): string {
    if (typeof input === 'string') {
        const trimmed = input.trim();
        const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (ymdMatch) {
            return `${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}`;
        }
    }
    const d = input instanceof Date ? input : new Date(input);
    if (isNaN(d.getTime())) {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }
    // KST/VN 기준 달력 날짜 안전 추출 (UTC+7 기준: UTC 12:00Z -> 19:00, 일반 KST 자정 15:00Z -> 22:00? 주의!)
    // UTC 12:00Z로 저장된 레코드는 UTC 기준이나 KST(+9)/ICT(+7) 기준 모두 동일한 날짜입니다.
    // 과거/실시간 new Date()의 경우 베트남/한국 학원 현지 날짜(UTC+7)를 기준으로 추출합니다.
    const vnShifted = new Date(d.getTime() + 7 * 60 * 60 * 1000);
    const y = vnShifted.getUTCFullYear();
    const m = String(vnShifted.getUTCMonth() + 1).padStart(2, '0');
    const day = String(vnShifted.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function toUtcNoonFromYmd(ymd: string): Date {
    const m = ymd.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) {
        const fallbackYmd = extractDateYmd(new Date());
        return toUtcNoonFromYmd(fallbackYmd);
    }
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
}

export function normalizeToUtcNoon(input: string | Date): { ymd: string; date: Date; year: number; month: number; day: number } {
    const ymd = extractDateYmd(input);
    const [year, month, day] = ymd.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
    return { ymd, date, year, month, day };
}

export function getUtcDayBounds(ymd: string): { start: Date; end: Date } {
    const [year, month, day] = ymd.split('-').map(Number);
    // 전날 15:00Z(한국 00:00) ~ 당일 23:59:59.999Z?
    // 모든 신규/업로드 데이터는 12:00:00.000Z에 위치하므로 00:00:00.000Z ~ 23:59:59.999Z 범위에 정확히 속합니다.
    return {
        start: new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0)),
        end: new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999))
    };
}

export function getUtcMonthBounds(year: number, month: number): { start: Date; end: Date } {
    return {
        start: new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0)),
        end: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))
    };
}
