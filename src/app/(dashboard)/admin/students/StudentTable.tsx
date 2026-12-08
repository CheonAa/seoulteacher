"use client";

import { useState, useEffect, useMemo } from "react";
import {
    Search,
    QrCode,
    X,
    Edit2,
    Trash2,
    AlertTriangle,
    User,
    SlidersHorizontal,
    Save,
    List,
    FileSpreadsheet,
    CheckSquare,
    RotateCcw,
    Filter,
    Bus,
    Layers,
    CheckCircle2
} from "lucide-react";
import QRCode from "qrcode";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ExcelStudentUploader from "@/components/ExcelStudentUploader";
import * as XLSX from "xlsx";

type StudentEnrollmentItem = {
    id: string;
    instructorId: string;
    subjectName: string;
    curriculum?: string | null;
    period?: string | null;
    gradeGroup?: string | null;
    instructor: { id?: string; name: string };
    feePerSession: number;
    targetSessionsMonth: number;
    depositorName?: string | null;
    status?: string | null;
    startDate?: string | null;
    remainingSessions?: number;
    hasManualBaseline?: boolean;
};

type StudentData = {
    id: string;
    name: string;
    englishName?: string | null;
    gender: string | null;
    school: string | null;
    grade: string | null;
    phone: string | null;
    qrToken: string;
    shuttleStatus?: string | null;
    shuttleLocation?: string | null;
    enrollmentStatus?: string | null;
    enrollments: StudentEnrollmentItem[];
    creatorId: string | null;
};

function getNormalizedStudentStatus(raw?: string | null): "ENROLLED" | "PAUSED" | "WITHDRAWN" {
    if (raw === "PAUSED") return "PAUSED";
    if (raw === "WITHDRAWN" || raw === "CLOSED") return "WITHDRAWN";
    return "ENROLLED";
}

function getStudentStatusLabel(raw?: string | null): string {
    const st = getNormalizedStudentStatus(raw);
    if (st === "PAUSED") return "휴원";
    if (st === "WITHDRAWN") return "퇴원";
    return "재원";
}

function getStudentDepositors(student: StudentData): string[] {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const enr of student.enrollments || []) {
        if (!enr.depositorName) continue;
        for (const part of enr.depositorName.split(",")) {
            const trimmed = part.trim();
            const key = trimmed.toLowerCase();
            if (trimmed && !seen.has(key)) {
                seen.add(key);
                list.push(trimmed);
            }
        }
    }
    return list;
}

function getLocalTodayYmd(): string {
    return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export default function StudentTable({
    initialStudents,
    instructors,
    currentUserId,
    currentUserRole,
    canEdit = true
}: {
    initialStudents: StudentData[];
    instructors: { id: string; name: string }[];
    currentUserId: string;
    currentUserRole: string;
    canEdit?: boolean;
}) {
    const router = useRouter();

    // 검색 및 다차원 조회 필터 상태
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState<"ALL" | "ENROLLED" | "PAUSED" | "WITHDRAWN">(
        "ALL"
    );
    const [instructorFilter, setInstructorFilter] = useState<string>("ALL");
    const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
    const [schoolFilter, setSchoolFilter] = useState<string>("ALL");
    const [gradeFilter, setGradeFilter] = useState<string>("ALL");
    const [shuttleFilter, setShuttleFilter] = useState<"ALL" | "BOARDING" | "NOT_BOARDING">("ALL");
    const [courseTypeFilter, setCourseTypeFilter] = useState<
        "ALL" | "KOREAN" | "INTERNATIONAL" | "SEMESTER" | "VACATION"
    >("ALL");
    const [remainingFilter, setRemainingFilter] = useState<
        "ALL" | "LOW_1" | "DEPLETED_0" | "NORMAL_2"
    >("ALL");
    const [genderFilter, setGenderFilter] = useState<"ALL" | "M" | "F">("ALL");

    // QR 모달 상태
    const [selectedQrStudent, setSelectedQrStudent] = useState<StudentData | null>(null);
    const [qrImageUrl, setQrImageUrl] = useState<string>("");

    // 단일 삭제 상태
    const [studentToDelete, setStudentToDelete] = useState<StudentData | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // 다중 체크박스 선택 및 일괄 작업 상태
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isBulkDeleting, setIsBulkDeleting] = useState(false);
    const [isBulkUpdating, setIsBulkUpdating] = useState(false);
    const [bulkFeedback, setBulkFeedback] = useState<{
        type: "success" | "error";
        text: string;
    } | null>(null);

    // 기타 옵션 일괄 변경 모달 상태
    const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
    const [applyStatus, setApplyStatus] = useState(false);
    const [bulkStatusValue, setBulkStatusValue] = useState<"ENROLLED" | "PAUSED" | "WITHDRAWN">(
        "ENROLLED"
    );

    const [applySchool, setApplySchool] = useState(false);
    const [bulkSchoolValue, setBulkSchoolValue] = useState("");

    const [applyGrade, setApplyGrade] = useState(false);
    const [bulkGradeMode, setBulkGradeMode] = useState<"SET" | "INCREMENT" | "CLEAR">("SET");
    const [bulkGradeValue, setBulkGradeValue] = useState("");

    const [applyGender, setApplyGender] = useState(false);
    const [bulkGenderValue, setBulkGenderValue] = useState<"M" | "F">("M");

    const [applyShuttle, setApplyShuttle] = useState(false);
    const [bulkShuttleStatus, setBulkShuttleStatus] = useState<"BOARDING" | "NOT_BOARDING">(
        "BOARDING"
    );
    const [bulkShuttleLocation, setBulkShuttleLocation] = useState("");

    // 수강 과목 타겟 범위 (다과목 학생 대상 정밀 필터)
    const [bulkTargetSubjectFilter, setBulkTargetSubjectFilter] = useState<string>("");
    const [bulkTargetInstructorFilter, setBulkTargetInstructorFilter] = useState<string>("");

    const [applyInstructor, setApplyInstructor] = useState(false);
    const [bulkInstructorId, setBulkInstructorId] = useState<string>(
        instructors[0]?.id || ""
    );

    const [applySubjectName, setApplySubjectName] = useState(false);
    const [bulkSubjectName, setBulkSubjectName] = useState("");

    const [applyCurriculum, setApplyCurriculum] = useState(false);
    const [bulkCurriculum, setBulkCurriculum] = useState<"KOREAN" | "INTERNATIONAL">("KOREAN");

    const [applyPeriod, setApplyPeriod] = useState(false);
    const [bulkPeriod, setBulkPeriod] = useState<"SEMESTER" | "VACATION">("SEMESTER");

    const [applyGradeGroup, setApplyGradeGroup] = useState(false);
    const [bulkGradeGroup, setBulkGradeGroup] = useState<
        "ELEM" | "MID" | "HIGH" | "G7_9" | "G10_12"
    >("ELEM");

    const [applyTargetSessions, setApplyTargetSessions] = useState(false);
    const [bulkTargetSessions, setBulkTargetSessions] = useState<string>("8");

    const [applyFee, setApplyFee] = useState(false);
    const [bulkFeeMode, setBulkFeeMode] = useState<"AUTO" | "MANUAL">("AUTO");
    const [bulkFeePerSession, setBulkFeePerSession] = useState<string>("875000");

    const [applyStartDate, setApplyStartDate] = useState(false);
    const [bulkStartDate, setBulkStartDate] = useState<string>(getLocalTodayYmd);

    const [applyRemainingSessions, setApplyRemainingSessions] = useState(false);
    const [bulkRemainingSessions, setBulkRemainingSessions] = useState<string>("8");

    // 엑셀 다운로드 상태
    const [isDownloading, setIsDownloading] = useState(false);

    // 단일 과목 강의 시작일 · 잔여회차 빠른 설정 모달 상태
    const [editingBaseTarget, setEditingBaseTarget] = useState<{
        studentName: string;
        enrollmentId: string;
        subjectName: string;
        instructorName: string;
        startDate: string;
        remainingSessions: string;
    } | null>(null);
    const [savingBase, setSavingBase] = useState(false);

    // 드롭다운 옵션 동적 집계 (강사별, 과목별, 학교별, 학년별)
    const filterOptions = useMemo(() => {
        const instCounts = new Map<string, { id: string; name: string; count: number }>();
        for (const inst of instructors) {
            instCounts.set(inst.id, { id: inst.id, name: inst.name, count: 0 });
        }

        const subjectCounts = new Map<string, number>();
        const schoolCounts = new Map<string, number>();
        const gradeCounts = new Map<string, number>();
        let noEnrollmentCount = 0;
        let noSchoolCount = 0;
        let noGradeCount = 0;

        for (const st of initialStudents) {
            // 학교 집계
            const school = st.school?.trim() || "";
            if (school) {
                schoolCounts.set(school, (schoolCounts.get(school) || 0) + 1);
            } else {
                noSchoolCount += 1;
            }

            // 학년 집계
            const grade = st.grade?.trim() || "";
            if (grade) {
                gradeCounts.set(grade, (gradeCounts.get(grade) || 0) + 1);
            } else {
                noGradeCount += 1;
            }

            // 과목 및 강사 집계 (학생 기준 중복 카운트 방지)
            if (!st.enrollments || st.enrollments.length === 0) {
                noEnrollmentCount += 1;
            } else {
                const seenInst = new Set<string>();
                const seenSubj = new Set<string>();
                for (const enr of st.enrollments) {
                    if (enr.instructorId && !seenInst.has(enr.instructorId)) {
                        seenInst.add(enr.instructorId);
                        const existing = instCounts.get(enr.instructorId);
                        if (existing) {
                            existing.count += 1;
                        } else {
                            instCounts.set(enr.instructorId, {
                                id: enr.instructorId,
                                name: enr.instructor?.name || "미상",
                                count: 1
                            });
                        }
                    }
                    const subj = enr.subjectName?.trim() || "";
                    if (subj && !seenSubj.has(subj)) {
                        seenSubj.add(subj);
                        subjectCounts.set(subj, (subjectCounts.get(subj) || 0) + 1);
                    }
                }
            }
        }

        const instructorList = Array.from(instCounts.values()).sort((a, b) =>
            a.name.localeCompare(b.name, "ko")
        );
        const subjectList = Array.from(subjectCounts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => a.name.localeCompare(b.name, "ko"));
        const schoolList = Array.from(schoolCounts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => a.name.localeCompare(b.name, "ko"));
        const gradeList = Array.from(gradeCounts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => {
                const na = parseInt(a.name.replace(/\D/g, ""), 10);
                const nb = parseInt(b.name.replace(/\D/g, ""), 10);
                if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
                return a.name.localeCompare(b.name, "ko");
            });

        return {
            instructorList,
            subjectList,
            schoolList,
            gradeList,
            noEnrollmentCount,
            noSchoolCount,
            noGradeCount
        };
    }, [initialStudents, instructors]);

    const hasDetailedFilter =
        searchTerm.trim() !== "" ||
        instructorFilter !== "ALL" ||
        subjectFilter !== "ALL" ||
        schoolFilter !== "ALL" ||
        gradeFilter !== "ALL" ||
        shuttleFilter !== "ALL" ||
        courseTypeFilter !== "ALL" ||
        remainingFilter !== "ALL" ||
        genderFilter !== "ALL";

    const hasAnyFilter = hasDetailedFilter || statusFilter !== "ALL";

    const resetAllFilters = () => {
        setSearchTerm("");
        setStatusFilter("ALL");
        setInstructorFilter("ALL");
        setSubjectFilter("ALL");
        setSchoolFilter("ALL");
        setGradeFilter("ALL");
        setShuttleFilter("ALL");
        setCourseTypeFilter("ALL");
        setRemainingFilter("ALL");
        setGenderFilter("ALL");
    };

    // 상태 탭(전체/재원/휴원/퇴원)을 제외한 상세 조건으로 1차 필터링 -> 탭별 인원수를 정확히 계산
    const preStatusFilteredStudents = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();

        return initialStudents.filter((student) => {
            // 1. 강사별 필터
            if (instructorFilter !== "ALL") {
                if (instructorFilter === "__NONE__") {
                    if (student.enrollments.length > 0) return false;
                } else if (!student.enrollments.some((e) => e.instructorId === instructorFilter)) {
                    return false;
                }
            }

            // 2. 과목별 필터
            if (subjectFilter !== "ALL") {
                if (subjectFilter === "__NONE__") {
                    if (student.enrollments.length > 0) return false;
                } else if (
                    !student.enrollments.some((e) => (e.subjectName || "").trim() === subjectFilter)
                ) {
                    return false;
                }
            }

            // 3. 학교별 필터
            if (schoolFilter !== "ALL") {
                const schoolVal = (student.school || "").trim();
                if (schoolFilter === "__NONE__") {
                    if (schoolVal !== "") return false;
                } else if (schoolVal !== schoolFilter) {
                    return false;
                }
            }

            // 4. 학년별 필터
            if (gradeFilter !== "ALL") {
                const gradeVal = (student.grade || "").trim();
                if (gradeFilter === "__NONE__") {
                    if (gradeVal !== "") return false;
                } else if (gradeVal !== gradeFilter) {
                    return false;
                }
            }

            // 5. 차량 탑승 여부 필터
            if (shuttleFilter !== "ALL") {
                const isBoarding = student.shuttleStatus === "BOARDING";
                if (shuttleFilter === "BOARDING" && !isBoarding) return false;
                if (shuttleFilter === "NOT_BOARDING" && isBoarding) return false;
            }

            // 6. 교육과정 · 기간 필터
            if (courseTypeFilter !== "ALL") {
                if (courseTypeFilter === "KOREAN" || courseTypeFilter === "INTERNATIONAL") {
                    if (
                        !student.enrollments.some(
                            (e) => (e.curriculum || "KOREAN") === courseTypeFilter
                        )
                    ) {
                        return false;
                    }
                } else if (courseTypeFilter === "SEMESTER" || courseTypeFilter === "VACATION") {
                    if (
                        !student.enrollments.some(
                            (e) => (e.period || "SEMESTER") === courseTypeFilter
                        )
                    ) {
                        return false;
                    }
                }
            }

            // 7. 잔여 회차 필터
            if (remainingFilter !== "ALL") {
                if (student.enrollments.length === 0) return false;
                if (
                    remainingFilter === "LOW_1" &&
                    !student.enrollments.some((e) => (e.remainingSessions ?? 0) <= 1)
                ) {
                    return false;
                }
                if (
                    remainingFilter === "DEPLETED_0" &&
                    !student.enrollments.some((e) => (e.remainingSessions ?? 0) <= 0)
                ) {
                    return false;
                }
                if (
                    remainingFilter === "NORMAL_2" &&
                    !student.enrollments.every((e) => (e.remainingSessions ?? 0) >= 2)
                ) {
                    return false;
                }
            }

            // 8. 성별 필터
            if (genderFilter !== "ALL") {
                if ((student.gender || "").toUpperCase() !== genderFilter) return false;
            }

            // 9. 통합 검색어 (이름, 영문명, 학교, 연락처, 입금자명, 과목명, 강사명, 차량탑승지)
            if (!q) return true;

            const depositorHit = student.enrollments.some(
                (e) => e.depositorName && e.depositorName.toLowerCase().includes(q)
            );
            const subjectOrInstHit = student.enrollments.some(
                (e) =>
                    e.subjectName.toLowerCase().includes(q) ||
                    (e.instructor?.name && e.instructor.name.toLowerCase().includes(q))
            );

            return (
                student.name.toLowerCase().includes(q) ||
                Boolean(student.englishName && student.englishName.toLowerCase().includes(q)) ||
                Boolean(student.school && student.school.toLowerCase().includes(q)) ||
                Boolean(student.phone && student.phone.toLowerCase().includes(q)) ||
                Boolean(
                    student.shuttleLocation && student.shuttleLocation.toLowerCase().includes(q)
                ) ||
                depositorHit ||
                subjectOrInstHit
            );
        });
    }, [
        initialStudents,
        searchTerm,
        instructorFilter,
        subjectFilter,
        schoolFilter,
        gradeFilter,
        shuttleFilter,
        courseTypeFilter,
        remainingFilter,
        genderFilter
    ]);

    const statusCounts = useMemo(
        () => ({
            ALL: preStatusFilteredStudents.length,
            ENROLLED: preStatusFilteredStudents.filter(
                (s) => getNormalizedStudentStatus(s.enrollmentStatus) === "ENROLLED"
            ).length,
            PAUSED: preStatusFilteredStudents.filter(
                (s) => getNormalizedStudentStatus(s.enrollmentStatus) === "PAUSED"
            ).length,
            WITHDRAWN: preStatusFilteredStudents.filter(
                (s) => getNormalizedStudentStatus(s.enrollmentStatus) === "WITHDRAWN"
            ).length
        }),
        [preStatusFilteredStudents]
    );

    const filteredStudents = useMemo(() => {
        if (statusFilter === "ALL") return preStatusFilteredStudents;
        return preStatusFilteredStudents.filter(
            (student) => getNormalizedStudentStatus(student.enrollmentStatus) === statusFilter
        );
    }, [preStatusFilteredStudents, statusFilter]);

    // initialStudents 갱신 시 이미 삭제된 ID가 selectedIds에 남지 않도록 정리
    useEffect(() => {
        const validSet = new Set(initialStudents.map((s) => s.id));
        setSelectedIds((prev) => {
            let changed = false;
            const next = new Set<string>();
            prev.forEach((id) => {
                if (validSet.has(id)) next.add(id);
                else changed = true;
            });
            return changed ? next : prev;
        });
    }, [initialStudents]);

    const handleSaveOwnerBase = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingBaseTarget) return;
        setSavingBase(true);
        try {
            const res = await fetch("/api/admin/enrollment/settlement-base", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    enrollmentId: editingBaseTarget.enrollmentId,
                    startDate: editingBaseTarget.startDate,
                    remainingSessions: Number(editingBaseTarget.remainingSessions)
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "저장 실패");
            setEditingBaseTarget(null);
            router.refresh();
        } catch (err: any) {
            alert(err.message || "시작일·잔여 회차 저장 중 오류가 발생했습니다.");
        } finally {
            setSavingBase(false);
        }
    };

    useEffect(() => {
        if (selectedQrStudent) {
            QRCode.toDataURL(selectedQrStudent.qrToken, {
                width: 300,
                margin: 2,
                color: { dark: "#0f172a", light: "#ffffff" }
            })
                .then((url) => setQrImageUrl(url))
                .catch((err) => console.error(err));
        } else {
            setQrImageUrl("");
        }
    }, [selectedQrStudent]);

    const allFilteredSelected =
        filteredStudents.length > 0 &&
        filteredStudents.every((s) => selectedIds.has(s.id));

    const toggleSelectAllFiltered = () => {
        if (filteredStudents.length === 0) return;
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (allFilteredSelected) {
                filteredStudents.forEach((s) => next.delete(s.id));
            } else {
                filteredStudents.forEach((s) => next.add(s.id));
            }
            return next;
        });
    };

    const toggleSelectOne = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    // 원클릭 재원/휴원/퇴원 일괄 처리 (강사 · 관리자 · 대표원장 공통)
    const handleQuickBulkStatus = async (
        targetStatus: "ENROLLED" | "PAUSED" | "WITHDRAWN"
    ) => {
        if (selectedIds.size === 0) return;
        const label = getStudentStatusLabel(targetStatus);
        if (
            !confirm(
                `선택한 ${selectedIds.size}명의 학생을 [${label}] 상태로 일괄 변경하시겠습니까?`
            )
        ) {
            return;
        }

        setIsBulkUpdating(true);
        setBulkFeedback(null);
        try {
            const res = await fetch("/api/admin/students/bulk-update", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ids: Array.from(selectedIds),
                    updates: { enrollmentStatus: targetStatus }
                })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "일괄 상태 변경에 실패했습니다.");
            }
            setBulkFeedback({
                type: "success",
                text: `${data.updatedStudentsCount || selectedIds.size}명의 학생이 [${label}] 상태로 일괄 처리되었습니다.`
            });
            setSelectedIds(new Set());
            router.refresh();
        } catch (err: any) {
            setBulkFeedback({
                type: "error",
                text: err.message || "일괄 상태 변경 중 오류가 발생했습니다."
            });
        } finally {
            setIsBulkUpdating(false);
        }
    };

    // 기타 옵션 통합 일괄 변경 모달 열기
    const openBulkOptionsModal = () => {
        setApplyStatus(false);
        setApplySchool(false);
        setApplyGrade(false);
        setApplyGender(false);
        setApplyShuttle(false);
        setApplyInstructor(false);
        setApplySubjectName(false);
        setApplyCurriculum(false);
        setApplyPeriod(false);
        setApplyGradeGroup(false);
        setApplyTargetSessions(false);
        setApplyFee(false);
        setApplyStartDate(false);
        setApplyRemainingSessions(false);

        // 현재 목록에 과목/강사 필터가 걸려 있으면 기본 타겟으로 자동 제안
        setBulkTargetSubjectFilter(
            subjectFilter !== "ALL" && subjectFilter !== "__NONE__" ? subjectFilter : ""
        );
        setBulkTargetInstructorFilter(
            instructorFilter !== "ALL" && instructorFilter !== "__NONE__"
                ? instructorFilter
                : ""
        );
        if (!bulkInstructorId && instructors[0]?.id) {
            setBulkInstructorId(instructors[0].id);
        }
        setIsBulkModalOpen(true);
    };

    const handleApplyBulkModal = async (e: React.FormEvent) => {
        e.preventDefault();
        if (selectedIds.size === 0) return;

        const updates: Record<string, any> = {};
        const summaryParts: string[] = [];

        if (applyStatus) {
            updates.enrollmentStatus = bulkStatusValue;
            summaryParts.push(`재원상태 → ${getStudentStatusLabel(bulkStatusValue)}`);
        }
        if (applySchool) {
            updates.school = bulkSchoolValue.trim() || null;
            summaryParts.push(`학교 → ${bulkSchoolValue.trim() || "(비움)"}`);
        }
        if (applyGrade) {
            updates.gradeMode = bulkGradeMode;
            if (bulkGradeMode === "SET") {
                updates.grade = bulkGradeValue.trim() || null;
                summaryParts.push(`학년 → ${bulkGradeValue.trim() || "(비움)"}`);
            } else if (bulkGradeMode === "INCREMENT") {
                summaryParts.push("학년 +1 자동 진급");
            } else {
                summaryParts.push("학년 비우기");
            }
        }
        if (applyGender) {
            updates.gender = bulkGenderValue;
            summaryParts.push(`성별 → ${bulkGenderValue === "M" ? "남(M)" : "여(F)"}`);
        }
        if (applyShuttle) {
            updates.shuttleStatus = bulkShuttleStatus;
            updates.shuttleLocation =
                bulkShuttleStatus === "BOARDING"
                    ? bulkShuttleLocation.trim() || null
                    : null;
            summaryParts.push(
                bulkShuttleStatus === "BOARDING"
                    ? `차량 탑승(${bulkShuttleLocation.trim() || "정류장 미지정"})`
                    : "차량 미탑승"
            );
        }

        if (
            applyInstructor &&
            (currentUserRole === "OWNER" || currentUserRole === "ADMIN") &&
            bulkInstructorId
        ) {
            updates.instructorId = bulkInstructorId;
            const instName =
                instructors.find((i) => i.id === bulkInstructorId)?.name || "선택 강사";
            summaryParts.push(`담당 강사 → ${instName}`);
        }
        if (applySubjectName) {
            if (!bulkSubjectName.trim()) {
                alert("일괄 변경할 수강 과목명을 입력해주세요.");
                return;
            }
            updates.subjectName = bulkSubjectName.trim();
            summaryParts.push(`수강 과목명 → ${bulkSubjectName.trim()}`);
        }
        if (applyCurriculum) {
            updates.curriculum = bulkCurriculum;
            summaryParts.push(
                `교육과정 → ${bulkCurriculum === "KOREAN" ? "한국 교육과정" : "해외/국제 과정"}`
            );
        }
        if (applyPeriod) {
            updates.period = bulkPeriod;
            summaryParts.push(
                `수강 기간 → ${bulkPeriod === "SEMESTER" ? "정규 학기" : "방학 특강"}`
            );
        }
        if (applyGradeGroup) {
            updates.gradeGroup = bulkGradeGroup;
            summaryParts.push(`수강 학년구분 → ${bulkGradeGroup}`);
        }
        if (applyTargetSessions) {
            const num = Number(bulkTargetSessions);
            if (!num || num <= 0) {
                alert("유효한 월 목표 회차(1 이상)를 입력해주세요.");
                return;
            }
            updates.targetSessionsMonth = Math.round(num);
            summaryParts.push(`월 목표회차 → ${Math.round(num)}회`);
        }
        if (applyFee) {
            if (bulkFeeMode === "AUTO") {
                updates.autoRecalculateFee = true;
                summaryParts.push("1회 수강료 → 표준 단가표 자동 재계산");
            } else {
                const feeNum = Number(bulkFeePerSession);
                if (Number.isNaN(feeNum) || feeNum < 0) {
                    alert("유효한 1회차 수강료를 입력해주세요.");
                    return;
                }
                updates.feePerSession = Math.round(feeNum);
                summaryParts.push(
                    `1회 수강료 → ${Math.round(feeNum).toLocaleString()} VND`
                );
            }
        }
        if (applyStartDate) {
            if (!bulkStartDate) {
                alert("강의 시작일을 선택해주세요.");
                return;
            }
            updates.startDate = bulkStartDate;
            summaryParts.push(`강의 시작일 → ${bulkStartDate}`);
        }
        if (applyRemainingSessions) {
            if (
                bulkRemainingSessions === "" ||
                Number.isNaN(Number(bulkRemainingSessions))
            ) {
                alert("시작 잔여 회차를 숫자로 입력해주세요.");
                return;
            }
            updates.remainingSessions = Math.round(Number(bulkRemainingSessions));
            summaryParts.push(`잔여 회차 기준 → ${Math.round(Number(bulkRemainingSessions))}회`);
        }

        if (summaryParts.length === 0) {
            alert("일괄 적용할 항목을 1개 이상 체크해주세요.");
            return;
        }

        if (bulkTargetSubjectFilter) {
            updates.targetSubjectFilter = bulkTargetSubjectFilter;
        }
        if (bulkTargetInstructorFilter && currentUserRole !== "INSTRUCTOR") {
            updates.targetInstructorFilter = bulkTargetInstructorFilter;
        }

        if (
            !confirm(
                `선택한 ${selectedIds.size}명의 학생에게 아래 일괄 변경을 적용하시겠습니까?\n\n• ${summaryParts.join("\n• ")}`
            )
        ) {
            return;
        }

        setIsBulkUpdating(true);
        setBulkFeedback(null);
        try {
            const res = await fetch("/api/admin/students/bulk-update", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ids: Array.from(selectedIds),
                    updates
                })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "일괄 변경에 실패했습니다.");
            }
            setIsBulkModalOpen(false);
            setSelectedIds(new Set());
            setBulkFeedback({
                type: "success",
                text: `${data.updatedStudentsCount || selectedIds.size}명 학생 일괄 변경 완료 (${summaryParts.join(", ")})`
            });
            router.refresh();
        } catch (err: any) {
            alert(err.message || "일괄 변경 중 오류가 발생했습니다.");
        } finally {
            setIsBulkUpdating(false);
        }
    };

    const handleDelete = async () => {
        if (!studentToDelete) return;

        setIsDeleting(true);
        try {
            const res = await fetch(`/api/admin/students/${studentToDelete.id}`, {
                method: "DELETE"
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "삭제에 실패했습니다.");
            }

            setStudentToDelete(null);
            router.refresh();
        } catch (error: any) {
            console.error(error);
            alert(error.message || "삭제 중 오류가 발생했습니다.");
        } finally {
            setIsDeleting(false);
        }
    };

    const deletableSelectedIds = useMemo(() => {
        if (currentUserRole === "OWNER") return Array.from(selectedIds);
        if (currentUserRole === "ADMIN") {
            return initialStudents
                .filter((s) => selectedIds.has(s.id) && s.creatorId === currentUserId)
                .map((s) => s.id);
        }
        return [];
    }, [selectedIds, currentUserRole, initialStudents, currentUserId]);

    const handleBulkDelete = async () => {
        if (selectedIds.size === 0) return;
        if (deletableSelectedIds.length === 0) {
            alert("관리자는 본인이 등록한 학생만 영구 삭제할 수 있습니다. (퇴원 처리는 모든 학생에 대해 가능합니다.)");
            return;
        }

        const partialNotice =
            deletableSelectedIds.length < selectedIds.size
                ? `\n(선택된 ${selectedIds.size}명 중 본인 등록 학생 ${deletableSelectedIds.length}명만 삭제됩니다.)`
                : "";

        if (
            !confirm(
                `선택한 ${deletableSelectedIds.length}명의 학생을 영구 삭제하시겠습니까?${partialNotice}\n주의: 등록된 학부모, 수강 내역, 출결 및 급여 관련 데이터가 영구 삭제됩니다.`
            )
        ) {
            return;
        }

        setIsBulkDeleting(true);
        try {
            const res = await fetch("/api/admin/students/bulk-delete", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: deletableSelectedIds })
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "일괄 삭제에 실패했습니다.");
            }

            const data = await res.json();
            setBulkFeedback({
                type: "success",
                text: data.message || `${deletableSelectedIds.length}명의 학생이 삭제되었습니다.`
            });
            setSelectedIds(new Set());
            router.refresh();
        } catch (error: any) {
            console.error(error);
            alert(error.message || "삭제 중 오류가 발생했습니다.");
        } finally {
            setIsBulkDeleting(false);
        }
    };

    // 엑셀 다운로드 대상: 체크된 학생이 있으면 선택된 학생만, 없으면 현재 필터링된 전체 학생
    const exportTargetStudents = useMemo(() => {
        if (selectedIds.size > 0) {
            return initialStudents.filter((s) => selectedIds.has(s.id));
        }
        return filteredStudents;
    }, [selectedIds, filteredStudents, initialStudents]);

    const handleBriefDownload = () => {
        if (exportTargetStudents.length === 0) {
            alert("다운로드할 결과가 존재하지 않습니다.");
            return;
        }

        const data = exportTargetStudents.map((student) => ({
            이름: student.name,
            재원상태: getStudentStatusLabel(student.enrollmentStatus),
            학교: student.school || "-",
            학년: student.grade ? `${student.grade}학년` : "-",
            성별: student.gender === "M" ? "남" : student.gender === "F" ? "여" : "-",
            연락처: student.phone || "-",
            셔틀탑승:
                student.shuttleStatus === "BOARDING"
                    ? `탑승 (${student.shuttleLocation || "-"})`
                    : "미탑승",
            입금자명:
                Array.from(
                    new Set(student.enrollments.map((e) => e.depositorName).filter(Boolean))
                ).join(", ") || "-",
            "출결 QR코드": student.qrToken,
            "수강 과목 요약":
                student.enrollments
                    .map(
                        (e) =>
                            `${e.subjectName}(${e.instructor.name} / 잔여:${e.remainingSessions ?? 0}회)`
                    )
                    .join(", ") || "내역 없음"
        }));

        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "학생 현황 (간략)");
        XLSX.writeFile(
            wb,
            `SeoulTeacher_학생현황(간략)_${new Date().toISOString().split("T")[0]}.xlsx`
        );
    };

    const handleDetailedDownload = async () => {
        if (exportTargetStudents.length === 0) {
            alert("다운로드할 결과가 존재하지 않습니다.");
            return;
        }

        setIsDownloading(true);
        try {
            const studentIds = exportTargetStudents.map((s) => s.id);
            const res = await fetch("/api/admin/students/export", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: studentIds })
            });

            if (!res.ok) {
                throw new Error("데이터 조회 실패");
            }

            const detailedStudents = await res.json();

            const data = detailedStudents.map((student: any) => {
                const parentsInfo =
                    student.parents && student.parents.length > 0
                        ? student.parents
                              .map(
                                  (p: any) =>
                                      `${p.name}(${p.relation || "관계미상"}, ${p.phone})`
                              )
                              .join(" / ")
                        : "정보 없음";

                const enrollmentsInfo =
                    student.enrollments && student.enrollments.length > 0
                        ? student.enrollments
                              .map(
                                  (e: any) =>
                                      `과목:${e.subjectName}, 강사:${e.instructor.name}, 입금자:${e.depositorName || "-"}, 수강료:${e.feePerSession}`
                              )
                              .join(" | ")
                        : "내역 없음";

                return {
                    이름: student.name,
                    재원상태: getStudentStatusLabel(student.enrollmentStatus),
                    영문이름: student.englishName || "-",
                    성별: student.gender === "M" ? "남" : student.gender === "F" ? "여" : "-",
                    연락처: student.phone || "-",
                    입금자명:
                        Array.from(
                            new Set(
                                (student.enrollments || [])
                                    .map((e: any) => e.depositorName)
                                    .filter(Boolean)
                            )
                        ).join(", ") || "-",
                    학교: student.school || "-",
                    학년: student.grade ? `${student.grade}학년` : "-",
                    "셔틀 탑승 정보":
                        student.shuttleStatus === "BOARDING"
                            ? `탑승 (${student.shuttleLocation || "-"})`
                            : "미탑승",
                    "학부모 정보": parentsInfo,
                    "수강 상세 내역": enrollmentsInfo
                };
            });

            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "학생 상세 정보");
            XLSX.writeFile(
                wb,
                `SeoulTeacher_학생상세리스트_${new Date().toISOString().split("T")[0]}.xlsx`
            );
        } catch (error) {
            console.error(error);
            alert("상세 다운로드 중 오류가 발생했습니다.");
        } finally {
            setIsDownloading(false);
        }
    };

    const handleBulkTemplateDownload = async () => {
        if (exportTargetStudents.length === 0) {
            alert("다운로드할 결과가 존재하지 않습니다.");
            return;
        }

        setIsDownloading(true);
        try {
            const studentIds = exportTargetStudents.map((s) => s.id);
            const res = await fetch("/api/admin/students/export", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: studentIds })
            });

            if (!res.ok) {
                throw new Error("데이터 조회 실패");
            }

            const detailedStudents = await res.json();

            const exportRows: any[] = [];
            detailedStudents.forEach((student: any) => {
                const parents = student.parents || [];
                const enrollments = student.enrollments || [];
                const maxRows = Math.max(parents.length, enrollments.length, 1);

                for (let i = 0; i < maxRows; i++) {
                    const parent = parents[i] || {};
                    const enrollment = enrollments[i] || {};
                    const instructor = enrollment.instructor || {};

                    exportRows.push({
                        "이름(한글)": student.name,
                        "이름(영문)": student.englishName || "",
                        성별: student.gender || "",
                        학교: student.school || "",
                        학년: student.grade || "",
                        학생연락처: student.phone || "",
                        차량탑승여부: student.shuttleStatus === "BOARDING" ? "O" : "X",
                        차량탑승지: student.shuttleLocation || "",
                        "학부모이름(한글)": parent.name || "",
                        "학부모이름(영문)": parent.englishName || "",
                        학부모연락처: parent.phone || "",
                        관계: parent.relation || "",
                        담당강사이메일: instructor.email || "",
                        담당강사명: instructor.name || "",
                        수강과목명: enrollment.subjectName || "",
                        교육과정: enrollment.curriculum === "INTERNATIONAL" ? "해외" : "한국",
                        기간: enrollment.period === "VACATION" ? "방학" : "학기",
                        수강학년:
                            enrollment.gradeGroup === "G10_12"
                                ? "G10-12"
                                : enrollment.gradeGroup === "G7_9"
                                  ? "G7-9"
                                  : enrollment.gradeGroup === "HIGH"
                                    ? "고등"
                                    : enrollment.gradeGroup === "MID"
                                      ? "중등"
                                      : enrollment.gradeGroup === "ELEM"
                                        ? "초등"
                                        : "",
                        목표회차: enrollment.targetSessionsMonth || "",
                        시작일자: enrollment.startDate
                            ? enrollment.startDate.split("T")[0]
                            : "",
                        입금자명: enrollment.depositorName || "",
                        입금계좌번호: enrollment.accountNumber || "",
                        "이월 횟수": enrollment.carryOverSessions || 0,
                        "이월 총금액": enrollment.carryOverAmount || 0,
                        "1회차 수강료": enrollment.feePerSession || ""
                    });
                }
            });

            const ws = XLSX.utils.json_to_sheet(exportRows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "학생일괄업로드");
            XLSX.writeFile(
                wb,
                `SeoulTeacher_일괄등록포맷_${new Date().toISOString().split("T")[0]}.xlsx`
            );
        } catch (error) {
            console.error(error);
            alert("다운로드 중 오류가 발생했습니다.");
        } finally {
            setIsDownloading(false);
        }
    };

    const showInstructorFilter = currentUserRole === "OWNER" || currentUserRole === "ADMIN";

    return (
        <div className="flex flex-col w-full">
            {/* 상단 검색 · 상태 탭 · 엑셀 다운로드/업로드 영역 */}
            <div className="p-4 border-b border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3">
                    <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 w-full xl:w-auto">
                        <div className="relative sm:w-72 w-full">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <Search className="h-4 w-4 text-slate-400" />
                            </div>
                            <input
                                type="text"
                                placeholder="이름, 학교, 과목, 강사, 입금자명 검색..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="block w-full pl-9 pr-8 py-2 border border-slate-300 rounded-md leading-5 bg-white text-black placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    onClick={() => setSearchTerm("")}
                                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>

                        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs self-start sm:self-auto overflow-x-auto max-w-full">
                            {(
                                [
                                    { id: "ALL", label: `전체 (${statusCounts.ALL})` },
                                    { id: "ENROLLED", label: `재원 (${statusCounts.ENROLLED})` },
                                    { id: "PAUSED", label: `휴원 (${statusCounts.PAUSED})` },
                                    { id: "WITHDRAWN", label: `퇴원 (${statusCounts.WITHDRAWN})` }
                                ] as const
                            ).map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setStatusFilter(tab.id)}
                                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                        statusFilter === tab.id
                                            ? "bg-slate-900 text-white"
                                            : "text-slate-600 hover:bg-slate-100"
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200 self-start sm:self-center">
                            조회 {filteredStudents.length}명 / 총 {initialStudents.length}명
                        </span>
                    </div>

                    {(currentUserRole === "ADMIN" || currentUserRole === "OWNER") && (
                        <div className="flex items-center gap-2 flex-wrap justify-end">
                            <div
                                className={`flex items-center gap-2 flex-wrap ${
                                    canEdit ? "border-r border-slate-200 pr-3 mr-1" : ""
                                }`}
                            >
                                <button
                                    type="button"
                                    onClick={handleBriefDownload}
                                    disabled={isDownloading}
                                    className="inline-flex items-center px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-2xs transition-colors gap-1.5 cursor-pointer"
                                    title="선택한 학생(미선택 시 현재 필터 결과) 간략 현황 다운로드"
                                >
                                    <List className="w-4 h-4 text-emerald-600" />
                                    <span className="hidden sm:inline">
                                        간략 다운로드
                                        {selectedIds.size > 0 ? ` (${selectedIds.size}명)` : ""}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDetailedDownload}
                                    disabled={isDownloading}
                                    className="inline-flex items-center px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-2xs transition-colors gap-1.5 disabled:opacity-50 cursor-pointer"
                                    title="선택한 학생(미선택 시 현재 필터 결과) 상세 데이터 다운로드"
                                >
                                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                                    <span className="hidden sm:inline">
                                        {isDownloading
                                            ? "생성 중..."
                                            : `상세 다운로드${
                                                  selectedIds.size > 0
                                                      ? ` (${selectedIds.size}명)`
                                                      : ""
                                              }`}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleBulkTemplateDownload}
                                    disabled={isDownloading}
                                    className="inline-flex items-center px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-2xs transition-colors gap-1.5 disabled:opacity-50 cursor-pointer"
                                    title="일괄 업로드 양식으로 다운로드 (수정 후 재업로드 가능)"
                                >
                                    <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                                    <span className="hidden sm:inline">일괄 업로드 양식</span>
                                </button>
                            </div>
                            {canEdit && <ExcelStudentUploader />}
                        </div>
                    )}
                </div>

                {/* 상세 다차원 필터 바 (강사별 · 과목별 · 학교별 · 학년별 · 차량탑승 · 과정/기간 · 잔여회차 · 성별) */}
                <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 mr-1">
                        <Filter className="w-3.5 h-3.5 text-blue-600" />
                        상세 조회:
                    </span>

                    {showInstructorFilter && (
                        <select
                            aria-label="강사별 조회"
                            value={instructorFilter}
                            onChange={(e) => setInstructorFilter(e.target.value)}
                            className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                                instructorFilter !== "ALL"
                                    ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                    : "border-slate-300"
                            }`}
                        >
                            <option value="ALL">강사별: 전체 강사</option>
                            {filterOptions.instructorList.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                    강사: {inst.name} ({inst.count}명)
                                </option>
                            ))}
                            {filterOptions.noEnrollmentCount > 0 && (
                                <option value="__NONE__">
                                    담당 강사 없음 ({filterOptions.noEnrollmentCount}명)
                                </option>
                            )}
                        </select>
                    )}

                    <select
                        aria-label="과목별 조회"
                        value={subjectFilter}
                        onChange={(e) => setSubjectFilter(e.target.value)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                            subjectFilter !== "ALL"
                                ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                : "border-slate-300"
                        }`}
                    >
                        <option value="ALL">과목별: 전체 과목</option>
                        {filterOptions.subjectList.map((subj) => (
                            <option key={subj.name} value={subj.name}>
                                과목: {subj.name} ({subj.count}명)
                            </option>
                        ))}
                        {filterOptions.noEnrollmentCount > 0 && (
                            <option value="__NONE__">
                                수강 과목 없음 ({filterOptions.noEnrollmentCount}명)
                            </option>
                        )}
                    </select>

                    <select
                        aria-label="학교별 조회"
                        value={schoolFilter}
                        onChange={(e) => setSchoolFilter(e.target.value)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                            schoolFilter !== "ALL"
                                ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                : "border-slate-300"
                        }`}
                    >
                        <option value="ALL">학교별: 전체 학교</option>
                        {filterOptions.schoolList.map((sch) => (
                            <option key={sch.name} value={sch.name}>
                                학교: {sch.name} ({sch.count}명)
                            </option>
                        ))}
                        {filterOptions.noSchoolCount > 0 && (
                            <option value="__NONE__">
                                학교 미입력 ({filterOptions.noSchoolCount}명)
                            </option>
                        )}
                    </select>

                    <select
                        aria-label="학년별 조회"
                        value={gradeFilter}
                        onChange={(e) => setGradeFilter(e.target.value)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                            gradeFilter !== "ALL"
                                ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                : "border-slate-300"
                        }`}
                    >
                        <option value="ALL">학년별: 전체 학년</option>
                        {filterOptions.gradeList.map((gr) => (
                            <option key={gr.name} value={gr.name}>
                                {gr.name}학년 ({gr.count}명)
                            </option>
                        ))}
                        {filterOptions.noGradeCount > 0 && (
                            <option value="__NONE__">
                                학년 미입력 ({filterOptions.noGradeCount}명)
                            </option>
                        )}
                    </select>

                    <select
                        aria-label="차량 탑승 여부 조회"
                        value={shuttleFilter}
                        onChange={(e) => setShuttleFilter(e.target.value as any)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                            shuttleFilter !== "ALL"
                                ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                : "border-slate-300"
                        }`}
                    >
                        <option value="ALL">셔틀차량: 전체</option>
                        <option value="BOARDING">셔틀 탑승</option>
                        <option value="NOT_BOARDING">셔틀 미탑승</option>
                    </select>

                    <select
                        aria-label="교육과정 및 기간 조회"
                        value={courseTypeFilter}
                        onChange={(e) => setCourseTypeFilter(e.target.value as any)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                            courseTypeFilter !== "ALL"
                                ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                : "border-slate-300"
                        }`}
                    >
                        <option value="ALL">과정·기간: 전체</option>
                        <option value="KOREAN">한국 교육과정</option>
                        <option value="INTERNATIONAL">해외/국제 과정</option>
                        <option value="SEMESTER">정규 학기</option>
                        <option value="VACATION">방학 특강</option>
                    </select>

                    <select
                        aria-label="잔여 회차 조회"
                        value={remainingFilter}
                        onChange={(e) => setRemainingFilter(e.target.value as any)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                            remainingFilter !== "ALL"
                                ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                : "border-slate-300"
                        }`}
                    >
                        <option value="ALL">잔여회차: 전체</option>
                        <option value="LOW_1">잔여 1회 이하 (납부요망)</option>
                        <option value="DEPLETED_0">잔여 0회 이하 (소진/초과)</option>
                        <option value="NORMAL_2">잔여 2회 이상 (정상)</option>
                    </select>

                    <select
                        aria-label="성별 조회"
                        value={genderFilter}
                        onChange={(e) => setGenderFilter(e.target.value as any)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                            genderFilter !== "ALL"
                                ? "border-blue-600 ring-1 ring-blue-600/30 bg-blue-50/40"
                                : "border-slate-300"
                        }`}
                    >
                        <option value="ALL">성별: 전체</option>
                        <option value="M">남 (M)</option>
                        <option value="F">여 (F)</option>
                    </select>

                    {hasAnyFilter && (
                        <button
                            type="button"
                            onClick={resetAllFilters}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition cursor-pointer"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            필터 초기화
                        </button>
                    )}
                </div>
            </div>

            {/* 일괄 처리 결과 피드백 배너 */}
            {bulkFeedback && (
                <div
                    className={`px-4 py-2.5 border-b text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 ${
                        bulkFeedback.type === "success"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : "bg-red-50 border-red-200 text-red-800"
                    }`}
                >
                    <div className="flex items-center gap-2">
                        <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                                bulkFeedback.type === "success"
                                    ? "text-emerald-600"
                                    : "text-red-600"
                            }`}
                        />
                        <span>{bulkFeedback.text}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setBulkFeedback(null)}
                        className="text-slate-400 hover:text-slate-600 p-0.5"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* 선택 학생 일괄 처리 액션 바 (강사 · 관리자 · 대표원장 모두 지원) */}
            {canEdit && selectedIds.size > 0 && (
                <div className="px-4 py-3 bg-indigo-50/90 border-b border-indigo-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sticky top-0 z-10 shadow-2xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-extrabold bg-indigo-600 text-white shadow-2xs">
                            <CheckSquare className="w-4 h-4" />
                            {selectedIds.size}명 선택됨
                        </span>

                        {!allFilteredSelected && filteredStudents.length > 0 && (
                            <button
                                type="button"
                                onClick={toggleSelectAllFiltered}
                                className="px-2.5 py-1 rounded-md text-xs font-bold bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition cursor-pointer"
                            >
                                현재 조회 목록 {filteredStudents.length}명 전체 선택
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => setSelectedIds(new Set())}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition cursor-pointer"
                        >
                            선택 해제
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-600 mr-0.5">
                            상태 일괄 변경:
                        </span>
                        <button
                            type="button"
                            disabled={isBulkUpdating}
                            onClick={() => handleQuickBulkStatus("ENROLLED")}
                            className="inline-flex items-center px-3 py-1.5 rounded-md text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition disabled:opacity-50 cursor-pointer"
                        >
                            재원으로 처리
                        </button>
                        <button
                            type="button"
                            disabled={isBulkUpdating}
                            onClick={() => handleQuickBulkStatus("PAUSED")}
                            className="inline-flex items-center px-3 py-1.5 rounded-md text-xs font-extrabold bg-amber-500 hover:bg-amber-600 text-white shadow-2xs transition disabled:opacity-50 cursor-pointer"
                        >
                            휴원으로 처리
                        </button>
                        <button
                            type="button"
                            disabled={isBulkUpdating}
                            onClick={() => handleQuickBulkStatus("WITHDRAWN")}
                            className="inline-flex items-center px-3 py-1.5 rounded-md text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white shadow-2xs transition disabled:opacity-50 cursor-pointer"
                        >
                            퇴원으로 처리
                        </button>

                        <div className="h-4 w-px bg-indigo-200 mx-1 hidden sm:block" />

                        <button
                            type="button"
                            disabled={isBulkUpdating}
                            onClick={openBulkOptionsModal}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-extrabold bg-indigo-700 hover:bg-indigo-800 text-white shadow-2xs transition disabled:opacity-50 cursor-pointer"
                        >
                            <Layers className="w-3.5 h-3.5" />
                            기타 옵션 일괄 변경
                        </button>

                        {(currentUserRole === "OWNER" || currentUserRole === "ADMIN") && (
                            <button
                                type="button"
                                onClick={handleBulkDelete}
                                disabled={isBulkDeleting}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-bold text-red-700 bg-white border border-red-300 hover:bg-red-50 transition disabled:opacity-50 cursor-pointer"
                                title="선택한 학생 영구 삭제"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                영구 삭제 ({deletableSelectedIds.length}명)
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* 데스크탑(PC & 태블릿) 전용 테이블 뷰 */}
            <div className="hidden md:block overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            {canEdit && (
                                <th className="px-4 py-3 text-left w-10">
                                    <input
                                        type="checkbox"
                                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer w-4 h-4"
                                        checked={allFilteredSelected}
                                        onChange={toggleSelectAllFiltered}
                                        title="현재 조회된 학생 목록 전체 선택/해제"
                                    />
                                </th>
                            )}
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                이름 / 상태
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                학교 / 학년 · 차량
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                성별
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                연락처 / 입금자명
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                수강 과목 · 시작일 · 잔여 회차
                            </th>
                            <th className="px-6 py-3 text-center text-xs font-medium text-slate-500 uppercase tracking-wider">
                                QR & 관리
                            </th>
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                        {filteredStudents.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={canEdit ? 7 : 6}
                                    className="px-6 py-12 text-center text-slate-500"
                                >
                                    {hasAnyFilter
                                        ? "조건에 일치하는 학생이 없습니다."
                                        : "등록된 학생이 없습니다."}
                                </td>
                            </tr>
                        ) : (
                            filteredStudents.map((student) => (
                                <tr
                                    key={student.id}
                                    className={`hover:bg-slate-50 transition-colors ${
                                        selectedIds.has(student.id) ? "bg-blue-50/50" : ""
                                    }`}
                                >
                                    {canEdit && (
                                        <td className="px-4 py-4 whitespace-nowrap">
                                            <input
                                                type="checkbox"
                                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer w-4 h-4"
                                                checked={selectedIds.has(student.id)}
                                                onChange={() => toggleSelectOne(student.id)}
                                            />
                                        </td>
                                    )}
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <div className="flex items-center gap-1.5">
                                            <Link
                                                href={`/admin/students/${student.id}`}
                                                className="text-sm font-semibold text-blue-600 hover:text-blue-800 hover:underline transition-colors"
                                            >
                                                {student.name}
                                            </Link>
                                            <span
                                                className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                                                    getNormalizedStudentStatus(
                                                        student.enrollmentStatus
                                                    ) === "ENROLLED"
                                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                        : getNormalizedStudentStatus(
                                                                student.enrollmentStatus
                                                            ) === "PAUSED"
                                                          ? "bg-amber-50 text-amber-800 border-amber-200"
                                                          : "bg-rose-50 text-rose-700 border-rose-200"
                                                }`}
                                            >
                                                {getStudentStatusLabel(student.enrollmentStatus)}
                                            </span>
                                        </div>
                                        <div
                                            className="text-xs text-slate-400 mt-1 font-mono"
                                            title="QR Token Prefix"
                                        >
                                            {student.qrToken.split("-")[0]}***
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <div className="text-sm text-slate-900">
                                            {student.school || "-"}
                                        </div>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                            {student.grade && (
                                                <span className="text-xs text-slate-500">
                                                    {student.grade}학년
                                                </span>
                                            )}
                                            {student.shuttleStatus === "BOARDING" && (
                                                <span
                                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 max-w-[140px] truncate"
                                                    title={
                                                        student.shuttleLocation
                                                            ? `셔틀 탑승: ${student.shuttleLocation}`
                                                            : "셔틀 탑승"
                                                    }
                                                >
                                                    <Bus className="w-2.5 h-2.5 shrink-0" />
                                                    {student.shuttleLocation || "탑승"}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <span
                                            className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                                student.gender === "M"
                                                    ? "bg-blue-100 text-blue-800"
                                                    : student.gender === "F"
                                                      ? "bg-pink-100 text-pink-800"
                                                      : "bg-slate-100 text-slate-800"
                                            }`}
                                        >
                                            {student.gender || "-"}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-slate-500">
                                        <div className="text-sm text-slate-900 whitespace-nowrap">
                                            {student.phone || "-"}
                                        </div>
                                        {getStudentDepositors(student).length > 0 && (
                                            <div
                                                className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-100 rounded px-2 py-0.5 mt-1 w-fit max-w-[240px] truncate"
                                                title={getStudentDepositors(student).join(", ")}
                                            >
                                                입금자: {getStudentDepositors(student).join(", ")}
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-slate-500">
                                        {student.enrollments.length === 0 ? (
                                            <span className="text-slate-400 text-xs">
                                                수강 내역 없음
                                            </span>
                                        ) : (
                                            <div className="flex flex-col gap-1.5">
                                                {student.enrollments.map((env) => {
                                                    const rem = env.remainingSessions ?? 0;
                                                    return (
                                                        <div
                                                            key={env.id}
                                                            className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-md border border-slate-200 w-fit"
                                                        >
                                                            <span className="font-semibold text-slate-800">
                                                                {env.subjectName}
                                                            </span>
                                                            <span className="text-xs text-slate-500 border-l border-slate-300 pl-1.5">
                                                                {env.instructor.name}
                                                            </span>
                                                            {env.period === "VACATION" && (
                                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                                                    방학
                                                                </span>
                                                            )}
                                                            {env.startDate && (
                                                                <span
                                                                    className="text-[11px] text-slate-500 border-l border-slate-300 pl-1.5 font-mono"
                                                                    title="수강 시작일"
                                                                >
                                                                    시작:{" "}
                                                                    {env.startDate.split("T")[0]}
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`px-2 py-0.5 rounded-full text-xs font-bold border ${
                                                                    rem >= 2
                                                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                                        : rem === 1
                                                                          ? "bg-amber-50 text-amber-700 border-amber-200"
                                                                          : "bg-red-50 text-red-700 border-red-200"
                                                                }`}
                                                                title="현재 잔여 회차"
                                                            >
                                                                잔여 {rem}회
                                                            </span>
                                                            {canEdit &&
                                                                (currentUserRole === "OWNER" ||
                                                                    (currentUserRole ===
                                                                        "INSTRUCTOR" &&
                                                                        env.instructorId ===
                                                                            currentUserId)) && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setEditingBaseTarget({
                                                                                studentName:
                                                                                    student.name,
                                                                                enrollmentId:
                                                                                    env.id,
                                                                                subjectName:
                                                                                    env.subjectName,
                                                                                instructorName:
                                                                                    env.instructor
                                                                                        .name,
                                                                                startDate:
                                                                                    env.startDate
                                                                                        ? env.startDate.split(
                                                                                              "T"
                                                                                          )[0]
                                                                                        : getLocalTodayYmd(),
                                                                                remainingSessions:
                                                                                    String(rem)
                                                                            })
                                                                        }
                                                                        className="ml-0.5 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer"
                                                                        title="강의 시작일 및 잔여 회차 수동 입력 (새로 시작)"
                                                                    >
                                                                        기준입력
                                                                    </button>
                                                                )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-center">
                                        <div className="flex items-center justify-center space-x-2">
                                            <Link
                                                href={`/admin/students/${student.id}`}
                                                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                                                title="상세 보기"
                                            >
                                                <User className="w-4 h-4" />
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedQrStudent(student)}
                                                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                                title="출결 QR 코드 보기"
                                            >
                                                <QrCode className="w-4 h-4" />
                                            </button>
                                            {canEdit &&
                                                (currentUserRole === "OWNER" ||
                                                    currentUserRole === "ADMIN" ||
                                                    student.creatorId === currentUserId ||
                                                    student.enrollments.some(
                                                        (e) => e.instructorId === currentUserId
                                                    )) && (
                                                    <Link
                                                        href={`/admin/students/${student.id}/edit`}
                                                        className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                                                        title="수정"
                                                    >
                                                        <Edit2 className="w-4 h-4" />
                                                    </Link>
                                                )}
                                            {canEdit &&
                                                (currentUserRole === "OWNER" ||
                                                    currentUserRole === "ADMIN") && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setStudentToDelete(student)}
                                                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                                        title="삭제"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                )}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* 모바일 전용 카드 뷰 */}
            <div className="block md:hidden border-t border-slate-100 bg-slate-50/30">
                {canEdit && filteredStudents.length > 0 && (
                    <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                            <input
                                type="checkbox"
                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                                checked={allFilteredSelected}
                                onChange={toggleSelectAllFiltered}
                            />
                            조회 목록 전체 선택 ({filteredStudents.length}명)
                        </label>
                        {selectedIds.size > 0 && (
                            <span className="text-xs font-bold text-indigo-700">
                                {selectedIds.size}명 선택됨
                            </span>
                        )}
                    </div>
                )}

                {filteredStudents.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-sm">
                        {hasAnyFilter
                            ? "조건에 일치하는 학생이 없습니다."
                            : "등록된 학생이 없습니다."}
                    </div>
                ) : (
                    <div className="flex flex-col divide-y divide-slate-100">
                        {filteredStudents.map((student) => (
                            <div
                                key={student.id}
                                className={`p-4 bg-white hover:bg-slate-50 transition-colors flex flex-col gap-3 ${
                                    selectedIds.has(student.id)
                                        ? "ring-1 ring-blue-500 bg-blue-50/20"
                                        : ""
                                }`}
                            >
                                <div className="flex justify-between items-start">
                                    <div className="flex-1 pr-2 flex items-start gap-2.5">
                                        {canEdit && (
                                            <div className="pt-1 select-none">
                                                <input
                                                    type="checkbox"
                                                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer w-4 h-4"
                                                    checked={selectedIds.has(student.id)}
                                                    onChange={() => toggleSelectOne(student.id)}
                                                />
                                            </div>
                                        )}
                                        <div>
                                            <div className="flex items-center gap-1.5">
                                                <Link
                                                    href={`/admin/students/${student.id}`}
                                                    className="text-base font-bold text-blue-600 hover:text-blue-800 hover:underline"
                                                >
                                                    {student.name}
                                                </Link>
                                                <span
                                                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                                                        getNormalizedStudentStatus(
                                                            student.enrollmentStatus
                                                        ) === "ENROLLED"
                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                            : getNormalizedStudentStatus(
                                                                    student.enrollmentStatus
                                                                ) === "PAUSED"
                                                              ? "bg-amber-50 text-amber-800 border-amber-200"
                                                              : "bg-rose-50 text-rose-700 border-rose-200"
                                                    }`}
                                                >
                                                    {getStudentStatusLabel(
                                                        student.enrollmentStatus
                                                    )}
                                                </span>
                                            </div>
                                            <div
                                                className="text-[11px] text-slate-400 mt-0.5 font-mono"
                                                title="QR Token Prefix"
                                            >
                                                {student.qrToken.split("-")[0]}***
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0 bg-slate-50 border border-slate-100 rounded-lg p-1 shadow-2xs">
                                        <Link
                                            href={`/admin/students/${student.id}`}
                                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded-md transition-colors"
                                            title="상세 보기"
                                        >
                                            <User className="w-4 h-4" />
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedQrStudent(student)}
                                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded-md transition-colors"
                                            title="출결 QR 코드 보기"
                                        >
                                            <QrCode className="w-4 h-4" />
                                        </button>
                                        {canEdit &&
                                            (currentUserRole === "OWNER" ||
                                                currentUserRole === "ADMIN" ||
                                                student.creatorId === currentUserId ||
                                                student.enrollments.some(
                                                    (e) => e.instructorId === currentUserId
                                                )) && (
                                                <Link
                                                    href={`/admin/students/${student.id}/edit`}
                                                    className="p-1.5 text-slate-400 hover:text-emerald-600 rounded-md transition-colors"
                                                    title="수정"
                                                >
                                                    <Edit2 className="w-4 h-4" />
                                                </Link>
                                            )}
                                        {canEdit &&
                                            (currentUserRole === "OWNER" ||
                                                currentUserRole === "ADMIN") && (
                                                <button
                                                    type="button"
                                                    onClick={() => setStudentToDelete(student)}
                                                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                                                    title="삭제"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            )}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 mt-1">
                                    {student.school && (
                                        <span className="font-medium text-slate-800">
                                            {student.school}{" "}
                                            <span className="font-normal text-slate-500">
                                                {student.grade ? `${student.grade}학년` : ""}
                                            </span>
                                        </span>
                                    )}
                                    {student.gender && (
                                        <span
                                            className={`px-2 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                                student.gender === "M"
                                                    ? "bg-blue-100 text-blue-800"
                                                    : student.gender === "F"
                                                      ? "bg-pink-100 text-pink-800"
                                                      : "bg-slate-100 text-slate-800"
                                            }`}
                                        >
                                            {student.gender}
                                        </span>
                                    )}
                                    {student.shuttleStatus === "BOARDING" && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                            <Bus className="w-3 h-3" />
                                            {student.shuttleLocation || "셔틀 탑승"}
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1.5 text-sm text-slate-600">
                                    {student.phone ? (
                                        <a
                                            href={`tel:${student.phone}`}
                                            className="inline-flex items-center gap-1.5 text-blue-600 bg-blue-50/50 hover:bg-blue-100 px-2 py-1.5 rounded-md transition-colors w-fit border border-blue-100"
                                        >
                                            {student.phone}
                                        </a>
                                    ) : (
                                        <span className="text-slate-400 text-xs px-1">
                                            등록된 연락처 없음
                                        </span>
                                    )}
                                    {getStudentDepositors(student).length > 0 && (
                                        <div className="text-xs text-slate-500 bg-blue-50/60 border border-blue-100 px-2 py-1.5 rounded-md w-fit">
                                            입금자명:{" "}
                                            <span className="text-blue-800 font-semibold">
                                                {getStudentDepositors(student).join(", ")}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <div className="pt-3 border-t border-slate-100 mt-1">
                                    {student.enrollments.length === 0 ? (
                                        <span className="text-slate-400 text-[11px] text-center block w-full bg-slate-50 py-2.5 rounded-md border border-dashed border-slate-200">
                                            수강 중인 과목이 없습니다.
                                        </span>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {student.enrollments.map((env) => {
                                                const rem = env.remainingSessions ?? 0;
                                                return (
                                                    <div
                                                        key={env.id}
                                                        className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200"
                                                    >
                                                        <span className="font-semibold text-slate-800 text-sm">
                                                            {env.subjectName}
                                                        </span>
                                                        <span className="text-[11px] text-slate-500 border-l border-slate-300 pl-1.5">
                                                            {env.instructor.name} 강사
                                                        </span>
                                                        {env.startDate && (
                                                            <span
                                                                className="text-[10px] text-slate-500 border-l border-slate-300 pl-1.5 font-mono"
                                                                title="수강 시작일"
                                                            >
                                                                시작: {env.startDate.split("T")[0]}
                                                            </span>
                                                        )}
                                                        <span
                                                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                                                rem >= 2
                                                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                                    : rem === 1
                                                                      ? "bg-amber-50 text-amber-700 border-amber-200"
                                                                      : "bg-red-50 text-red-700 border-red-200"
                                                            }`}
                                                        >
                                                            잔여 {rem}회
                                                        </span>
                                                        {canEdit &&
                                                            (currentUserRole === "OWNER" ||
                                                                (currentUserRole === "INSTRUCTOR" &&
                                                                    env.instructorId ===
                                                                        currentUserId)) && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setEditingBaseTarget({
                                                                            studentName:
                                                                                student.name,
                                                                            enrollmentId: env.id,
                                                                            subjectName:
                                                                                env.subjectName,
                                                                            instructorName:
                                                                                env.instructor.name,
                                                                            startDate: env.startDate
                                                                                ? env.startDate.split(
                                                                                      "T"
                                                                                  )[0]
                                                                                : getLocalTodayYmd(),
                                                                            remainingSessions:
                                                                                String(rem)
                                                                        })
                                                                    }
                                                                    className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                                                                >
                                                                    기준입력
                                                                </button>
                                                            )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* 통합 기타 옵션 일괄 변경 모달 */}
            {isBulkModalOpen && canEdit && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                    <form
                        onSubmit={handleApplyBulkModal}
                        className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-indigo-50/70 shrink-0">
                            <div>
                                <h3 className="font-extrabold text-slate-900 text-base sm:text-lg flex items-center gap-2">
                                    <Layers className="w-5 h-5 text-indigo-600" />
                                    선택 학생 다중 옵션 일괄 처리 ({selectedIds.size}명)
                                </h3>
                                <p className="text-xs text-slate-600 mt-0.5">
                                    변경할 항목의 체크박스를 켜서 여러 옵션을 한 번에 일괄 반영할 수 있습니다. (체크하지 않은 항목은 기존 값 유지)
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsBulkModalOpen(false)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-6">
                            {/* 섹션 1: 학적 · 기본 정보 · 셔틀 차량 */}
                            <div className="space-y-3">
                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 border-b border-indigo-100 pb-1.5">
                                    1. 재원 상태 · 학적 · 차량 탑승 일괄 변경
                                </h4>

                                {/* 재원 상태 */}
                                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                    <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={applyStatus}
                                            onChange={(e) => setApplyStatus(e.target.checked)}
                                            className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                        />
                                        재원 / 휴원 / 퇴원 상태 일괄 변경
                                    </label>
                                    {applyStatus && (
                                        <div className="grid grid-cols-3 gap-2 pt-1 pl-6">
                                            {(
                                                [
                                                    { id: "ENROLLED", label: "재원 (수강중)" },
                                                    { id: "PAUSED", label: "휴원 (일시중단)" },
                                                    { id: "WITHDRAWN", label: "퇴원 (수강종료)" }
                                                ] as const
                                            ).map((opt) => (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    onClick={() => setBulkStatusValue(opt.id)}
                                                    className={`px-3 py-2 rounded-md text-xs font-bold border transition ${
                                                        bulkStatusValue === opt.id
                                                            ? "bg-indigo-600 text-white border-indigo-600"
                                                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                                                    }`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* 학교명 & 학년 */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applySchool}
                                                onChange={(e) => setApplySchool(e.target.checked)}
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            학교명 일괄 변경
                                        </label>
                                        {applySchool && (
                                            <div className="pl-6">
                                                <input
                                                    type="text"
                                                    list="bulk-school-suggestions"
                                                    placeholder="예: KGS, SIS, UNIS (비우면 삭제)"
                                                    value={bulkSchoolValue}
                                                    onChange={(e) =>
                                                        setBulkSchoolValue(e.target.value)
                                                    }
                                                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                />
                                                <datalist id="bulk-school-suggestions">
                                                    {filterOptions.schoolList.map((s) => (
                                                        <option key={s.name} value={s.name} />
                                                    ))}
                                                </datalist>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyGrade}
                                                onChange={(e) => setApplyGrade(e.target.checked)}
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            학년 변경 / +1학년 자동 진급
                                        </label>
                                        {applyGrade && (
                                            <div className="pl-6 space-y-2">
                                                <select
                                                    value={bulkGradeMode}
                                                    onChange={(e) =>
                                                        setBulkGradeMode(e.target.value as any)
                                                    }
                                                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                >
                                                    <option value="SET">특정 학년으로 일괄 지정</option>
                                                    <option value="INCREMENT">
                                                        현재 학년에서 +1학년 자동 진급
                                                    </option>
                                                    <option value="CLEAR">학년 정보 비우기</option>
                                                </select>
                                                {bulkGradeMode === "SET" && (
                                                    <input
                                                        type="text"
                                                        placeholder="예: 10"
                                                        value={bulkGradeValue}
                                                        onChange={(e) =>
                                                            setBulkGradeValue(e.target.value)
                                                        }
                                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                    />
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* 성별 & 차량 탑승 */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyGender}
                                                onChange={(e) => setApplyGender(e.target.checked)}
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            성별 일괄 변경
                                        </label>
                                        {applyGender && (
                                            <div className="pl-6 flex gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setBulkGenderValue("M")}
                                                    className={`flex-1 py-1.5 rounded-md text-xs font-bold border ${
                                                        bulkGenderValue === "M"
                                                            ? "bg-blue-600 text-white border-blue-600"
                                                            : "bg-white text-slate-700 border-slate-300"
                                                    }`}
                                                >
                                                    남 (M)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setBulkGenderValue("F")}
                                                    className={`flex-1 py-1.5 rounded-md text-xs font-bold border ${
                                                        bulkGenderValue === "F"
                                                            ? "bg-pink-600 text-white border-pink-600"
                                                            : "bg-white text-slate-700 border-slate-300"
                                                    }`}
                                                >
                                                    여 (F)
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyShuttle}
                                                onChange={(e) => setApplyShuttle(e.target.checked)}
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            셔틀 차량 탑승 여부 · 정류장
                                        </label>
                                        {applyShuttle && (
                                            <div className="pl-6 space-y-2">
                                                <select
                                                    value={bulkShuttleStatus}
                                                    onChange={(e) =>
                                                        setBulkShuttleStatus(e.target.value as any)
                                                    }
                                                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                >
                                                    <option value="BOARDING">차량 탑승 (BOARDING)</option>
                                                    <option value="NOT_BOARDING">
                                                        차량 미탑승 (NOT_BOARDING)
                                                    </option>
                                                </select>
                                                {bulkShuttleStatus === "BOARDING" && (
                                                    <input
                                                        type="text"
                                                        placeholder="탑승 정류장 (예: Royal City R5, KGS)"
                                                        value={bulkShuttleLocation}
                                                        onChange={(e) =>
                                                            setBulkShuttleLocation(e.target.value)
                                                        }
                                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                    />
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* 섹션 2: 수강 과목 · 강사 · 수강 조건 */}
                            <div className="space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-100 pb-1.5">
                                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                                        2. 수강 과목 · 담당 강사 · 수강 조건 일괄 변경
                                    </h4>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] font-semibold text-slate-500">
                                            적용 과목 범위:
                                        </span>
                                        <select
                                            value={bulkTargetSubjectFilter}
                                            onChange={(e) =>
                                                setBulkTargetSubjectFilter(e.target.value)
                                            }
                                            className="px-2 py-1 border border-slate-300 rounded text-[11px] font-semibold bg-white text-black"
                                        >
                                            <option value="">선택 학생의 모든 수강과목</option>
                                            {filterOptions.subjectList.map((s) => (
                                                <option key={s.name} value={s.name}>
                                                    {s.name} 과목만 적용
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {(currentUserRole === "OWNER" ||
                                        currentUserRole === "ADMIN") && (
                                        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                            <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={applyInstructor}
                                                    onChange={(e) =>
                                                        setApplyInstructor(e.target.checked)
                                                    }
                                                    className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                                />
                                                담당 강사 일괄 변경
                                            </label>
                                            {applyInstructor && (
                                                <div className="pl-6">
                                                    <select
                                                        value={bulkInstructorId}
                                                        onChange={(e) =>
                                                            setBulkInstructorId(e.target.value)
                                                        }
                                                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                    >
                                                        {instructors.map((inst) => (
                                                            <option key={inst.id} value={inst.id}>
                                                                {inst.name} 강사
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applySubjectName}
                                                onChange={(e) =>
                                                    setApplySubjectName(e.target.checked)
                                                }
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            수강 과목명 일괄 변경
                                        </label>
                                        {applySubjectName && (
                                            <div className="pl-6">
                                                <input
                                                    type="text"
                                                    list="bulk-subject-suggestions"
                                                    placeholder="예: 인터수학, 중등수학"
                                                    value={bulkSubjectName}
                                                    onChange={(e) =>
                                                        setBulkSubjectName(e.target.value)
                                                    }
                                                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                />
                                                <datalist id="bulk-subject-suggestions">
                                                    {filterOptions.subjectList.map((s) => (
                                                        <option key={s.name} value={s.name} />
                                                    ))}
                                                </datalist>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyCurriculum}
                                                onChange={(e) =>
                                                    setApplyCurriculum(e.target.checked)
                                                }
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            교육과정 (한국 / 해외)
                                        </label>
                                        {applyCurriculum && (
                                            <div className="pl-6">
                                                <select
                                                    value={bulkCurriculum}
                                                    onChange={(e) =>
                                                        setBulkCurriculum(e.target.value as any)
                                                    }
                                                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                >
                                                    <option value="KOREAN">한국 교육과정</option>
                                                    <option value="INTERNATIONAL">
                                                        해외 / 국제 교육과정
                                                    </option>
                                                </select>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyPeriod}
                                                onChange={(e) => setApplyPeriod(e.target.checked)}
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            수강 기간 (정규 학기 / 방학 특강)
                                        </label>
                                        {applyPeriod && (
                                            <div className="pl-6">
                                                <select
                                                    value={bulkPeriod}
                                                    onChange={(e) =>
                                                        setBulkPeriod(e.target.value as any)
                                                    }
                                                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                >
                                                    <option value="SEMESTER">정규 학기</option>
                                                    <option value="VACATION">방학 특강</option>
                                                </select>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyGradeGroup}
                                                onChange={(e) =>
                                                    setApplyGradeGroup(e.target.checked)
                                                }
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            수강 학년구분 일괄 변경
                                        </label>
                                        {applyGradeGroup && (
                                            <div className="pl-6">
                                                <select
                                                    value={bulkGradeGroup}
                                                    onChange={(e) =>
                                                        setBulkGradeGroup(e.target.value as any)
                                                    }
                                                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                >
                                                    <option value="ELEM">초등 (ELEM)</option>
                                                    <option value="MID">중등 (MID)</option>
                                                    <option value="HIGH">고등 (HIGH)</option>
                                                    <option value="G7_9">국제 G7-9</option>
                                                    <option value="G10_12">국제 G10-12</option>
                                                </select>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyTargetSessions}
                                                onChange={(e) =>
                                                    setApplyTargetSessions(e.target.checked)
                                                }
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            월 목표 회차 일괄 변경
                                        </label>
                                        {applyTargetSessions && (
                                            <div className="pl-6 flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    min={1}
                                                    max={60}
                                                    value={bulkTargetSessions}
                                                    onChange={(e) =>
                                                        setBulkTargetSessions(e.target.value)
                                                    }
                                                    className="w-24 px-3 py-1.5 border border-slate-300 rounded-md text-xs font-bold bg-white text-black"
                                                />
                                                <div className="flex gap-1">
                                                    {["8", "12", "18", "20", "24"].map((v) => (
                                                        <button
                                                            key={v}
                                                            type="button"
                                                            onClick={() => setBulkTargetSessions(v)}
                                                            className={`px-2 py-1 rounded text-[11px] font-bold border ${
                                                                bulkTargetSessions === v
                                                                    ? "bg-indigo-600 text-white border-indigo-600"
                                                                    : "bg-white text-slate-700 border-slate-300"
                                                            }`}
                                                        >
                                                            {v}회
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* 1회 수강료 */}
                                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                    <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={applyFee}
                                            onChange={(e) => setApplyFee(e.target.checked)}
                                            className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                        />
                                        1회차 수강료 일괄 변경 / 단가표 자동 재계산
                                    </label>
                                    {applyFee && (
                                        <div className="pl-6 flex flex-col sm:flex-row sm:items-center gap-3">
                                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                                                <input
                                                    type="radio"
                                                    name="bulkFeeMode"
                                                    checked={bulkFeeMode === "AUTO"}
                                                    onChange={() => setBulkFeeMode("AUTO")}
                                                />
                                                과정·기간·학년구분·목표회차 기준 표준단가 자동 계산
                                            </label>
                                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                                                <input
                                                    type="radio"
                                                    name="bulkFeeMode"
                                                    checked={bulkFeeMode === "MANUAL"}
                                                    onChange={() => setBulkFeeMode("MANUAL")}
                                                />
                                                직접 입력(VND):
                                            </label>
                                            {bulkFeeMode === "MANUAL" && (
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={1000}
                                                    value={bulkFeePerSession}
                                                    onChange={(e) =>
                                                        setBulkFeePerSession(e.target.value)
                                                    }
                                                    className="w-36 px-3 py-1.5 border border-slate-300 rounded-md text-xs font-bold bg-white text-black"
                                                />
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 섹션 3: 강의 시작일 · 잔여회차 기준 일괄 설정 */}
                            <div className="space-y-3">
                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 border-b border-indigo-100 pb-1.5">
                                    3. 강의 시작일 · 잔여 회차 기준 일괄 설정 (새로 시작)
                                </h4>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyStartDate}
                                                onChange={(e) =>
                                                    setApplyStartDate(e.target.checked)
                                                }
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            강의 시작일 일괄 지정
                                        </label>
                                        {applyStartDate && (
                                            <div className="pl-6 flex items-center gap-2">
                                                <input
                                                    type="date"
                                                    value={bulkStartDate}
                                                    onChange={(e) =>
                                                        setBulkStartDate(e.target.value)
                                                    }
                                                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white text-black"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setBulkStartDate(getLocalTodayYmd())
                                                    }
                                                    className="px-2 py-1.5 rounded text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                                                >
                                                    오늘
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={applyRemainingSessions}
                                                onChange={(e) =>
                                                    setApplyRemainingSessions(e.target.checked)
                                                }
                                                className="rounded border-slate-300 text-indigo-600 w-4 h-4"
                                            />
                                            시작 잔여 회차 일괄 설정
                                        </label>
                                        {applyRemainingSessions && (
                                            <div className="pl-6 flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    value={bulkRemainingSessions}
                                                    onChange={(e) =>
                                                        setBulkRemainingSessions(e.target.value)
                                                    }
                                                    className="w-24 px-3 py-1.5 border border-slate-300 rounded-md text-xs font-bold bg-white text-black"
                                                />
                                                <span className="text-xs font-semibold text-slate-600">
                                                    회부터 새로 시작
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="bg-slate-50 px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                            <span className="text-xs text-slate-500">
                                대상: <strong>{selectedIds.size}명</strong>
                                {bulkTargetSubjectFilter
                                    ? ` · 과목 필터: ${bulkTargetSubjectFilter}`
                                    : ""}
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setIsBulkModalOpen(false)}
                                    className="px-4 py-2 border border-slate-300 rounded-md text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 cursor-pointer"
                                >
                                    취소
                                </button>
                                <button
                                    type="submit"
                                    disabled={isBulkUpdating}
                                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 shadow-xs cursor-pointer"
                                >
                                    <Save className="w-3.5 h-3.5" />
                                    {isBulkUpdating
                                        ? "일괄 반영 중..."
                                        : `${selectedIds.size}명 일괄 적용하기`}
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}

            {/* QR Modal */}
            {selectedQrStudent && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full overflow-hidden">
                        <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/50">
                            <h3 className="font-semibold text-slate-900 text-lg">
                                {selectedQrStudent.name} 학생
                            </h3>
                            <button
                                type="button"
                                onClick={() => setSelectedQrStudent(null)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-6 flex flex-col items-center justify-center space-y-4">
                            {qrImageUrl ? (
                                <div className="bg-white p-2 text-center flex flex-col items-center">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={qrImageUrl}
                                        alt="QR Code"
                                        className="w-48 h-48 object-contain"
                                    />
                                </div>
                            ) : (
                                <div className="w-48 h-48 flex items-center justify-center text-slate-400 bg-slate-50 rounded-lg border border-slate-100">
                                    QR 로딩 중...
                                </div>
                            )}
                            <p className="text-sm font-medium text-slate-700 mt-2">
                                출결 QR 코드
                            </p>
                            <p className="text-xs text-slate-500 font-mono bg-slate-50 px-3 py-1.5 rounded-md border border-slate-200 text-center break-all w-full select-all">
                                {selectedQrStudent.qrToken}
                            </p>
                        </div>
                        <div className="bg-blue-50/50 px-6 py-4 border-t border-blue-100/50">
                            <div className="text-xs text-blue-800 space-y-1.5">
                                <div className="font-medium flex items-center gap-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-blue-600"></div>
                                    안내사항
                                </div>
                                <p className="pl-3 text-blue-600/90 leading-relaxed text-balance">
                                    태블릿의 QR 스캐너를 통해 이 코드를 스캔하면 해당 학생의 출석이 기록됩니다. 학생에게 화면을 캡처하여 전달해주세요.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick Baseline Modal (Owner & Instructor) */}
            {editingBaseTarget &&
                (currentUserRole === "OWNER" || currentUserRole === "INSTRUCTOR") && (
                    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                        <form
                            onSubmit={handleSaveOwnerBase}
                            className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200"
                        >
                            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-indigo-50/60">
                                <div className="flex items-center gap-2">
                                    <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                                    <h3 className="font-bold text-slate-900 text-base">
                                        강의 시작일 · 잔여 회차 수동 설정 (새로 시작)
                                    </h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setEditingBaseTarget(null)}
                                    className="p-1 text-slate-400 hover:text-slate-600 rounded"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <div className="p-5 space-y-4">
                                <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                                    <div className="font-bold text-slate-900 text-sm">
                                        {editingBaseTarget.studentName} 학생
                                    </div>
                                    <div className="mt-0.5">
                                        {editingBaseTarget.subjectName} ·{" "}
                                        {editingBaseTarget.instructorName} 강사
                                    </div>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="block text-xs font-semibold text-slate-700">
                                            강의 시작일 (기준 재시작일)
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setEditingBaseTarget({
                                                    ...editingBaseTarget,
                                                    startDate: getLocalTodayYmd()
                                                })
                                            }
                                            className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-2 py-0.5 hover:bg-indigo-100"
                                        >
                                            오늘 날짜로 설정
                                        </button>
                                    </div>
                                    <input
                                        type="date"
                                        required
                                        value={editingBaseTarget.startDate}
                                        onChange={(e) =>
                                            setEditingBaseTarget({
                                                ...editingBaseTarget,
                                                startDate: e.target.value
                                            })
                                        }
                                        className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        시작 잔여 회차 (회)
                                    </label>
                                    <input
                                        type="number"
                                        required
                                        value={editingBaseTarget.remainingSessions}
                                        onChange={(e) =>
                                            setEditingBaseTarget({
                                                ...editingBaseTarget,
                                                remainingSessions: e.target.value
                                            })
                                        }
                                        className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-bold bg-white text-black"
                                    />
                                    <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                                        지정한 <strong>강의 시작일</strong>부터 입력한 잔여 회차로 새롭게 다시 시작됩니다. 시작일 이전 출결은 차감되지 않으며, 시작일 당일 및 이후 출석 시 1회씩 차감됩니다.
                                    </p>
                                </div>
                            </div>
                            <div className="bg-slate-50 px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setEditingBaseTarget(null)}
                                    className="px-3.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 bg-white hover:bg-slate-50"
                                >
                                    취소
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingBase}
                                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-md text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    <Save className="w-3.5 h-3.5" />
                                    {savingBase ? "저장 중..." : "기준 저장 (새로 시작)"}
                                </button>
                            </div>
                        </form>
                    </div>
                )}

            {/* Delete Confirmation Modal */}
            {studentToDelete && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden">
                        <div className="p-6 sm:p-8">
                            <div className="flex items-center justify-center w-12 h-12 rounded-full bg-red-100 mb-6 mx-auto">
                                <AlertTriangle className="h-6 w-6 text-red-600" />
                            </div>
                            <div className="text-center">
                                <h3 className="text-xl font-bold text-slate-900 mb-2">
                                    학생 데이터 삭제
                                </h3>
                                <p className="text-sm text-slate-500 text-balance">
                                    <span className="font-semibold text-slate-900">
                                        {studentToDelete.name}
                                    </span>{" "}
                                    학생의 정보를 완전히 삭제하시겠습니까?
                                    <br />
                                    <span className="text-red-600 font-medium">
                                        주의: 등록된 학부모, 수강 내역, 출결 및 급여 관련 연결 데이터가 모두 영구적으로 삭제됩니다.{" "}
                                    </span>
                                    이 작업은 되돌릴 수 없습니다.
                                </p>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-6 py-4 flex flex-col-reverse sm:flex-row justify-end sm:space-x-3 gap-3 sm:gap-0">
                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setStudentToDelete(null)}
                                className="w-full sm:w-auto inline-flex justify-center items-center px-4 py-2 border border-slate-300 shadow-2xs text-sm font-medium rounded-md text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 transition-colors"
                            >
                                취소
                            </button>
                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={handleDelete}
                                className="w-full sm:w-auto inline-flex justify-center items-center px-4 py-2 border border-transparent shadow-2xs text-sm font-medium rounded-md text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 transition-colors"
                            >
                                {isDeleting ? "삭제 중..." : "위험성 확인 및 삭제"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
