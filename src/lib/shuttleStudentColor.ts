import { prisma } from "@/lib/prisma";
import { normalizeShuttleStudentKey } from "@/lib/shuttleUtils";

export interface StudentColorInfo {
    instructorId: string;
    instructorName: string;
    color: string;
    allInstructorIds?: string[];
}

/**
 * 서울학원 원본 차량 시간표 엑셀 셀 배경색 -> 담당 강사 매핑 보조 테이블
 * (학생 관리에 아직 미등록된 신입생이나 복수 과목 수강생의 요일별 담당 강사 판별에 활용)
 */
export function inferInstructorHintFromExcelColor(
    excelHex: string | null | undefined,
    instructors: { id: string; name: string; color: string | null }[]
): { id: string; name: string; color: string } | null {
    if (!excelHex) return null;
    const upper = excelHex.trim().toUpperCase();

    let targetKeyword: string | null = null;
    // 연두(#E2F0D9, #C5E0B4, #A9D18E) -> 유재숙(수학)
    if (upper === "#E2F0D9" || upper === "#C5E0B4" || upper === "#A9D18E") {
        targetKeyword = "유재숙";
    }
    // 노랑/골드(#FFD966, #FFE699, #FFF2CC) -> 강용구
    else if (upper === "#FFD966" || upper === "#FFE699" || upper === "#FFF2CC") {
        targetKeyword = "강용구";
    }
    // 파랑/하늘(#8FAADC, #B4C7E7, #9DC3E6, #BDD7EE) -> 최남규
    else if (
        upper === "#8FAADC" ||
        upper === "#B4C7E7" ||
        upper === "#9DC3E6" ||
        upper === "#BDD7EE"
    ) {
        targetKeyword = "최남규";
    }
    // 핑크/보라(#E78DCB, #F4B183 제외 핑크 계열) -> 토마스
    else if (upper === "#E78DCB" || upper === "#F2CEEF" || upper === "#FF99CC") {
        targetKeyword = "토마스";
    }

    if (!targetKeyword) return null;

    const found = instructors.find((inst) => inst.name.includes(targetKeyword!));
    if (!found || !found.color) return null;
    return {
        id: found.id,
        name: found.name,
        color: found.color
    };
}

/**
 * 전체 학생의 수강 정보(Enrollment -> Instructor)로부터
 * 학생명(공백 무시 정규화 키) -> 담당 강사 시간표 색상 맵과 강사 범례 목록을 생성합니다.
 */
export async function getShuttleColorContext(): Promise<{
    instructors: { id: string; name: string; color: string }[];
    studentColorMap: Record<string, StudentColorInfo>;
    studentCandidatesMap: Map<string, StudentColorInfo[]>;
}> {
    const [rawInstructors, rawStudents] = await Promise.all([
        prisma.user.findMany({
            where: { role: "INSTRUCTOR" },
            select: { id: true, name: true, color: true },
            orderBy: { name: "asc" }
        }),
        prisma.student.findMany({
            select: {
                name: true,
                enrollments: {
                    select: {
                        status: true,
                        instructorId: true,
                        createdAt: true,
                        instructor: {
                            select: { id: true, name: true, color: true }
                        }
                    },
                    orderBy: { createdAt: "desc" }
                }
            }
        })
    ]);

    const instructors = rawInstructors.map((i) => ({
        id: i.id,
        name: i.name,
        color: i.color || "#E2E8F0"
    }));

    const studentCandidatesMap = new Map<string, StudentColorInfo[]>();

    const addCandidate = (key: string, info: StudentColorInfo) => {
        if (!key) return;
        const arr = studentCandidatesMap.get(key) || [];
        if (!arr.some((x) => x.instructorId === info.instructorId)) {
            arr.push(info);
            studentCandidatesMap.set(key, arr);
        }
    };

    for (const st of rawStudents) {
        if (!st.enrollments || st.enrollments.length === 0) continue;

        // ACTIVE 수강 과목 우선, 없으면 최근 수강 과목 사용
        const activeEnrs = st.enrollments.filter((e) => e.status === "ACTIVE");
        const targetEnrs = activeEnrs.length > 0 ? activeEnrs : st.enrollments;

        const fullKey = normalizeShuttleStudentKey(st.name);
        // "강민혁_중수" -> "강민혁" 기본 이름 키도 함께 후보 등록
        const baseName = st.name.replace(/_.*$/, "").trim();
        const baseKey = normalizeShuttleStudentKey(baseName);

        for (const enr of targetEnrs) {
            if (!enr.instructor) continue;
            const info: StudentColorInfo = {
                instructorId: enr.instructor.id,
                instructorName: enr.instructor.name,
                color: enr.instructor.color || "#E2E8F0"
            };
            addCandidate(fullKey, info);
            if (baseKey && baseKey !== fullKey) {
                addCandidate(baseKey, info);
            }
        }
    }

    // 성을 생략한 이름(예: "준성" -> "김준성"/"이준성")이 동일 강사인 경우 보조 매핑
    for (const st of rawStudents) {
        const clean = st.name.replace(/_.*$/, "").trim();
        if (clean.length === 3 && /^[가-힣]{3}$/.test(clean)) {
            const givenKey = normalizeShuttleStudentKey(clean.slice(1));
            if (!studentCandidatesMap.has(givenKey)) {
                const fullCands = studentCandidatesMap.get(normalizeShuttleStudentKey(clean));
                if (fullCands && fullCands.length > 0) {
                    for (const c of fullCands) addCandidate(givenKey, c);
                }
            }
        }
    }

    const studentColorMap: Record<string, StudentColorInfo> = {};
    for (const [k, list] of studentCandidatesMap.entries()) {
        if (list.length > 0) {
            studentColorMap[k] = {
                ...list[0],
                allInstructorIds: list.map((x) => x.instructorId)
            };
        }
    }

    return {
        instructors,
        studentColorMap,
        studentCandidatesMap
    };
}
