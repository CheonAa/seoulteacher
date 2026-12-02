import { prisma } from '@/lib/prisma';
import { extractDateYmd } from '@/lib/attendanceDate';

export interface SplitMatchItem {
    studentId?: string;
    studentName: string;
    instructorId?: string;
    instructorName: string;
    amount: number;
}

const DEFAULT_INSTRUCTOR_SUBJECTS: Record<
    string,
    {
        subjectName: string;
        curriculum: string;
        period: string;
        gradeGroup: string;
        targetSessionsMonth: number;
        feePerSession: number;
    }
> = {
    '유재숙(수학)': {
        subjectName: '중등 수학',
        curriculum: 'KOREAN',
        period: 'SEMESTER',
        gradeGroup: 'MID',
        targetSessionsMonth: 8,
        feePerSession: 937500
    },
    '강용구': {
        subjectName: '고등 수학',
        curriculum: 'KOREAN',
        period: 'SEMESTER',
        gradeGroup: 'HIGH',
        targetSessionsMonth: 8,
        feePerSession: 1000000
    },
    '최남규': {
        subjectName: '인터수학',
        curriculum: 'INTERNATIONAL',
        period: 'SEMESTER',
        gradeGroup: 'G10_12',
        targetSessionsMonth: 8,
        feePerSession: 1562500
    },
    '토마스': {
        subjectName: '내신 영어',
        curriculum: 'KOREAN',
        period: 'SEMESTER',
        gradeGroup: 'MID',
        targetSessionsMonth: 8,
        feePerSession: 937500
    }
};

const NOISE_WORDS = new Set([
    'transfer',
    'chuyen tien',
    'chuyentien',
    'ibft',
    'napas',
    'shb',
    'shinhan',
    'tuition',
    'tuition fee',
    'fee',
    'math',
    'english',
    '서울학원',
    '학원비',
    '수업료',
    '수학수업료',
    '수학',
    '영어',
    '현금',
    '현금수납',
    '이체'
]);

export function resolveInstructorUser(
    rawNameOrId: string | null | undefined,
    instructors: { id: string; name: string }[]
): { id: string; name: string } | null {
    if (!rawNameOrId) return null;
    const trimmed = rawNameOrId.trim();
    if (!trimmed) return null;

    // 1. ID 매칭
    const byId = instructors.find((i) => i.id === trimmed);
    if (byId) return byId;

    // 2. 별칭 정규화 (Thomas -> 토마스, 유재숙 -> 유재숙(수학))
    let normalized = trimmed;
    if (/^thomas$/i.test(normalized)) normalized = '토마스';
    if (normalized === '유재숙') normalized = '유재숙(수학)';

    const exact = instructors.find(
        (i) => i.name.toLowerCase() === normalized.toLowerCase()
    );
    if (exact) return exact;

    const partial = instructors.find(
        (i) =>
            i.name.toLowerCase().includes(normalized.toLowerCase()) ||
            normalized.toLowerCase().includes(i.name.toLowerCase())
    );
    return partial || null;
}

export function extractDepositorAliases(description: string | null | undefined): string[] {
    if (!description) return [];
    const parts = description
        .split(/[\/\-|,;]+/)
        .map((p) =>
            p
                .replace(/\btransfer\b/gi, ' ')
                .replace(/\btuition(\s+fee)?\b/gi, ' ')
                .replace(/\bin\s+[a-z]{3,9}\b/gi, ' ')
                .replace(/서울학원|수학수업료|수업료|학원비|[0-9]{1,2}월/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
        )
        .filter(Boolean);

    const result: string[] = [];
    for (const part of parts) {
        if (part.length < 2 || part.length > 40) continue;
        if (/^\d+$/.test(part)) continue;
        if (NOISE_WORDS.has(part.toLowerCase())) continue;
        if (!result.some((r) => r.toLowerCase() === part.toLowerCase())) {
            result.push(part);
        }
    }
    return result;
}

export async function saveStudentAliasesFromDescription(
    studentId: string,
    studentName: string,
    description?: string | null
) {
    const candidates = [studentName.trim(), ...extractDepositorAliases(description)].filter(
        (c) => c.length >= 2
    );
    for (const aliasName of candidates) {
        try {
            await prisma.studentAlias.upsert({
                where: {
                    studentId_aliasName: {
                        studentId,
                        aliasName
                    }
                },
                update: {},
                create: {
                    studentId,
                    aliasName
                }
            });
        } catch {
            // Ignore race condition duplicates
        }
    }
}

export function estimateSessionsForDeposit(
    amount: number,
    enrollment: {
        curriculum?: string | null;
        gradeGroup?: string | null;
        feePerSession: number;
        targetSessionsMonth: number;
    }
): number {
    if (amount <= 0) return 0;

    if (enrollment.curriculum === 'INTERNATIONAL') {
        if (amount === 11000000 || amount === 12500000) return 8;
        if (amount === 14850000 || amount === 16875000) return 12;
        if (amount === 22000000 || amount === 25000000) return 16;
    } else {
        if (amount === 7000000 || amount === 7500000 || amount === 8000000) return 8;
        if (amount === 9400000 || amount === 10500000 || amount === 11000000) return 12;
        if (amount === 14100000 || amount === 15750000 || amount === 16500000) return 18;
        if (amount === 15980000 || amount === 17850000 || amount === 18700000) return 24;
        if (amount === 18800000 || amount === 21000000 || amount === 22000000) return 24;
    }

    if (enrollment.feePerSession > 0) {
        return Math.max(1, Math.round(amount / enrollment.feePerSession));
    }
    return enrollment.targetSessionsMonth || 8;
}

export async function ensureStudentAndEnrollment(
    studentNameRaw: string,
    instructorId: string | null,
    instructorName: string | null,
    depositAmount: number,
    depositDate: Date,
    creatorId?: string | null
): Promise<{ studentId: string; studentName: string; enrollmentId?: string }> {
    const cleanName = studentNameRaw.trim();
    let student = await prisma.student.findFirst({
        where: { name: cleanName },
        include: { enrollments: true }
    });

    if (!student) {
        student = await prisma.student.create({
            data: {
                name: cleanName,
                creatorId: creatorId || null
            },
            include: { enrollments: true }
        });
    }

    if (!instructorId) {
        return { studentId: student.id, studentName: student.name };
    }

    let enrollment = student.enrollments.find(
        (e) => e.instructorId === instructorId && e.status === 'ACTIVE'
    );

    if (!enrollment) {
        const defaults = (instructorName && DEFAULT_INSTRUCTOR_SUBJECTS[instructorName]) || {
            subjectName: '수강 과목 미지정',
            curriculum: 'KOREAN',
            period: 'SEMESTER',
            gradeGroup: 'MID',
            targetSessionsMonth: 8,
            feePerSession: depositAmount > 0 ? Math.round(depositAmount / 8) : 937500
        };

        enrollment = await prisma.enrollment.create({
            data: {
                studentId: student.id,
                instructorId,
                subjectName: defaults.subjectName,
                curriculum: defaults.curriculum,
                period: defaults.period,
                gradeGroup: defaults.gradeGroup,
                feePerSession: defaults.feePerSession,
                targetSessionsMonth: defaults.targetSessionsMonth,
                startDate: depositDate,
                status: 'ACTIVE'
            }
        });
    }

    return {
        studentId: student.id,
        studentName: student.name,
        enrollmentId: enrollment.id
    };
}

/**
 * 복수(또는 단일) 학생의 모든 Enrollment에 대해
 * 통장/현금 입금 내역(DepositRecord)과 일별 출결(Attendance)을 결합하여
 * 월별 청구/납부/미납 및 잔여(이월) 회차(MonthlyBilling)를 일괄 재계산합니다.
 */
export async function syncMultipleStudentsDepositsAndBillings(
    studentIds: string[],
    upToYear?: number,
    upToMonth?: number
) {
    const uniqueIds = [...new Set(studentIds.filter(Boolean))];
    if (uniqueIds.length === 0) return;

    const students = await prisma.student.findMany({
        where: { id: { in: uniqueIds } },
        include: {
            enrollments: {
                include: {
                    instructor: { select: { id: true, name: true } },
                    attendances: {
                        where: { status: { in: ['PRESENT', 'EXCUSED'] } }
                    },
                    monthlyBillings: true
                }
            }
        }
    });

    if (students.length === 0) return;

    const allConfirmedDeposits = await prisma.depositRecord.findMany({
        where: { reconciliationStatus: '입금확인' },
        orderBy: [{ depositDate: 'asc' }, { createdAt: 'asc' }]
    });

    const now = new Date();
    const targetEndYear = upToYear || now.getFullYear();
    const targetEndMonth = upToMonth || now.getMonth() + 1;
    const targetTotalMonths = targetEndYear * 12 + targetEndMonth;

    const affectedEnrollmentIds: string[] = [];
    const newBillingRows: {
        enrollmentId: string;
        year: number;
        month: number;
        targetSessions: number;
        attendedSessions: number;
        carryOverSessions: number;
        paidAmount: number;
        isPaid: boolean;
        paidAt: Date | null;
    }[] = [];

    for (const student of students) {
        if (student.enrollments.length === 0) continue;

        const candidateDeposits = allConfirmedDeposits.filter(
            (dep) =>
                dep.studentId === student.id ||
                (dep.matchedStudentName && dep.matchedStudentName.includes(student.name)) ||
                (dep.splitJson && dep.splitJson.includes(student.name))
        );

        for (const enrollment of student.enrollments) {
            affectedEnrollmentIds.push(enrollment.id);

            const enrollmentDeposits: {
                year: number;
                month: number;
                amount: number;
                depositDate: Date;
            }[] = [];

            for (const dep of candidateDeposits) {
                const depYear = dep.billingYear || dep.depositDate.getUTCFullYear();
                const depMonth = dep.billingMonth || dep.depositDate.getUTCMonth() + 1;

                // 1. splitJson 분할 매칭 확인
                if (dep.splitJson) {
                    try {
                        const splits: SplitMatchItem[] = JSON.parse(dep.splitJson);
                        if (Array.isArray(splits) && splits.length > 0) {
                            for (const sp of splits) {
                                const nameMatches =
                                    sp.studentId === student.id ||
                                    sp.studentName?.trim() === student.name;
                                const instMatches =
                                    sp.instructorId === enrollment.instructorId ||
                                    sp.instructorName === enrollment.instructor.name ||
                                    (sp.instructorName === '유재숙' &&
                                        enrollment.instructor.name === '유재숙(수학)') ||
                                    (sp.instructorName?.toLowerCase() === 'thomas' &&
                                        enrollment.instructor.name === '토마스');

                                if (nameMatches && (instMatches || student.enrollments.length === 1)) {
                                    enrollmentDeposits.push({
                                        year: depYear,
                                        month: depMonth,
                                        amount: Number(sp.amount) || 0,
                                        depositDate: dep.depositDate
                                    });
                                }
                            }
                            continue;
                        }
                    } catch {
                        // ignore malformed splitJson
                    }
                }

                // 2. 복합 표기 "박지효(11,000,000₫) / 박준영(11,000,000₫)" 처리
                if (
                    dep.matchedStudentName &&
                    dep.matchedStudentName.includes('/') &&
                    dep.matchedStudentName.includes(student.name)
                ) {
                    if (
                        !dep.instructorId ||
                        dep.instructorId === enrollment.instructorId ||
                        student.enrollments.length === 1
                    ) {
                        const escaped = student.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                        const m = dep.matchedStudentName.match(new RegExp(escaped + '\\(([0-9,]+)'));
                        const parsedAmt = m && m[1] ? Number(m[1].replace(/,/g, '')) : dep.amount;
                        enrollmentDeposits.push({
                            year: depYear,
                            month: depMonth,
                            amount: parsedAmt,
                            depositDate: dep.depositDate
                        });
                    }
                    continue;
                }

                // 3. 일반 단일 매칭
                const isSameStudent =
                    dep.studentId === student.id || dep.matchedStudentName?.trim() === student.name;
                const isSameInstructor =
                    dep.instructorId === enrollment.instructorId ||
                    (!dep.instructorId && student.enrollments.length === 1) ||
                    student.enrollments.length === 1;

                if (isSameStudent && isSameInstructor) {
                    enrollmentDeposits.push({
                        year: depYear,
                        month: depMonth,
                        amount: dep.amount,
                        depositDate: dep.depositDate
                    });
                }
            }

            // 하루 단위 중복 방어(동일 날짜 PRESENT/EXCUSED 1회로 집계) + 월별 집계
            const attendanceByYm = new Map<string, number>();
            const seenDays = new Set<string>();
            let firstAttendanceYm = '';

            for (const att of enrollment.attendances) {
                const ymd = extractDateYmd(att.date);
                if (seenDays.has(ymd)) continue;
                seenDays.add(ymd);
                const ym = ymd.slice(0, 7);
                attendanceByYm.set(ym, (attendanceByYm.get(ym) || 0) + 1);
                if (!firstAttendanceYm || ym < firstAttendanceYm) {
                    firstAttendanceYm = ym;
                }
            }

            // 입금 월별 집계
            const depositByYm = new Map<
                string,
                { totalAmount: number; totalSessions: number; latestDate: Date }
            >();
            for (const ed of enrollmentDeposits) {
                const ym = `${ed.year}-${String(ed.month).padStart(2, '0')}`;
                const addedSessions = estimateSessionsForDeposit(ed.amount, enrollment);
                const prev = depositByYm.get(ym);
                if (!prev) {
                    depositByYm.set(ym, {
                        totalAmount: ed.amount,
                        totalSessions: addedSessions,
                        latestDate: ed.depositDate
                    });
                } else {
                    depositByYm.set(ym, {
                        totalAmount: prev.totalAmount + ed.amount,
                        totalSessions: prev.totalSessions + addedSessions,
                        latestDate: ed.depositDate > prev.latestDate ? ed.depositDate : prev.latestDate
                    });
                }
            }

            // 기존 MonthlyBilling 맵
            const existingBillingMap = new Map<string, (typeof enrollment.monthlyBillings)[number]>();
            for (const b of enrollment.monthlyBillings) {
                const ym = `${b.year}-${String(b.month).padStart(2, '0')}`;
                existingBillingMap.set(ym, b);
            }

            let minYm = `${targetEndYear}-${String(targetEndMonth).padStart(2, '0')}`;
            for (const ym of depositByYm.keys()) {
                if (ym < minYm) minYm = ym;
            }
            for (const ym of attendanceByYm.keys()) {
                if (ym < minYm) minYm = ym;
            }
            for (const ym of existingBillingMap.keys()) {
                if (ym < minYm) minYm = ym;
            }

            let maxActivityYm = '';
            for (const ym of depositByYm.keys()) {
                if (ym > maxActivityYm) maxActivityYm = ym;
            }
            for (const ym of attendanceByYm.keys()) {
                if (ym > maxActivityYm) maxActivityYm = ym;
            }

            let isRecentlyActiveForTarget = enrollment.status === 'ACTIVE' && depositByYm.size === 0;
            if (maxActivityYm) {
                const [maxY, maxM] = maxActivityYm.split('-').map(Number);
                const diffMonths = targetTotalMonths - (maxY * 12 + maxM);
                if (diffMonths <= 2 && enrollment.status === 'ACTIVE') {
                    isRecentlyActiveForTarget = true;
                }
            }

            const [startY, startM] = minYm.split('-').map(Number);
            let curY = startY;
            let curM = startM;
            let runningCarryOver = enrollment.carryOverSessions || 0;

            while (curY < targetEndYear || (curY === targetEndYear && curM <= targetEndMonth)) {
                const ym = `${curY}-${String(curM).padStart(2, '0')}`;
                const depInfo = depositByYm.get(ym);
                const dbAttendedCount = attendanceByYm.get(ym);
                const existing = existingBillingMap.get(ym);

                const isCurrentTargetMonth = curY === targetEndYear && curM === targetEndMonth;
                const isPastMonth = !isCurrentTargetMonth;
                const monthlyStandardSessions = enrollment.targetSessionsMonth || 8;

                let attendedSessions = 0;
                if (firstAttendanceYm && ym >= firstAttendanceYm) {
                    // 실제 출결 데이터가 존재하는 구간(최초 출결월 이후)은 실제 출석 일수(0일 포함)를 정확히 반영
                    attendedSessions = dbAttendedCount ?? 0;
                } else if (dbAttendedCount !== undefined && dbAttendedCount > 0) {
                    attendedSessions = dbAttendedCount;
                } else if (existing) {
                    attendedSessions = existing.attendedSessions;
                } else if (isPastMonth) {
                    const availableInPastMonth =
                        runningCarryOver + (depInfo ? depInfo.totalSessions : 0);
                    if (availableInPastMonth > 0) {
                        attendedSessions = Math.min(availableInPastMonth, monthlyStandardSessions);
                    }
                }

                if (depInfo) {
                    const targetSessions = depInfo.totalSessions;
                    const carryOverSessions = runningCarryOver + targetSessions - attendedSessions;

                    newBillingRows.push({
                        enrollmentId: enrollment.id,
                        year: curY,
                        month: curM,
                        targetSessions,
                        attendedSessions,
                        carryOverSessions,
                        paidAmount: depInfo.totalAmount,
                        isPaid: true,
                        paidAt: depInfo.latestDate
                    });
                    runningCarryOver = carryOverSessions;
                } else if (existing && existing.isPaid && existing.paidAmount === 0) {
                    const targetSessions = existing.targetSessions || enrollment.targetSessionsMonth || 8;
                    const carryOverSessions = runningCarryOver + targetSessions - attendedSessions;

                    newBillingRows.push({
                        enrollmentId: enrollment.id,
                        year: curY,
                        month: curM,
                        targetSessions,
                        attendedSessions,
                        carryOverSessions,
                        paidAmount: 0,
                        isPaid: true,
                        paidAt: existing.paidAt
                    });
                    runningCarryOver = carryOverSessions;
                } else {
                    const hasEnoughCarryOver =
                        runningCarryOver > 0 && runningCarryOver - attendedSessions >= 0;

                    if (hasEnoughCarryOver) {
                        const carryOverSessions = runningCarryOver - attendedSessions;
                        if (existing || attendedSessions > 0 || isCurrentTargetMonth) {
                            newBillingRows.push({
                                enrollmentId: enrollment.id,
                                year: curY,
                                month: curM,
                                targetSessions: 0,
                                attendedSessions,
                                carryOverSessions,
                                paidAmount: 0,
                                isPaid: false,
                                paidAt: null
                            });
                        }
                        runningCarryOver = carryOverSessions;
                    } else if (
                        (isCurrentTargetMonth && isRecentlyActiveForTarget) ||
                        runningCarryOver - attendedSessions < 0 ||
                        (existing && (!firstAttendanceYm || ym < firstAttendanceYm))
                    ) {
                        const baseTarget = enrollment.targetSessionsMonth || 8;
                        let targetSessions = baseTarget;
                        while (runningCarryOver + targetSessions - attendedSessions < 0) {
                            targetSessions += baseTarget;
                        }
                        const carryOverSessions = runningCarryOver + targetSessions - attendedSessions;

                        newBillingRows.push({
                            enrollmentId: enrollment.id,
                            year: curY,
                            month: curM,
                            targetSessions,
                            attendedSessions,
                            carryOverSessions,
                            paidAmount: 0,
                            isPaid: false,
                            paidAt: null
                        });

                        runningCarryOver = isCurrentTargetMonth
                            ? carryOverSessions
                            : Math.max(0, runningCarryOver - attendedSessions);
                    }
                }

                curM += 1;
                if (curM > 12) {
                    curM = 1;
                    curY += 1;
                }
            }
        }
    }

    if (affectedEnrollmentIds.length > 0) {
        await prisma.monthlyBilling.deleteMany({
            where: { enrollmentId: { in: affectedEnrollmentIds } }
        });
        if (newBillingRows.length > 0) {
            await prisma.monthlyBilling.createMany({
                data: newBillingRows
            });
        }
    }
}

export async function syncStudentDepositsAndBillings(
    studentId: string | null | undefined,
    upToYear?: number,
    upToMonth?: number
) {
    if (!studentId) return;
    await syncMultipleStudentsDepositsAndBillings([studentId], upToYear, upToMonth);
}
