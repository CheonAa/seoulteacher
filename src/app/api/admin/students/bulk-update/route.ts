import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { checkServerMenuEditAccess } from "@/lib/menuConfigServer";
import { extractDateYmd, toUtcNoonFromYmd } from "@/lib/attendanceDate";
import {
    calculateManualBaseCarryOver,
    syncMultipleStudentsDepositsAndBillings
} from "@/lib/depositBillingSync";

function calculateStandardTotalFee(
    curriculum: string,
    period: string,
    gradeGroup: string,
    sessions: number
): number {
    let fee = 0;
    if (curriculum === "KOREAN") {
        if (period === "SEMESTER") {
            if (gradeGroup === "ELEM") {
                if (sessions === 8) fee = 7000000;
                else if (sessions === 12) fee = 9400000;
            } else if (gradeGroup === "MID") {
                if (sessions === 8) fee = 7500000;
                else if (sessions === 12) fee = 10500000;
            } else if (gradeGroup === "HIGH") {
                if (sessions === 8) fee = 8000000;
                else if (sessions === 12) fee = 11000000;
            }
        } else if (period === "VACATION") {
            if (gradeGroup === "ELEM") {
                if (sessions === 12) fee = 9400000;
                else if (sessions === 18) fee = 14100000;
                else if (sessions === 24) fee = 15980000;
                else if (sessions === 30) fee = 18800000;
            } else if (gradeGroup === "MID") {
                if (sessions === 12) fee = 10500000;
                else if (sessions === 18) fee = 15750000;
                else if (sessions === 24) fee = 17850000;
                else if (sessions === 30) fee = 21000000;
            } else if (gradeGroup === "HIGH") {
                if (sessions === 12) fee = 11000000;
                else if (sessions === 18) fee = 16500000;
                else if (sessions === 24) fee = 18700000;
                else if (sessions === 30) fee = 22000000;
            }
        }
    } else if (curriculum === "INTERNATIONAL") {
        const base8 = gradeGroup === "G7_9" ? 11000000 : 12500000;
        const perSession = base8 / 8;
        if (period === "SEMESTER") {
            if (sessions === 8) fee = base8;
        } else if (period === "VACATION") {
            if (sessions === 12) fee = (base8 + 4 * perSession) * 0.9;
            else if (sessions === 20) fee = (base8 + 12 * perSession) * 0.8;
        }
    }
    return fee;
}

export type BulkStudentUpdatesPayload = {
    ids: string[];
    updates: {
        // 1) 재원/휴원/퇴원 상태 일괄 변경
        enrollmentStatus?: "ENROLLED" | "PAUSED" | "WITHDRAWN";

        // 2) 학생 기본/차량 정보 일괄 변경
        school?: string | null;
        gradeMode?: "SET" | "INCREMENT" | "CLEAR";
        grade?: string | null;
        gender?: "M" | "F" | null;
        shuttleStatus?: "BOARDING" | "NOT_BOARDING";
        shuttleLocation?: string | null;

        // 3) 수강 과목 필터 (특정 과목/강사 수강 내역만 타겟팅하고 싶을 때 선택 적용)
        targetSubjectFilter?: string | null;
        targetInstructorFilter?: string | null;

        // 4) 수강(Enrollment) 옵션 일괄 변경
        instructorId?: string;
        subjectName?: string;
        curriculum?: "KOREAN" | "INTERNATIONAL";
        period?: "SEMESTER" | "VACATION";
        gradeGroup?: "ELEM" | "MID" | "HIGH" | "G7_9" | "G10_12";
        targetSessionsMonth?: number;
        feePerSession?: number;
        autoRecalculateFee?: boolean;

        // 5) 강의 시작일 · 잔여 회차 기준 일괄 설정 (새로 시작)
        startDate?: string; // YYYY-MM-DD
        remainingSessions?: number | null;
    };
};

export async function PATCH(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
        }

        const role = session.user.role;
        if (role !== "OWNER" && role !== "ADMIN" && role !== "INSTRUCTOR") {
            return NextResponse.json({ error: "일괄 처리 권한이 없습니다." }, { status: 403 });
        }

        const canEdit = await checkServerMenuEditAccess("students", role);
        if (!canEdit) {
            return NextResponse.json(
                { error: "현재 학생 관리 메뉴가 보기 전용 권한으로 설정되어 있습니다." },
                { status: 403 }
            );
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });
        const currentUserId = currentUser?.id || "";

        const body = (await req.json()) as BulkStudentUpdatesPayload;
        const ids = Array.isArray(body?.ids)
            ? Array.from(new Set(body.ids.map((v) => String(v).trim()).filter(Boolean)))
            : [];
        const updates = body?.updates || {};

        if (ids.length === 0) {
            return NextResponse.json(
                { error: "일괄 처리할 학생을 1명 이상 선택해주세요." },
                { status: 400 }
            );
        }

        // 강사는 담당 강사 변경 불가
        if (role === "INSTRUCTOR" && updates.instructorId !== undefined) {
            return NextResponse.json(
                { error: "담당 강사 일괄 변경은 관리자 또는 대표원장만 가능합니다." },
                { status: 403 }
            );
        }

        // 대상 학생 및 수강 과목 조회
        const fetchedStudents = await prisma.student.findMany({
            where: { id: { in: ids } },
            include: {
                enrollments: true
            }
        });

        if (fetchedStudents.length === 0) {
            return NextResponse.json(
                { error: "선택한 학생 데이터를 찾을 수 없습니다." },
                { status: 404 }
            );
        }

        // 강사인 경우 본인이 등록했거나 담당 중인 학생만 허용
        const allowedStudents =
            role === "INSTRUCTOR"
                ? fetchedStudents.filter(
                      (st) =>
                          st.creatorId === currentUserId ||
                          st.enrollments.some((enr) => enr.instructorId === currentUserId)
                  )
                : fetchedStudents;

        if (allowedStudents.length === 0) {
            return NextResponse.json(
                { error: "본인이 담당하거나 등록한 학생만 일괄 변경할 수 있습니다." },
                { status: 403 }
            );
        }

        const allowedStudentIds = allowedStudents.map((s) => s.id);

        // 유효성 검증: 새 담당 강사 존재 여부 확인
        if (updates.instructorId) {
            const targetInst = await prisma.user.findUnique({
                where: { id: updates.instructorId },
                select: { id: true }
            });
            if (!targetInst) {
                return NextResponse.json(
                    { error: "변경할 담당 강사 정보를 찾을 수 없습니다." },
                    { status: 400 }
                );
            }
        }

        let updatedStudentsCount = 0;
        let updatedEnrollmentsCount = 0;

        // 1) Student 레벨 공통 업데이트 필드 구성
        const sharedStudentData: Record<string, any> = {};
        if (
            updates.enrollmentStatus === "ENROLLED" ||
            updates.enrollmentStatus === "PAUSED" ||
            updates.enrollmentStatus === "WITHDRAWN"
        ) {
            sharedStudentData.enrollmentStatus = updates.enrollmentStatus;
        }
        if (updates.school !== undefined) {
            const cleanSchool = updates.school ? String(updates.school).trim() : "";
            sharedStudentData.school = cleanSchool || null;
        }
        if (updates.gender !== undefined) {
            sharedStudentData.gender =
                updates.gender === "M" || updates.gender === "F" ? updates.gender : null;
        }
        if (
            updates.shuttleStatus === "BOARDING" ||
            updates.shuttleStatus === "NOT_BOARDING"
        ) {
            sharedStudentData.shuttleStatus = updates.shuttleStatus;
            if (updates.shuttleStatus === "NOT_BOARDING" && updates.shuttleLocation === undefined) {
                sharedStudentData.shuttleLocation = null;
            }
        }
        if (updates.shuttleLocation !== undefined) {
            const cleanLoc = updates.shuttleLocation
                ? String(updates.shuttleLocation).trim()
                : "";
            sharedStudentData.shuttleLocation = cleanLoc || null;
        }
        if (updates.gradeMode === "SET") {
            const cleanGrade = updates.grade ? String(updates.grade).trim() : "";
            sharedStudentData.grade = cleanGrade || null;
        } else if (updates.gradeMode === "CLEAR") {
            sharedStudentData.grade = null;
        }

        if (Object.keys(sharedStudentData).length > 0 && updates.gradeMode !== "INCREMENT") {
            const res = await prisma.student.updateMany({
                where: { id: { in: allowedStudentIds } },
                data: sharedStudentData as any
            });
            updatedStudentsCount = Math.max(updatedStudentsCount, res.count);
        } else if (updates.gradeMode === "INCREMENT") {
            // 학년 +1 진급 처리 (숫자 부분 추출 후 +1, 예: "10" -> "11", "G9" -> "G10")
            for (const st of allowedStudents) {
                let nextGrade = st.grade;
                if (st.grade && st.grade.trim()) {
                    const match = st.grade.trim().match(/^(.*?)(\d+)(.*)$/);
                    if (match) {
                        const incremented = Number(match[2]) + 1;
                        nextGrade = `${match[1]}${incremented}${match[3]}`;
                    }
                }
                await prisma.student.update({
                    where: { id: st.id },
                    data: {
                        ...sharedStudentData,
                        grade: nextGrade
                    } as any
                });
                updatedStudentsCount += 1;
            }
        }

        // 2) Enrollment 레벨 업데이트 필요 여부 확인
        const hasEnrollmentUpdates = Boolean(
            updates.enrollmentStatus ||
                updates.instructorId ||
                updates.subjectName !== undefined ||
                updates.curriculum ||
                updates.period ||
                updates.gradeGroup ||
                updates.targetSessionsMonth !== undefined ||
                updates.feePerSession !== undefined ||
                updates.autoRecalculateFee ||
                updates.startDate ||
                (updates.remainingSessions !== undefined && updates.remainingSessions !== null)
        );

        const todayYmd = extractDateYmd(new Date());
        let maxSyncYear = Number(todayYmd.slice(0, 4));
        let maxSyncMonth = Number(todayYmd.slice(5, 7));
        const billingSyncStudentIds = new Set<string>();

        if (hasEnrollmentUpdates) {
            const targetSubjectFilter = updates.targetSubjectFilter?.trim() || "";
            const targetInstructorFilter = updates.targetInstructorFilter?.trim() || "";

            for (const st of allowedStudents) {
                const candidateEnrollments = st.enrollments.filter((enr) => {
                    // 강사는 본인 담당 과목만 변경
                    if (role === "INSTRUCTOR" && enr.instructorId !== currentUserId) {
                        return false;
                    }
                    if (targetSubjectFilter && enr.subjectName !== targetSubjectFilter) {
                        return false;
                    }
                    if (targetInstructorFilter && enr.instructorId !== targetInstructorFilter) {
                        return false;
                    }
                    return true;
                });

                for (const enr of candidateEnrollments) {
                    const enrUpdate: Record<string, any> = {};

                    if (updates.enrollmentStatus) {
                        enrUpdate.status =
                            updates.enrollmentStatus === "ENROLLED"
                                ? "ACTIVE"
                                : updates.enrollmentStatus === "PAUSED"
                                  ? "PAUSED"
                                  : "CLOSED";
                        enrUpdate.endDate =
                            updates.enrollmentStatus === "WITHDRAWN" ? new Date() : null;
                    }

                    if (updates.instructorId && role !== "INSTRUCTOR") {
                        enrUpdate.instructorId = updates.instructorId;
                    }

                    if (updates.subjectName !== undefined && updates.subjectName.trim()) {
                        enrUpdate.subjectName = updates.subjectName.trim();
                    }

                    const nextCurriculum = updates.curriculum || enr.curriculum || "KOREAN";
                    const nextPeriod = updates.period || enr.period || "SEMESTER";
                    let nextGradeGroup = updates.gradeGroup || enr.gradeGroup || "ELEM";

                    if (updates.curriculum && !updates.gradeGroup) {
                        if (
                            updates.curriculum === "INTERNATIONAL" &&
                            nextGradeGroup !== "G7_9" &&
                            nextGradeGroup !== "G10_12"
                        ) {
                            nextGradeGroup = "G7_9";
                        } else if (
                            updates.curriculum === "KOREAN" &&
                            (nextGradeGroup === "G7_9" || nextGradeGroup === "G10_12")
                        ) {
                            nextGradeGroup = "ELEM";
                        }
                    }

                    const nextTargetSessions =
                        updates.targetSessionsMonth !== undefined &&
                        Number(updates.targetSessionsMonth) > 0
                            ? Math.round(Number(updates.targetSessionsMonth))
                            : enr.targetSessionsMonth || 8;

                    if (updates.curriculum) enrUpdate.curriculum = nextCurriculum;
                    if (updates.period) enrUpdate.period = nextPeriod;
                    if (updates.gradeGroup || updates.curriculum) {
                        enrUpdate.gradeGroup = nextGradeGroup;
                    }
                    if (
                        updates.targetSessionsMonth !== undefined &&
                        Number(updates.targetSessionsMonth) > 0
                    ) {
                        enrUpdate.targetSessionsMonth = nextTargetSessions;
                    }

                    if (
                        updates.feePerSession !== undefined &&
                        !Number.isNaN(Number(updates.feePerSession)) &&
                        Number(updates.feePerSession) >= 0
                    ) {
                        enrUpdate.feePerSession = Math.round(Number(updates.feePerSession));
                    } else if (updates.autoRecalculateFee) {
                        const totalFee = calculateStandardTotalFee(
                            nextCurriculum,
                            nextPeriod,
                            nextGradeGroup,
                            nextTargetSessions
                        );
                        if (totalFee > 0 && nextTargetSessions > 0) {
                            enrUpdate.feePerSession = Math.round(totalFee / nextTargetSessions);
                        }
                    }

                    // 강의 시작일 · 잔여 회차 기준 설정
                    const hasExplicitStartDate = Boolean(
                        updates.startDate && /^\d{4}-\d{2}-\d{2}/.test(updates.startDate.trim())
                    );
                    const normalizedStartYmd = hasExplicitStartDate
                        ? updates.startDate!.trim().slice(0, 10)
                        : enr.startDate
                          ? extractDateYmd(enr.startDate)
                          : todayYmd;

                    if (hasExplicitStartDate) {
                        enrUpdate.startDate = toUtcNoonFromYmd(normalizedStartYmd);
                    }

                    if (
                        updates.remainingSessions !== undefined &&
                        updates.remainingSessions !== null &&
                        !Number.isNaN(Number(updates.remainingSessions))
                    ) {
                        const desiredRem = Math.round(Number(updates.remainingSessions));
                        const startY = Number(normalizedStartYmd.slice(0, 4));
                        const startM = Number(normalizedStartYmd.slice(5, 7));

                        const manualBase = await calculateManualBaseCarryOver(
                            enr.id,
                            startY,
                            startM,
                            desiredRem,
                            hasExplicitStartDate ? normalizedStartYmd : null
                        );

                        enrUpdate.settlementBaseYear = startY;
                        enrUpdate.settlementBaseMonth = startM;
                        enrUpdate.manualBaseCarryOver = manualBase;
                        enrUpdate.carryOverSessions = Math.max(0, desiredRem);

                        await prisma.monthlyBilling.deleteMany({
                            where: {
                                enrollmentId: enr.id,
                                paidAmount: 0,
                                OR: [
                                    { year: { gt: startY } },
                                    { year: startY, month: { gte: startM } }
                                ]
                            }
                        });

                        if (
                            startY > maxSyncYear ||
                            (startY === maxSyncYear && startM > maxSyncMonth)
                        ) {
                            maxSyncYear = startY;
                            maxSyncMonth = startM;
                        }
                        billingSyncStudentIds.add(st.id);
                    } else if (
                        hasExplicitStartDate ||
                        enrUpdate.feePerSession !== undefined ||
                        enrUpdate.targetSessionsMonth !== undefined
                    ) {
                        billingSyncStudentIds.add(st.id);
                    }

                    if (Object.keys(enrUpdate).length > 0) {
                        await prisma.enrollment.update({
                            where: { id: enr.id },
                            data: enrUpdate
                        });
                        updatedEnrollmentsCount += 1;
                    }
                }
            }
        }

        if (billingSyncStudentIds.size > 0) {
            await syncMultipleStudentsDepositsAndBillings(
                Array.from(billingSyncStudentIds),
                maxSyncYear,
                maxSyncMonth
            );
        }

        const finalAffectedStudents = Math.max(
            updatedStudentsCount,
            allowedStudents.length
        );

        return NextResponse.json({
            success: true,
            updatedStudentsCount: finalAffectedStudents,
            updatedEnrollmentsCount,
            skippedCount: ids.length - allowedStudents.length,
            message: `${allowedStudents.length}명의 학생 일괄 처리가 완료되었습니다.`
        });
    } catch (error: any) {
        console.error("PATCH Bulk Students Update Error:", error);
        return NextResponse.json(
            { error: error.message || "학생 일괄 처리 중 오류가 발생했습니다." },
            { status: 500 }
        );
    }
}
