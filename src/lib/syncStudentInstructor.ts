import { prisma } from '@/lib/prisma';
import { SplitMatchItem } from '@/lib/depositBillingSync';

const SUBJECT_BY_INSTRUCTOR_NAME: Record<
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

const DEFAULT_SUBJECT_NAMES = new Set([
    '중등 수학',
    '고등 수학',
    '인터수학',
    '내신 영어',
    '수강 과목 미지정',
    ''
]);

export function normalizeDepositorKey(name: string): string {
    return name.replace(/[-._\s]+/g, ' ').trim().toLowerCase();
}

/**
 * 신한은행(SHB) 통장 적요 / 수동 입금 내역 문자열에서 실제 입금자명(예금주)을 깔끔하게 추출합니다.
 * 예:
 * - "엄태준/SHIM CHAEYEON" -> "SHIM CHAEYEON"
 * - "MBVCB... tai SHINHAN-OH SUNGHOON" -> "OH SUNGHOON"
 * - "Ha donggeon-KANG JI YOUN" -> "KANG JI YOUN"
 * - "CHOI MI YOUNG" -> "CHOI MI YOUNG"
 */
export function extractDepositorFromDescription(rawDesc: string | null | undefined): string | null {
    if (!rawDesc) return null;
    const desc = rawDesc.trim();
    if (!desc) return null;

    // 현금 수납 메모는 은행 예금주가 없을 때만 별도 폴백 처리
    if (/^현금\s*수납/i.test(desc)) {
        return null;
    }

    // 1. 베트남 타행이체(NAPAS/IBFT) -> 신한은행 수신 포맷: "... tai SHINHAN-OH SUNGHOON"
    const shinhanTail = desc.match(/tai\s+SHINHAN[-/](.+)$/i);
    if (shinhanTail && shinhanTail[1]?.trim()) {
        return shinhanTail[1].trim();
    }

    // 2. 신한은행 기본 적요 포맷: "<메모>/<예금주>"
    if (desc.includes('/')) {
        const parts = desc
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean);
        const last = parts[parts.length - 1];
        if (last && last.length >= 2 && !/^\d+$/.test(last)) {
            return last;
        }
    }

    // 3. 하이픈 구분 포맷: "<메모>-<예금주>" (단, "YU DO-IB" 같은 영문 이름 하이픈은 보존)
    if (desc.includes('-')) {
        const parts = desc
            .split('-')
            .map((s) => s.trim())
            .filter(Boolean);
        if (parts.length >= 2) {
            let candidate = parts[parts.length - 1];
            if (
                parts.length >= 3 &&
                /^[A-Za-z]{1,4}$/.test(candidate) &&
                /[A-Za-z]{2,}\s+[A-Za-z]{1,4}$/.test(parts[parts.length - 2])
            ) {
                const prevTokens = parts[parts.length - 2].split(/\s+/);
                const nameStart = prevTokens.slice(-2).join(' ');
                candidate = `${nameStart}-${candidate}`;
            }
            if (
                candidate &&
                candidate.length >= 2 &&
                !/^\d+$/.test(candidate) &&
                !/서울학원|학원비|수업료/.test(candidate)
            ) {
                return candidate;
            }
        }
    }

    // 4. 구분자 없는 단일 입금자명 (예: "CHOI MI YOUNG")
    if (desc.length <= 40 && !/^\d+$/.test(desc)) {
        return desc;
    }

    return null;
}

/**
 * 수강료 관리(DepositRecord)의 통장 적요 / 입금자명 내역으로부터
 * 해당 학생의 Enrollment.depositorName(입금자명/예금주) 및 StudentAlias를 동기화합니다.
 */
export async function syncStudentDepositorFromDeposits(
    studentId: string | null | undefined,
    options?: { replaceExisting?: boolean }
) {
    if (!studentId) return;

    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
            enrollments: {
                orderBy: { createdAt: 'asc' }
            }
        }
    });

    if (!student || student.enrollments.length === 0) return;

    const candidateDeposits = await prisma.depositRecord.findMany({
        where: {
            OR: [
                { studentId: student.id },
                { matchedStudentName: student.name },
                { splitJson: { contains: student.name } }
            ]
        },
        orderBy: [{ depositDate: 'desc' }, { createdAt: 'desc' }],
        select: {
            id: true,
            description: true,
            studentId: true,
            matchedStudentName: true,
            instructorId: true,
            splitJson: true
        }
    });

    // 실제로 해당 학생에게 귀속된 입금 내역만 필터링
    const matchedDeposits = candidateDeposits.filter((dep) => {
        if (dep.studentId === student.id || dep.matchedStudentName?.trim() === student.name) {
            return true;
        }
        if (dep.splitJson) {
            try {
                const splits: SplitMatchItem[] = JSON.parse(dep.splitJson);
                return splits.some(
                    (sp) => sp.studentId === student.id || sp.studentName?.trim() === student.name
                );
            } catch {
                return false;
            }
        }
        return false;
    });

    const extractedHolders: string[] = [];
    const seenKeys = new Set<string>();
    let cashFallback: string | null = null;

    for (const dep of matchedDeposits) {
        const holder = extractDepositorFromDescription(dep.description);
        if (holder) {
            const key = normalizeDepositorKey(holder);
            if (key && !seenKeys.has(key)) {
                seenKeys.add(key);
                extractedHolders.push(holder);
            }
        } else if (!cashFallback && dep.description?.trim()) {
            const raw = dep.description.trim();
            if (raw.length <= 40) {
                cashFallback = raw;
            }
        }
    }

    // 별칭(StudentAlias) 테이블에도 입금자명 등록하여 추후 엑셀 업로드 자동 매칭 강화
    for (const holder of extractedHolders) {
        if (holder.length >= 2) {
            try {
                await prisma.studentAlias.upsert({
                    where: {
                        studentId_aliasName: {
                            studentId: student.id,
                            aliasName: holder
                        }
                    },
                    update: {},
                    create: {
                        studentId: student.id,
                        aliasName: holder
                    }
                });
            } catch {
                // ignore duplicate race
            }
        }
    }

    for (const enr of student.enrollments) {
        const existingParts = (enr.depositorName || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

        let nextList: string[] = [];

        if (options?.replaceExisting || existingParts.length === 0) {
            if (extractedHolders.length > 0) {
                nextList = [...extractedHolders];
            } else if (cashFallback) {
                nextList = [cashFallback];
            }
        } else {
            // 사용자가 직접 입력해 둔 입금자명을 보존하면서 새로운 통장 입금자명이 있으면 뒤에 병합
            const mergedKeys = new Set(existingParts.map(normalizeDepositorKey));
            nextList = [...existingParts];
            for (const h of extractedHolders) {
                const k = normalizeDepositorKey(h);
                if (k && !mergedKeys.has(k)) {
                    mergedKeys.add(k);
                    nextList.push(h);
                }
            }
        }

        const nextDepositorStr = nextList.length > 0 ? nextList.join(', ') : enr.depositorName || null;
        if (nextDepositorStr !== (enr.depositorName || null)) {
            await prisma.enrollment.update({
                where: { id: enr.id },
                data: { depositorName: nextDepositorStr }
            });
        }
    }
}

/**
 * 학생 정보 등록/수정에서 입금자명(예금주)을 입력·수정한 경우:
 * 1) StudentAlias에 별칭을 등록하여 다음 은행 엑셀 업로드 시 자동 매칭되도록 하고,
 * 2) 수강료 관리(DepositRecord)에 '미확인' 상태로 남아 있는 입금 내역 중 해당 입금자명이 포함된 건을 즉시 자동 매칭합니다.
 */
export async function syncUnmatchedDepositsFromStudentDepositor(
    studentId: string | null | undefined
): Promise<boolean> {
    if (!studentId) return false;

    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
            enrollments: {
                orderBy: { createdAt: 'asc' }
            }
        }
    });

    if (!student) return false;

    const keywords: { kwLower: string; instructorId: string | null }[] = [];
    const seenKw = new Set<string>();

    for (const enr of student.enrollments) {
        if (!enr.depositorName) continue;
        const parts = enr.depositorName
            .split(/[,\/]+/)
            .map((p) => p.trim())
            .filter(Boolean);

        for (const part of parts) {
            if (part.length >= 2) {
                try {
                    await prisma.studentAlias.upsert({
                        where: {
                            studentId_aliasName: {
                                studentId: student.id,
                                aliasName: part
                            }
                        },
                        update: {},
                        create: {
                            studentId: student.id,
                            aliasName: part
                        }
                    });
                } catch {
                    // ignore
                }
            }

            const isSafeKeyword =
                part.length >= 3 || (/[가-힣]{2,}/.test(part) && part.length >= 2);
            const lower = part.toLowerCase();
            if (isSafeKeyword && !seenKw.has(lower)) {
                seenKw.add(lower);
                keywords.push({
                    kwLower: lower,
                    instructorId: enr.instructorId || null
                });
            }
        }
    }

    if (keywords.length === 0) return false;

    const unmatchedDeposits = await prisma.depositRecord.findMany({
        where: {
            studentId: null,
            reconciliationStatus: '미확인'
        }
    });

    let matchedAny = false;
    const defaultInstId =
        student.enrollments.find((e) => e.status === 'ACTIVE')?.instructorId ||
        student.enrollments[0]?.instructorId ||
        null;

    for (const dep of unmatchedDeposits) {
        const descLower = (dep.description || '').toLowerCase();
        if (!descLower) continue;

        const hit = keywords.find((k) => descLower.includes(k.kwLower));
        if (hit) {
            await prisma.depositRecord.update({
                where: { id: dep.id },
                data: {
                    studentId: student.id,
                    matchedStudentName: student.name,
                    instructorId: dep.instructorId || hit.instructorId || defaultInstId,
                    reconciliationStatus: '입금확인'
                }
            });
            matchedAny = true;
        }
    }

    return matchedAny;
}

/**
 * 수강료 관리(DepositRecord)의 최근 입금일자를 기준으로
 * 학생 관리(Enrollment)의 담당 강사 및 입금자명(예금주)을 함께 동기화합니다.
 */
export async function syncStudentInstructorFromLatestDeposit(studentId: string | null | undefined) {
    if (!studentId) return;

    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
            enrollments: {
                where: { status: 'ACTIVE' },
                orderBy: { createdAt: 'asc' }
            }
        }
    });

    if (!student) return;

    // 해당 학생과 연결된 최근 입금 내역(담당 강사가 지정된 내역) 조회
    const latestDeposit = await prisma.depositRecord.findFirst({
        where: {
            instructorId: { not: null },
            OR: [
                { studentId: student.id },
                { matchedStudentName: { contains: student.name } }
            ]
        },
        include: {
            instructor: { select: { id: true, name: true } }
        },
        orderBy: [
            { depositDate: 'desc' },
            { createdAt: 'desc' }
        ]
    });

    if (latestDeposit && latestDeposit.instructorId && latestDeposit.instructor) {
        const instName = latestDeposit.instructor.name;
        const defaults = SUBJECT_BY_INSTRUCTOR_NAME[instName] || {
            subjectName: '수강 과목 미지정',
            curriculum: 'KOREAN',
            period: 'SEMESTER',
            gradeGroup: 'MID',
            targetSessionsMonth: 8,
            feePerSession: 937500
        };

        const activeEnrollments = student.enrollments;

        if (activeEnrollments.length === 0) {
            // 퇴원/휴원 등으로 비활성 수강내역만 있는지 확인 (전혀 없을 때만 신규 생성)
            const totalEnrollments = await prisma.enrollment.count({
                where: { studentId: student.id }
            });
            if (totalEnrollments === 0) {
                await prisma.enrollment.create({
                    data: {
                        studentId: student.id,
                        instructorId: latestDeposit.instructorId,
                        subjectName: defaults.subjectName,
                        curriculum: defaults.curriculum,
                        period: defaults.period,
                        gradeGroup: defaults.gradeGroup,
                        feePerSession: defaults.feePerSession,
                        targetSessionsMonth: defaults.targetSessionsMonth,
                        startDate: latestDeposit.depositDate,
                        status: 'ACTIVE'
                    }
                });
            }
        } else if (
            activeEnrollments.length === 1 &&
            activeEnrollments[0].instructorId !== latestDeposit.instructorId
        ) {
            const currentEnr = activeEnrollments[0];
            const shouldUpdateSubject = DEFAULT_SUBJECT_NAMES.has((currentEnr.subjectName || '').trim());

            await prisma.enrollment.update({
                where: { id: currentEnr.id },
                data: {
                    instructorId: latestDeposit.instructorId,
                    ...(shouldUpdateSubject ? { subjectName: defaults.subjectName } : {})
                }
            });
        }
    }

    // 통장 적요 / 입금자명 -> Enrollment.depositorName 자동 동기화
    await syncStudentDepositorFromDeposits(student.id);
}
