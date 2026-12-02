import * as XLSX from 'xlsx';
import { prisma } from '@/lib/prisma';
import { getUtcMonthBounds, toUtcNoonFromYmd } from '@/lib/attendanceDate';
import {
    resolveInstructorUser,
    syncMultipleStudentsDepositsAndBillings
} from '@/lib/depositBillingSync';

export interface AttendanceExcelFileResult {
    fileName: string;
    instructorName: string;
    matchedStudentCount: number;
    presentCount: number;
    absentCount: number;
    excusedCount: number;
    totalSavedDays: number;
    skippedStudentNames: string[];
    sheetsProcessed: string[];
}

function normalizeStudentName(raw: string): string {
    let s = String(raw || '')
        .replace(/\s+/g, '')
        .trim();
    if (s === '이헤영') s = '이혜영';
    return s;
}

function parseYearMonthText(text: string): { year: number; month: number } | null {
    const m = String(text || '').match(/(\d{2,4})\s*년\s*(\d{1,2})\s*월/);
    if (!m) return null;
    let year = Number(m[1]);
    if (year < 100) year += 2000;
    const month = Number(m[2]);
    if (month < 1 || month > 12) return null;
    return { year, month };
}

function detectInstructorFromWorkbook(
    wb: XLSX.WorkBook,
    fileName: string,
    instructors: { id: string; name: string }[]
): { id: string; name: string } | null {
    const fn = fileName.normalize('NFC');
    const fnLower = fn.toLowerCase();

    if (fnLower.includes('thomas') || fn.includes('토마스')) {
        const hit = resolveInstructorUser('토마스', instructors);
        if (hit) return hit;
    }
    if (fn.includes('유재숙')) {
        const hit = resolveInstructorUser('유재숙(수학)', instructors);
        if (hit) return hit;
    }
    if (fn.includes('강용구')) {
        const hit = resolveInstructorUser('강용구', instructors);
        if (hit) return hit;
    }
    if (fn.includes('최남규')) {
        const hit = resolveInstructorUser('최남규', instructors);
        if (hit) return hit;
    }

    for (const inst of instructors) {
        const baseName = inst.name.replace(/\(.*?\)/g, '').trim();
        if (baseName && fn.includes(baseName)) {
            return inst;
        }
    }

    // 파일명에 강사명이 없을 경우 첫 시트(총학생현황)의 '강사' 컬럼에서 추출
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    if (firstSheet) {
        const rows: any[][] = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
        let instCol = -1;
        let headerRow = -1;
        for (let r = 0; r < Math.min(10, rows.length); r++) {
            const idx = rows[r]?.findIndex((c: any) => String(c ?? '').trim() === '강사') ?? -1;
            if (idx >= 0) {
                instCol = idx;
                headerRow = r;
                break;
            }
        }
        if (instCol >= 0) {
            for (let r = headerRow + 1; r < Math.min(headerRow + 20, rows.length); r++) {
                const candidate = String(rows[r]?.[instCol] ?? '').trim();
                const hit = resolveInstructorUser(candidate, instructors);
                if (hit) return hit;
            }
        }
    }

    return null;
}

function resolveCrossSheetStudentName(
    wb: XLSX.WorkBook,
    sheet: XLSX.WorkSheet,
    rowIndex0: number,
    colIndex0: number,
    fallbackVal: any
): string {
    const raw = String(fallbackVal ?? '').trim();
    if (raw && raw !== '0' && raw !== 'NaN' && !raw.startsWith('#')) {
        return raw;
    }
    const addr = XLSX.utils.encode_cell({ r: rowIndex0, c: colIndex0 });
    const cell = sheet[addr];
    if (cell?.f) {
        // 예: 총학생현황!B5 또는 '총학생현황'!B5
        const fm = String(cell.f).match(/^'?([^'!]+)'?!([A-Z]+\d+)$/i);
        if (fm) {
            const refSheet = wb.Sheets[fm[1]];
            const refCell = refSheet?.[fm[2].toUpperCase()];
            if (refCell && refCell.v !== undefined) {
                const refStr = String(refCell.v).trim();
                if (refStr && refStr !== '0' && !refStr.startsWith('#')) {
                    return refStr;
                }
            }
        }
    }
    return raw;
}

/**
 * 출결 엑셀 파일(단일 또는 복수)에서 **오직 일별 출결(출석/결석/공결) 데이터만** 추출하여
 * 기존 DB에 등록된 해당 강사의 수강생(Enrollment)에 반영하고 청구 회차를 동기화합니다.
 * 학생 인적사항, 수강료/입금내역, 과목명, 강사 비율 등 출결 외 데이터는 일절 생성하거나 수정하지 않습니다.
 */
export async function importAttendanceExcelBuffers(
    files: { buffer: Buffer; fileName: string; instructorId?: string }[],
    creatorId?: string | null
): Promise<{
    results: AttendanceExcelFileResult[];
    totalSavedDays: number;
    totalMatchedStudents: number;
}> {
    const instructors = await prisma.user.findMany({
        where: { role: 'INSTRUCTOR' },
        select: { id: true, name: true }
    });

    const allEnrollments = await prisma.enrollment.findMany({
        include: {
            student: { select: { id: true, name: true } },
            instructor: { select: { id: true, name: true } }
        }
    });

    const results: AttendanceExcelFileResult[] = [];
    const affectedStudentIds = new Set<string>();
    const globalMatchedStudentIds = new Set<string>();

    // 월별 교체 대상 그룹: key = `${year}-${month}` -> Set<enrollmentId>
    const monthReplaceEnrollments = new Map<string, Set<string>>();
    // 최종 저장할 일별 출결 맵: key = `${enrollmentId}|${yyyy-MM-dd}` -> status
    const finalDailyStatusMap = new Map<string, { enrollmentId: string; ymd: string; status: string }>();

    for (const fileItem of files) {
        const wb = XLSX.read(fileItem.buffer, { type: 'buffer', cellFormula: true });

        let instructor = fileItem.instructorId
            ? instructors.find((i) => i.id === fileItem.instructorId) || null
            : null;
        if (!instructor) {
            instructor = detectInstructorFromWorkbook(wb, fileItem.fileName, instructors);
        }

        if (!instructor) {
            throw new Error(
                `"${fileItem.fileName}" 파일에서 담당 강사를 식별할 수 없습니다. 파일명에 강사명(유재숙, 강용구, 최남규, 토마스/Thomas)이 포함되어 있는지 확인하거나 강사를 직접 선택해주세요.`
            );
        }

        const instEnrollments = allEnrollments.filter((e) => e.instructorId === instructor!.id);

        const matchedStudentsInFile = new Set<string>();
        const skippedNamesInFile = new Set<string>();
        const sheetsProcessed: string[] = [];
        let filePresent = 0;
        let fileAbsent = 0;
        let fileExcused = 0;

        for (const sheetName of wb.SheetNames) {
            if (sheetName.includes('총')) continue;

            const sheet = wb.Sheets[sheetName];
            if (!sheet) continue;

            const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
            if (rows.length < 4) continue;

            let dayHeaderRowIdx = -1;
            let studentHeaderRowIdx = -1;
            let studentNameColIdx = 1;

            for (let r = 0; r < Math.min(12, rows.length); r++) {
                const rowStrs = (rows[r] || []).map((c: any) => String(c ?? '').trim());
                if (dayHeaderRowIdx === -1 && rowStrs.includes('일자')) {
                    dayHeaderRowIdx = r;
                }
                if (studentHeaderRowIdx === -1) {
                    const nameIdx = rowStrs.findIndex(
                        (c: string) => c.replace(/\s+/g, '') === '학생이름'
                    );
                    if (nameIdx >= 0) {
                        studentHeaderRowIdx = r;
                        studentNameColIdx = nameIdx;
                    }
                }
            }

            if (dayHeaderRowIdx === -1 || studentHeaderRowIdx === -1) continue;

            // 시트 탭 이름에서 우선 연/월 추출 (복사 시트 셀 오기재 방지)
            let ym = parseYearMonthText(sheetName);
            if (!ym) {
                for (let r = 0; r <= studentHeaderRowIdx; r++) {
                    const joined = (rows[r] || []).slice(0, 6).join(' ');
                    ym = parseYearMonthText(joined);
                    if (ym) break;
                }
            }
            if (!ym) continue;

            const dayCols: Record<number, number> = {};
            const dayHeaderRow = rows[dayHeaderRowIdx] || [];
            for (let c = 0; c < dayHeaderRow.length; c++) {
                const num = Number(String(dayHeaderRow[c] ?? '').trim());
                if (Number.isInteger(num) && num >= 1 && num <= 31 && dayCols[num] === undefined) {
                    dayCols[num] = c;
                }
            }

            const maxDayInMonth = new Date(Date.UTC(ym.year, ym.month, 0)).getUTCDate();
            const startRow = Math.max(dayHeaderRowIdx, studentHeaderRowIdx) + 1;
            const sheetDailyMap = new Map<
                string,
                { enrollmentId: string; studentId: string; ymd: string; status: string }
            >();

            for (let r = startRow; r < rows.length; r++) {
                const row = rows[r];
                if (!row) continue;

                const col0 = String(row[0] ?? '').trim();
                const resolvedName = resolveCrossSheetStudentName(
                    wb,
                    sheet,
                    r,
                    studentNameColIdx,
                    row[studentNameColIdx]
                );

                if (
                    col0.includes('합계') ||
                    col0.includes('총계') ||
                    resolvedName.includes('합계') ||
                    resolvedName.includes('총계')
                ) {
                    break;
                }

                if (
                    !resolvedName ||
                    resolvedName === '0' ||
                    resolvedName === 'NaN' ||
                    resolvedName.startsWith('#') ||
                    /\d{2,4}\s*년\s*\d{1,2}\s*월/.test(resolvedName)
                ) {
                    continue;
                }

                const dayMarks: { day: number; status: string }[] = [];
                for (let d = 1; d <= maxDayInMonth; d++) {
                    const colIdx = dayCols[d];
                    if (colIdx === undefined) continue;
                    const cellVal = String(row[colIdx] ?? '').trim();
                    if (!cellVal) continue;

                    const upper = cellVal.toUpperCase();
                    if (cellVal === '1' || upper === 'O' || cellVal === '◯' || cellVal === '출석') {
                        dayMarks.push({ day: d, status: 'PRESENT' });
                    } else if (
                        cellVal === '0' ||
                        upper === 'X' ||
                        cellVal === '✕' ||
                        cellVal === '결석'
                    ) {
                        dayMarks.push({ day: d, status: 'ABSENT' });
                    } else if (cellVal === '△' || cellVal === '공결' || cellVal === '병결') {
                        dayMarks.push({ day: d, status: 'EXCUSED' });
                    }
                }

                if (dayMarks.length === 0) continue;

                const normName = normalizeStudentName(resolvedName);
                let matchedEnrollment = instEnrollments.find(
                    (e) => normalizeStudentName(e.student.name) === normName
                );

                // 동명이인/과목 구분 표기(예: 강민혁_중수, 강민혁_영) 대응
                if (!matchedEnrollment && normName === '강민혁') {
                    if (instructor.name === '유재숙(수학)') {
                        matchedEnrollment = instEnrollments.find(
                            (e) => normalizeStudentName(e.student.name) === '강민혁_중수'
                        );
                    } else if (instructor.name === '토마스') {
                        matchedEnrollment = instEnrollments.find(
                            (e) =>
                                normalizeStudentName(e.student.name) === '강민혁' ||
                                normalizeStudentName(e.student.name) === '강민혁_영'
                        );
                    }
                }

                if (!matchedEnrollment) {
                    skippedNamesInFile.add(resolvedName);
                    continue;
                }

                matchedStudentsInFile.add(matchedEnrollment.student.id);
                globalMatchedStudentIds.add(matchedEnrollment.student.id);
                affectedStudentIds.add(matchedEnrollment.student.id);

                const ymKey = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
                if (!monthReplaceEnrollments.has(ymKey)) {
                    monthReplaceEnrollments.set(ymKey, new Set());
                }
                monthReplaceEnrollments.get(ymKey)!.add(matchedEnrollment.id);

                for (const dm of dayMarks) {
                    const ymd = `${ym.year}-${String(ym.month).padStart(2, '0')}-${String(
                        dm.day
                    ).padStart(2, '0')}`;
                    const cellKey = `${matchedEnrollment.id}|${ymd}`;
                    const prev = sheetDailyMap.get(cellKey);

                    // 하루 단위 통합: 동일 학생이 같은 날 2행(패키지 전환/다과목)에 기록된 경우 출석(PRESENT) 우선 반영
                    if (
                        !prev ||
                        dm.status === 'PRESENT' ||
                        (dm.status === 'EXCUSED' && prev.status === 'ABSENT')
                    ) {
                        sheetDailyMap.set(cellKey, {
                            enrollmentId: matchedEnrollment.id,
                            studentId: matchedEnrollment.student.id,
                            ymd,
                            status: dm.status
                        });
                    }
                }
            }

            if (sheetDailyMap.size > 0) {
                sheetsProcessed.push(sheetName);
                for (const [k, v] of sheetDailyMap.entries()) {
                    finalDailyStatusMap.set(k, {
                        enrollmentId: v.enrollmentId,
                        ymd: v.ymd,
                        status: v.status
                    });
                    if (v.status === 'PRESENT') filePresent += 1;
                    else if (v.status === 'ABSENT') fileAbsent += 1;
                    else if (v.status === 'EXCUSED') fileExcused += 1;
                }
            }
        }

        results.push({
            fileName: fileItem.fileName,
            instructorName: instructor.name,
            matchedStudentCount: matchedStudentsInFile.size,
            presentCount: filePresent,
            absentCount: fileAbsent,
            excusedCount: fileExcused,
            totalSavedDays: filePresent + fileAbsent + fileExcused,
            skippedStudentNames: Array.from(skippedNamesInFile),
            sheetsProcessed
        });
    }

    // 1. 업로드된 시트가 존재하는 (연월, 수강생) 구간 기존 출결 일괄 정리 후 최신 일별 출결 삽입
    for (const [ymKey, enrollmentIdSet] of monthReplaceEnrollments.entries()) {
        const [y, m] = ymKey.split('-').map(Number);
        const { start, end } = getUtcMonthBounds(y, m);
        await prisma.attendance.deleteMany({
            where: {
                enrollmentId: { in: Array.from(enrollmentIdSet) },
                date: { gte: start, lte: end }
            }
        });
    }

    const rowsToInsert = Array.from(finalDailyStatusMap.values()).map((item) => ({
        enrollmentId: item.enrollmentId,
        date: toUtcNoonFromYmd(item.ymd),
        status: item.status,
        method: 'EXCEL_UPLOAD',
        creatorId: creatorId || null
    }));

    const CHUNK_SIZE = 1000;
    for (let i = 0; i < rowsToInsert.length; i += CHUNK_SIZE) {
        await prisma.attendance.createMany({
            data: rowsToInsert.slice(i, i + CHUNK_SIZE)
        });
    }

    // 2. 반영된 학생들의 월별 청구/잔여(이월) 회차 동기화
    if (affectedStudentIds.size > 0) {
        await syncMultipleStudentsDepositsAndBillings(Array.from(affectedStudentIds));
    }

    return {
        results,
        totalSavedDays: rowsToInsert.length,
        totalMatchedStudents: globalMatchedStudentIds.size
    };
}
