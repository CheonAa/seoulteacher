import { prisma } from '@/lib/prisma';
import { extractDateYmd } from '@/lib/attendanceDate';

export interface SplitMatchItem {
    studentId?: string;
    studentName: string;
    instructorId?: string;
    instructorName: string;
    amount: number;
}

export interface ComputedBillingChainItem {
    billingId: string;
    year: number;
    month: number;
    prevCarryOver: number;
    targetSessions: number;
    attendedSessions: number;
    effectiveRemaining: number;
    isPaid: boolean;
    paidAmount: number;
}

/**
 * 단일 Enrollment의 월별 청구 내역 배열로부터
 * 전월이월(prevCarryOver) 및 납부 기준 실질 잔여 회차(effectiveRemaining) 체인을 일관되게 계산합니다.
 * 관리자·강사·원장 모든 화면에서 동일한 잔여 회차를 보여주기 위한 공통 함수입니다.
 */
export function computeEnrollmentBillingChain(
    enrollment: {
        carryOverSessions?: number | null;
        targetSessionsMonth?: number | null;
        settlementBaseYear?: number | null;
        settlementBaseMonth?: number | null;
        manualBaseCarryOver?: number | null;
    },
    billings: {
        id: string;
        year: number;
        month: number;
        targetSessions: number;
        attendedSessions: number;
        carryOverSessions: number;
        isPaid: boolean;
        paidAmount?: number | null;
    }[]
): {
    chain: ComputedBillingChainItem[];
    byBillingId: Map<string, ComputedBillingChainItem>;
    currentRemainingSessions: number;
    latestAttendedSessions: number;
    latestTargetSessions: number;
    hasManualBaseline: boolean;
} {
    const hasManualBaseline =
        enrollment.settlementBaseYear !== null &&
        enrollment.settlementBaseYear !== undefined &&
        enrollment.settlementBaseMonth !== null &&
        enrollment.settlementBaseMonth !== undefined &&
        enrollment.manualBaseCarryOver !== null &&
        enrollment.manualBaseCarryOver !== undefined;

    const baseYm = hasManualBaseline
        ? `${enrollment.settlementBaseYear}-${String(enrollment.settlementBaseMonth).padStart(2, '0')}`
        : null;

    const asc = [...billings].sort((a, b) =>
        a.year !== b.year ? a.year - b.year : a.month - b.month
    );

    const chain: ComputedBillingChainItem[] = [];
    const byBillingId = new Map<string, ComputedBillingChainItem>();

    if (asc.length === 0) {
        const fallbackRem = hasManualBaseline
            ? enrollment.manualBaseCarryOver!
            : enrollment.carryOverSessions || 0;
        return {
            chain,
            byBillingId,
            currentRemainingSessions: fallbackRem,
            attendedSessions: 0,
            latestAttendedSessions: 0,
            latestTargetSessions: enrollment.targetSessionsMonth || 8,
            hasManualBaseline
        } as any;
    }

    let running = enrollment.carryOverSessions || 0;

    for (let i = 0; i < asc.length; i++) {
        const cur = asc[i];
        const curYm = `${cur.year}-${String(cur.month).padStart(2, '0')}`;

        if (hasManualBaseline && curYm === baseYm) {
            running = enrollment.manualBaseCarryOver!;
        }

        const prevCarryOver = running;
        const credited = cur.isPaid ? cur.targetSessions : 0;
        const effectiveRemaining = prevCarryOver + credited - cur.attendedSessions;

        const item: ComputedBillingChainItem = {
            billingId: cur.id,
            year: cur.year,
            month: cur.month,
            prevCarryOver,
            targetSessions: cur.targetSessions,
            attendedSessions: cur.attendedSessions,
            effectiveRemaining,
            isPaid: cur.isPaid,
            paidAmount: cur.paidAmount || 0
        };

        chain.push(item);
        byBillingId.set(cur.id, item);

        if (baseYm && curYm >= baseYm) {
            running = effectiveRemaining;
        } else {
            running =
                cur.isPaid || cur.targetSessions === 0
                    ? effectiveRemaining
                    : Math.max(0, effectiveRemaining);
        }
    }

    const latest = chain[chain.length - 1];
    return {
        chain,
        byBillingId,
        currentRemainingSessions: latest.effectiveRemaining,
        latestAttendedSessions: latest.attendedSessions,
        latestTargetSessions: latest.targetSessions,
        hasManualBaseline
    };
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

    const byId = instructors.find((i) => i.id === trimmed);
    if (byId) return byId;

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

function collectEnrollmentDepositsForStudent(
    student: { id: string; name: string; enrollments: { length: number } },
    enrollment: {
        id: string;
        instructorId: string;
        instructor: { name: string };
    },
    candidateDeposits: {
        studentId: string | null;
        matchedStudentName: string | null;
        instructorId: string | null;
        amount: number;
        depositDate: Date;
        billingYear: number | null;
        billingMonth: number | null;
        splitJson: string | null;
    }[]
) {
    const enrollmentDeposits: {
        year: number;
        month: number;
        amount: number;
        depositDate: Date;
    }[] = [];

    for (const dep of candidateDeposits) {
        const depYear = dep.billingYear || dep.depositDate.getUTCFullYear();
        const depMonth = dep.billingMonth || dep.depositDate.getUTCMonth() + 1;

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

    return enrollmentDeposits;
}

/**
 * 특정 연월(targetYear, targetMonth) 및 강의 시작일(startDateYmd) 기준으로
 * 입력한 회차(desiredRemaining)부터 새롭게 시작하도록 기초 이월값(manualBaseCarryOver)을 산출합니다.
 * - 강의 시작일(startDateYmd)이 주어지면 해당 시작일 당일 및 이후 출결만 차감되도록 기준 회차 자체를 반환합니다.
 */
export async function calculateManualBaseCarryOver(
    enrollmentId: string,
    targetYear: number,
    targetMonth: number,
    desiredRemaining: number,
    startDateYmd?: string | null
): Promise<number> {
    if (startDateYmd && /^\d{4}-\d{2}-\d{2}$/.test(startDateYmd.trim())) {
        // 강의 시작일부터 desiredRemaining 회차로 새롭게 시작 (시작일 이후 출결·입금은 sync에서 자동 반영)
        return desiredRemaining;
    }

    const enrollment = await prisma.enrollment.findUnique({
        where: { id: enrollmentId },
        include: {
            student: { include: { enrollments: { select: { id: true } } } },
            instructor: { select: { id: true, name: true } },
            attendances: { where: { status: { in: ['PRESENT', 'EXCUSED'] } } },
            monthlyBillings: {
                where: { year: targetYear, month: targetMonth }
            }
        }
    });

    if (!enrollment) return desiredRemaining;

    const candidateDeposits = await prisma.depositRecord.findMany({
        where: {
            reconciliationStatus: '입금확인',
            OR: [
                { studentId: enrollment.studentId },
                { matchedStudentName: { contains: enrollment.student.name } },
                { splitJson: { contains: enrollment.student.name } }
            ]
        },
        orderBy: [{ depositDate: 'asc' }, { createdAt: 'asc' }]
    });

    const enrollmentDeposits = collectEnrollmentDepositsForStudent(
        enrollment.student,
        enrollment,
        candidateDeposits
    );

    let creditedInMonth = 0;
    for (const ed of enrollmentDeposits) {
        if (ed.year === targetYear && ed.month === targetMonth) {
            creditedInMonth += estimateSessionsForDeposit(ed.amount, enrollment);
        }
    }

    const existingMonthBilling = enrollment.monthlyBillings[0];
    if (
        creditedInMonth === 0 &&
        existingMonthBilling &&
        existingMonthBilling.isPaid &&
        existingMonthBilling.paidAmount === 0
    ) {
        creditedInMonth = existingMonthBilling.targetSessions || enrollment.targetSessionsMonth || 8;
    }

    const targetYm = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
    const seenDays = new Set<string>();
    let attendedInMonth = 0;
    for (const att of enrollment.attendances) {
        const ymd = extractDateYmd(att.date);
        if (seenDays.has(ymd)) continue;
        seenDays.add(ymd);
        if (ymd.slice(0, 7) === targetYm) {
            attendedInMonth += 1;
        }
    }

    // prevCarryOver + creditedInMonth - attendedInMonth = desiredRemaining
    return desiredRemaining + attendedInMonth - creditedInMonth;
}

/**
 * 복수(또는 단일) 학생의 모든 Enrollment에 대해
 * 통장/현금 입금 내역(DepositRecord), 일별 출결(Attendance), 그리고 대표 원장의 수동 정산 기준(settlementBase)을 결합하여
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

    const todayYmd = extractDateYmd(new Date());
    const defaultEndYear = upToYear || Number(todayYmd.slice(0, 4));
    const defaultEndMonth = upToMonth || Number(todayYmd.slice(5, 7));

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

            const enrollmentDeposits = collectEnrollmentDepositsForStudent(
                student,
                enrollment,
                candidateDeposits
            );

            const hasManualBase =
                enrollment.settlementBaseYear !== null &&
                enrollment.settlementBaseYear !== undefined &&
                enrollment.settlementBaseMonth !== null &&
                enrollment.settlementBaseMonth !== undefined &&
                enrollment.manualBaseCarryOver !== null &&
                enrollment.manualBaseCarryOver !== undefined;

            const manualBaseYm = hasManualBase
                ? `${enrollment.settlementBaseYear}-${String(enrollment.settlementBaseMonth).padStart(2, '0')}`
                : null;

            // 수동 기준 설정 시 강의 시작일(YYYY-MM-DD): 해당 시작일 당일·이후 출결만 새 회차에서 차감
            const enrollmentStartYmd = enrollment.startDate
                ? extractDateYmd(enrollment.startDate)
                : null;
            const manualStartCutoffYmd =
                hasManualBase &&
                enrollmentStartYmd &&
                manualBaseYm &&
                enrollmentStartYmd.slice(0, 7) === manualBaseYm
                    ? enrollmentStartYmd
                    : manualBaseYm
                    ? `${manualBaseYm}-01`
                    : null;

            let targetEndYear = defaultEndYear;
            let targetEndMonth = defaultEndMonth;
            if (
                hasManualBase &&
                (enrollment.settlementBaseYear! > targetEndYear ||
                    (enrollment.settlementBaseYear === targetEndYear &&
                        enrollment.settlementBaseMonth! > targetEndMonth))
            ) {
                targetEndYear = enrollment.settlementBaseYear!;
                targetEndMonth = enrollment.settlementBaseMonth!;
            }

            const attendanceByYm = new Map<string, number>();
            const postBaseAttendanceByYm = new Map<string, number>();
            const seenDays = new Set<string>();
            let firstAttendanceYm = '';

            for (const att of enrollment.attendances) {
                const ymd = extractDateYmd(att.date);
                if (seenDays.has(ymd)) continue;
                seenDays.add(ymd);
                const ym = ymd.slice(0, 7);
                attendanceByYm.set(ym, (attendanceByYm.get(ym) || 0) + 1);
                if (!manualStartCutoffYmd || ymd >= manualStartCutoffYmd) {
                    postBaseAttendanceByYm.set(ym, (postBaseAttendanceByYm.get(ym) || 0) + 1);
                }
                if (!firstAttendanceYm || ym < firstAttendanceYm) {
                    firstAttendanceYm = ym;
                }
            }

            const depositByYm = new Map<
                string,
                { totalAmount: number; totalSessions: number; latestDate: Date }
            >();
            for (const ed of enrollmentDeposits) {
                const depYmd = extractDateYmd(ed.depositDate);
                const ym = `${ed.year}-${String(ed.month).padStart(2, '0')}`;
                // 수동 시작일·잔여회차 재설정이 있는 경우, 시작일 당일·이전 입금은 이미 수동 잔여회차에 반영된 것으로 간주
                if (
                    manualBaseYm &&
                    manualStartCutoffYmd &&
                    ym >= manualBaseYm &&
                    depYmd <= manualStartCutoffYmd
                ) {
                    continue;
                }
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

            const existingBillingMap = new Map<string, (typeof enrollment.monthlyBillings)[number]>();
            for (const b of enrollment.monthlyBillings) {
                const ym = `${b.year}-${String(b.month).padStart(2, '0')}`;
                existingBillingMap.set(ym, b);
            }

            let maxActivityYm = manualBaseYm || '';
            for (const ym of depositByYm.keys()) {
                if (ym > maxActivityYm) maxActivityYm = ym;
            }
            for (const ym of attendanceByYm.keys()) {
                if (ym > maxActivityYm) maxActivityYm = ym;
            }

            // 미래 월 출결이나 입금이 입력된 경우 해당 연월까지 체인을 확장하여 잔여 회차에 즉시 반영
            const currentTargetYm = `${targetEndYear}-${String(targetEndMonth).padStart(2, '0')}`;
            if (maxActivityYm && maxActivityYm > currentTargetYm) {
                const [maxY, maxM] = maxActivityYm.split('-').map(Number);
                targetEndYear = maxY;
                targetEndMonth = maxM;
            }
            const targetTotalMonths = targetEndYear * 12 + targetEndMonth;

            let minYm = `${targetEndYear}-${String(targetEndMonth).padStart(2, '0')}`;
            if (manualBaseYm && manualBaseYm < minYm) minYm = manualBaseYm;
            for (const ym of depositByYm.keys()) {
                if (ym < minYm) minYm = ym;
            }
            for (const ym of attendanceByYm.keys()) {
                if (ym < minYm) minYm = ym;
            }
            for (const ym of existingBillingMap.keys()) {
                if (ym < minYm) minYm = ym;
            }

            let isRecentlyActiveForTarget =
                enrollment.status === 'ACTIVE' && (depositByYm.size === 0 || hasManualBase);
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

                // 수동 시작일·잔여회차 기준 설정 연월 이상에서는 시작일 이후 출결만 차감에 반영
                const isAtOrAfterManualBase = Boolean(manualBaseYm && ym >= manualBaseYm);
                if (manualBaseYm && ym === manualBaseYm) {
                    runningCarryOver = enrollment.manualBaseCarryOver!;
                }

                const effectiveDbAttendedCount = isAtOrAfterManualBase
                    ? postBaseAttendanceByYm.get(ym) ?? 0
                    : dbAttendedCount;

                const isCurrentTargetMonth = curY === targetEndYear && curM === targetEndMonth;
                const isPastMonth = !isCurrentTargetMonth;
                const monthlyStandardSessions = enrollment.targetSessionsMonth || 8;

                let attendedSessions = 0;
                if (isAtOrAfterManualBase) {
                    attendedSessions = effectiveDbAttendedCount ?? 0;
                } else if (firstAttendanceYm && ym >= firstAttendanceYm) {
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
                        if (
                            existing ||
                            attendedSessions > 0 ||
                            isCurrentTargetMonth ||
                            isAtOrAfterManualBase
                        ) {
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
                        isAtOrAfterManualBase ||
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

                        if (isAtOrAfterManualBase) {
                            runningCarryOver = runningCarryOver - attendedSessions;
                        } else {
                            runningCarryOver = isCurrentTargetMonth
                                ? carryOverSessions
                                : Math.max(0, runningCarryOver - attendedSessions);
                        }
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
