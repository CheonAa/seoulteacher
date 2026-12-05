"use client";

import { useEffect, useMemo, useState } from "react";
import {
    format,
    startOfWeek,
    endOfWeek,
    startOfMonth,
    endOfMonth,
    eachDayOfInterval,
    addWeeks,
    subWeeks,
    addMonths,
    subMonths,
    getDay
} from "date-fns";
import { Users, ChevronLeft, ChevronRight, CalendarDays, Check, SlidersHorizontal, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import ManualHelpButton from "@/components/manual/ManualHelpButton";

const getWeekInterval = (date: Date) => ({
    start: startOfWeek(date, { weekStartsOn: 1 }),
    end: endOfWeek(date, { weekStartsOn: 1 })
});

export type RosterEnrollment = {
    id: string;
    subjectName: string;
    startDateStr?: string;
    remainingSessions?: number;
    attendedSessions?: number;
    targetSessions?: number;
    student: { id: string; name: string };
    instructor: { id: string; name: string };
};

export type AttendanceData = {
    id: string;
    date: Date | string;
    status: string; // PRESENT, ABSENT, EXCUSED
    method: string;
    creatorId: string | null;
    enrollmentId?: string;
    enrollment: RosterEnrollment;
};

type ClickTool = "CYCLE" | "PRESENT" | "ABSENT" | "EXCUSED" | "NONE";

function toYmd(d: Date | string): string {
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) {
        return d.trim();
    }
    const dt = typeof d === "string" ? new Date(d) : d;
    // UTC 12:00Z 또는 일반 시각을 베트남(UTC+7) 기준 달력 날짜로 안전 변환
    const shifted = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
    return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(
        shifted.getUTCDate()
    ).padStart(2, "0")}`;
}

function nextCycleStatus(current: string | undefined): string {
    if (!current || current === "NONE") return "PRESENT";
    if (current === "PRESENT") return "ABSENT";
    if (current === "ABSENT") return "EXCUSED";
    return "NONE";
}

export default function AttendanceRoster({
    attendances,
    enrollments = [],
    role,
    currentUserId,
    canEdit = true
}: {
    attendances: AttendanceData[];
    enrollments?: RosterEnrollment[];
    role: "ADMIN" | "INSTRUCTOR" | "OWNER";
    currentUserId: string;
    canEdit?: boolean;
}) {
    const router = useRouter();

    // 뷰 모드: 주간(7일) 또는 월간(1일~말일, 엑셀 출석부 형태)
    const [viewMode, setViewMode] = useState<"MONTH" | "WEEK">("MONTH");
    const [cursorDate, setCursorDate] = useState<Date>(() => {
        // 출결 기록이 있으면 가장 최근 출결월(단, 현재월 이후 제외) 또는 현재월 표시
        if (attendances.length > 0) {
            let latestYmd = "";
            for (const a of attendances) {
                const ymd = toYmd(a.date);
                if (ymd > latestYmd) latestYmd = ymd;
            }
            if (latestYmd) {
                const [y, m, d] = latestYmd.split("-").map(Number);
                return new Date(y, m - 1, d);
            }
        }
        return new Date();
    });

    // 셀 클릭 도구 (기본: 순환 체크 미체크->출석->결석->공결->해제)
    const [clickTool, setClickTool] = useState<ClickTool>("CYCLE");
    const [instructorFilter, setInstructorFilter] = useState<string>("ALL");
    const [studentSearch, setStudentSearch] = useState<string>("");

    // 낙관적 업데이트용 일별 상태 맵: `${enrollmentId}|${yyyy-MM-dd}` -> status ('PRESENT'|'ABSENT'|'EXCUSED'|'NONE')
    const serverDayStatusMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const att of attendances) {
            const enrId = att.enrollmentId || att.enrollment.id;
            const ymd = toYmd(att.date);
            const key = `${enrId}|${ymd}`;
            const normalized = att.status === "SICK" ? "EXCUSED" : att.status;
            const prev = map.get(key);
            if (!prev || normalized === "PRESENT") {
                map.set(key, normalized);
            }
        }
        return map;
    }, [attendances]);

    const [optimisticOverrides, setOptimisticOverrides] = useState<Record<string, string>>({});
    const [pendingKeys, setPendingKeys] = useState<Record<string, boolean>>({});

    // 대표원장 전용 시작일·잔여회차 모달
    const [ownerEditTarget, setOwnerEditTarget] = useState<{
        enrollmentId: string;
        studentName: string;
        subjectName: string;
        startDate: string;
        remainingSessions: string;
    } | null>(null);
    const [savingOwnerBase, setSavingOwnerBase] = useState(false);

    const handleSaveOwnerBase = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!ownerEditTarget || !(role === "OWNER" || role === "INSTRUCTOR")) return;
        setSavingOwnerBase(true);
        try {
            const res = await fetch("/api/admin/enrollment/settlement-base", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    enrollmentId: ownerEditTarget.enrollmentId,
                    startDate: ownerEditTarget.startDate,
                    remainingSessions: Number(ownerEditTarget.remainingSessions)
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "저장 실패");
            setOwnerEditTarget(null);
            router.refresh();
        } catch (err: any) {
            alert(err.message || "저장 중 오류가 발생했습니다.");
        } finally {
            setSavingOwnerBase(false);
        }
    };

    useEffect(() => {
        setOptimisticOverrides({});
    }, [attendances]);

    const getDayStatus = (enrollmentId: string, ymd: string): string => {
        const key = `${enrollmentId}|${ymd}`;
        if (key in optimisticOverrides) {
            return optimisticOverrides[key];
        }
        return serverDayStatusMap.get(key) || "NONE";
    };

    const interval = useMemo(() => {
        if (viewMode === "WEEK") {
            return getWeekInterval(cursorDate);
        }
        return {
            start: startOfMonth(cursorDate),
            end: endOfMonth(cursorDate)
        };
    }, [viewMode, cursorDate]);

    const displayDays = useMemo(() => eachDayOfInterval(interval), [interval]);

    const periodTitle =
        viewMode === "WEEK"
            ? `${format(interval.start, "yyyy년 MM월 dd일")} ~ ${format(interval.end, "MM월 dd일")}`
            : format(cursorDate, "yyyy년 MM월");

    const handlePrev = () =>
        setCursorDate((prev) => (viewMode === "WEEK" ? subWeeks(prev, 1) : subMonths(prev, 1)));
    const handleNext = () =>
        setCursorDate((prev) => (viewMode === "WEEK" ? addWeeks(prev, 1) : addMonths(prev, 1)));

    // 전체 수강 목록 통합 (수강 등록된 학생 + 출결 이력이 있는 학생 모두 표시)
    const mergedEnrollments = useMemo(() => {
        const map = new Map<string, RosterEnrollment>();
        for (const enr of enrollments) {
            map.set(enr.id, enr);
        }
        for (const att of attendances) {
            if (att.enrollment && !map.has(att.enrollment.id)) {
                map.set(att.enrollment.id, att.enrollment);
            }
        }
        return Array.from(map.values());
    }, [enrollments, attendances]);

    const instructorNames = useMemo(() => {
        const names = new Set<string>();
        mergedEnrollments.forEach((e) => {
            if (e.instructor?.name) names.add(e.instructor.name);
        });
        return Array.from(names).sort((a, b) => a.localeCompare(b, "ko"));
    }, [mergedEnrollments]);

    const groupedByClass = useMemo(() => {
        const getBaseSubjectName = (fullName: string) => fullName.replace(/\(.*?\)/g, "").trim();
        const classMap = new Map<string, RosterEnrollment[]>();

        for (const enr of mergedEnrollments) {
            if (instructorFilter !== "ALL" && enr.instructor?.name !== instructorFilter) continue;
            if (
                studentSearch.trim() &&
                !enr.student.name.toLowerCase().includes(studentSearch.trim().toLowerCase())
            ) {
                continue;
            }

            const baseSubjectName = getBaseSubjectName(enr.subjectName);
            const classKey =
                (role === "ADMIN" || role === "OWNER") && enr.instructor
                    ? `${baseSubjectName} (강사: ${enr.instructor.name})`
                    : baseSubjectName;

            if (!classMap.has(classKey)) classMap.set(classKey, []);
            classMap.get(classKey)!.push(enr);
        }

        return Array.from(classMap.entries())
            .map(([className, list]) => ({
                className,
                enrollments: list.sort((a, b) =>
                    a.student.name.localeCompare(b.student.name, "ko")
                )
            }))
            .sort((a, b) => a.className.localeCompare(b.className, "ko"));
    }, [mergedEnrollments, instructorFilter, studentSearch, role]);

    const canCheckEnrollment = (enr: RosterEnrollment) => {
        if (!canEdit) return false;
        if (role === "OWNER" || role === "ADMIN") return true;
        if (role === "INSTRUCTOR" && enr.instructor?.id === currentUserId) return true;
        return false;
    };

    const canSetBaseline = (enr: RosterEnrollment) => {
        if (!canEdit) return false;
        if (role === "OWNER") return true;
        if (role === "INSTRUCTOR" && enr.instructor?.id === currentUserId) return true;
        return false;
    };

    const handleCellClick = async (enr: RosterEnrollment, ymd: string) => {
        if (!canCheckEnrollment(enr)) return;
        const key = `${enr.id}|${ymd}`;
        if (pendingKeys[key]) return;

        const current = getDayStatus(enr.id, ymd);
        const targetStatus =
            clickTool === "CYCLE" ? nextCycleStatus(current) : clickTool === current ? "NONE" : clickTool;

        setOptimisticOverrides((prev) => ({ ...prev, [key]: targetStatus }));
        setPendingKeys((prev) => ({ ...prev, [key]: true }));

        try {
            const res = await fetch("/api/admin/attendance/day-check", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    enrollmentId: enr.id,
                    date: ymd,
                    status: targetStatus
                })
            });
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "출결 저장 실패");
            }
            router.refresh();
        } catch (err: any) {
            alert(err.message || "출결 저장 중 오류가 발생했습니다.");
            setOptimisticOverrides((prev) => {
                const copy = { ...prev };
                delete copy[key];
                return copy;
            });
        } finally {
            setPendingKeys((prev) => {
                const copy = { ...prev };
                delete copy[key];
                return copy;
            });
        }
    };

    if (mergedEnrollments.length === 0) {
        return (
            <div className="bg-white p-8 rounded-lg border border-slate-200 shadow-sm text-center">
                <p className="text-slate-500">등록된 수강생 또는 출결 기록이 없습니다.</p>
            </div>
        );
    }

    return (
        <div className="bg-white rounded-lg border border-slate-200 shadow-sm flex flex-col overflow-hidden">
            {/* 상단 컨트롤 바 */}
            <div className="p-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
                    <div>
                        <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                            <CalendarDays className="w-5 h-5 text-blue-600" />
                            일별(하루 단위) 출결 체크 보드
                            <ManualHelpButton sectionId="attendance" />
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            날짜 칸을 클릭하면 하루 단위로 출결이 즉시 저장되며 청구·잔여 회차에 자동 연동됩니다.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {/* 월간 / 주간 전환 */}
                        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 shadow-sm">
                            <button
                                type="button"
                                onClick={() => setViewMode("MONTH")}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                                    viewMode === "MONTH"
                                        ? "bg-blue-600 text-white"
                                        : "text-slate-600 hover:bg-slate-100"
                                }`}
                            >
                                월간 (1일~말일)
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("WEEK")}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                                    viewMode === "WEEK"
                                        ? "bg-blue-600 text-white"
                                        : "text-slate-600 hover:bg-slate-100"
                                }`}
                            >
                                주간 (월~일)
                            </button>
                        </div>

                        {/* 기간 이동 */}
                        <div className="flex items-center space-x-1 bg-white border border-slate-300 rounded-lg p-1 shadow-sm">
                            <button
                                type="button"
                                onClick={handlePrev}
                                className="p-1.5 hover:bg-slate-100 rounded text-slate-600 transition-colors"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <div className="text-sm font-bold text-slate-800 px-2 select-none min-w-[140px] text-center">
                                {periodTitle}
                            </div>
                            <button
                                type="button"
                                onClick={handleNext}
                                className="p-1.5 hover:bg-slate-100 rounded text-slate-600 transition-colors"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>

                        {viewMode === "MONTH" && (
                            <input
                                type="month"
                                value={format(cursorDate, "yyyy-MM")}
                                onChange={(e) => {
                                    if (!e.target.value) return;
                                    const [y, m] = e.target.value.split("-").map(Number);
                                    setCursorDate(new Date(y, m - 1, 1));
                                }}
                                className="bg-white text-black border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium shadow-sm"
                            />
                        )}
                    </div>
                </div>

                {/* 필터 및 클릭 도구 선택 바 */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 pt-2 border-t border-slate-200/70">
                    {canEdit ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-600 mr-1">클릭 도구:</span>
                            {(
                                [
                                    { id: "CYCLE", label: "순환 (출석→결석→공결→해제)" },
                                    { id: "PRESENT", label: "◯ 출석" },
                                    { id: "ABSENT", label: "❌ 결석" },
                                    { id: "EXCUSED", label: "△ 공결" },
                                    { id: "NONE", label: "지우기" }
                                ] as { id: ClickTool; label: string }[]
                            ).map((tool) => (
                                <button
                                    key={tool.id}
                                    type="button"
                                    onClick={() => setClickTool(tool.id)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                                        clickTool === tool.id
                                            ? "bg-slate-900 text-white border-slate-900"
                                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                                    }`}
                                >
                                    {clickTool === tool.id && <Check className="w-3 h-3" />}
                                    {tool.label}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-md px-3 py-1.5">
                            보기 전용 모드입니다. 수강생별 일별 출결 기록과 잔여 회차를 조회할 수 있습니다.
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                        {(role === "OWNER" || role === "ADMIN") && instructorNames.length > 0 && (
                            <select
                                value={instructorFilter}
                                onChange={(e) => setInstructorFilter(e.target.value)}
                                className="bg-white text-black border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-medium"
                            >
                                <option value="ALL">전체 강사 ({instructorNames.length}명)</option>
                                {instructorNames.map((name) => (
                                    <option key={name} value={name}>
                                        {name}
                                    </option>
                                ))}
                            </select>
                        )}
                        <input
                            type="text"
                            placeholder="학생 이름 검색..."
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            className="bg-white text-black border border-slate-300 rounded-md px-3 py-1.5 text-xs w-40"
                        />
                    </div>
                </div>
            </div>

            {groupedByClass.length === 0 ? (
                <div className="p-8 text-center bg-white">
                    <p className="text-sm text-slate-500">조건에 해당하는 수강생이 없습니다.</p>
                </div>
            ) : (
                <div className="divide-y divide-slate-100 p-2 sm:p-4 bg-slate-50">
                    {groupedByClass.map(({ className, enrollments: classEnrollments }) => (
                        <div
                            key={className}
                            className="mb-6 last:mb-0 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden"
                        >
                            <div className="bg-blue-50/50 px-5 py-3 border-b border-blue-100 flex justify-between items-center">
                                <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
                                    <Users className="w-4 h-4 text-blue-600" />
                                    {className}
                                </h4>
                                <span className="bg-blue-100 text-blue-800 text-xs font-semibold px-2.5 py-0.5 rounded-full">
                                    총 {classEnrollments.length}명
                                </span>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-slate-200 border-collapse">
                                    <thead className="bg-slate-50/90">
                                        <tr>
                                            <th
                                                rowSpan={2}
                                                className="px-3 py-2.5 text-center text-xs font-semibold text-slate-700 border-r border-slate-200 min-w-[96px] bg-slate-100 sticky left-0 z-20 shadow-[1px_0_0_0_#e2e8f0]"
                                            >
                                                학생 이름
                                            </th>
                                            <th
                                                rowSpan={2}
                                                className="px-2 py-2.5 text-center text-xs font-semibold text-slate-600 border-r border-slate-200 min-w-[92px] bg-slate-100/60"
                                            >
                                                <div className="inline-flex items-center justify-center gap-1">
                                                    <span>잔여회차</span>
                                                    <ManualHelpButton sectionId="attendance_remaining" />
                                                </div>
                                            </th>
                                            {displayDays.map((day) => {
                                                const dow = getDay(day);
                                                return (
                                                    <th
                                                        key={format(day, "yyyy-MM-dd")}
                                                        className={`px-1 py-1 text-center text-[11px] font-semibold border-b border-slate-200 border-r min-w-[34px] ${
                                                            dow === 0
                                                                ? "text-red-600 bg-red-50/40"
                                                                : dow === 6
                                                                ? "text-blue-600 bg-blue-50/40"
                                                                : "text-slate-700"
                                                        }`}
                                                    >
                                                        {viewMode === "WEEK"
                                                            ? format(day, "MM/dd")
                                                            : format(day, "d")}
                                                    </th>
                                                );
                                            })}
                                            <th
                                                rowSpan={2}
                                                className="px-2.5 py-2.5 text-center text-xs font-semibold text-emerald-700 border-l border-slate-200 min-w-[52px] bg-emerald-50/40"
                                            >
                                                출석
                                            </th>
                                            <th
                                                rowSpan={2}
                                                className="px-2.5 py-2.5 text-center text-xs font-semibold text-red-600 border-l border-slate-200 min-w-[52px] bg-red-50/30"
                                            >
                                                결석
                                            </th>
                                        </tr>
                                        <tr>
                                            {displayDays.map((day) => {
                                                const dow = getDay(day);
                                                return (
                                                    <th
                                                        key={`dow-${format(day, "yyyy-MM-dd")}`}
                                                        className={`px-1 py-0.5 text-center text-[10px] border-r border-slate-200 ${
                                                            dow === 0
                                                                ? "text-red-500 font-bold bg-red-50/40"
                                                                : dow === 6
                                                                ? "text-blue-500 font-bold bg-blue-50/40"
                                                                : "text-slate-500"
                                                        }`}
                                                    >
                                                        {["일", "월", "화", "수", "목", "금", "토"][dow]}
                                                    </th>
                                                );
                                            })}
                                        </tr>
                                    </thead>
                                    <tbody className="bg-white divide-y divide-slate-100">
                                        {classEnrollments.map((enr) => {
                                            let periodPresent = 0;
                                            let periodAbsent = 0;
                                            for (const day of displayDays) {
                                                const st = getDayStatus(enr.id, format(day, "yyyy-MM-dd"));
                                                if (st === "PRESENT" || st === "EXCUSED") periodPresent += 1;
                                                else if (st === "ABSENT") periodAbsent += 1;
                                            }

                                            const baseRemaining =
                                                enr.remainingSessions !== undefined && enr.remainingSessions !== 999
                                                    ? enr.remainingSessions
                                                    : null;

                                            // 낙관적 잔여 회차 즉시 반영 (출석/공결 추가 시 -1, 해제 시 +1, 시작일 이전은 무시)
                                            let optimisticDelta = 0;
                                            if (baseRemaining !== null) {
                                                for (const [overrideKey, newStatus] of Object.entries(optimisticOverrides)) {
                                                    if (!overrideKey.startsWith(`${enr.id}|`)) continue;
                                                    const ymdPart = overrideKey.slice(enr.id.length + 1);
                                                    if (enr.startDateStr && ymdPart < enr.startDateStr) continue;
                                                    const prevStatus = serverDayStatusMap.get(overrideKey) || "NONE";
                                                    const prevCounted = prevStatus === "PRESENT" || prevStatus === "EXCUSED" ? 1 : 0;
                                                    const nextCounted = newStatus === "PRESENT" || newStatus === "EXCUSED" ? 1 : 0;
                                                    optimisticDelta += prevCounted - nextCounted;
                                                }
                                            }
                                            const remaining = baseRemaining !== null ? baseRemaining + optimisticDelta : null;
                                            const editable = canCheckEnrollment(enr);
                                            const baselineEditable = canSetBaseline(enr);

                                            return (
                                                <tr
                                                    key={enr.id}
                                                    className="group hover:bg-blue-50/20 transition-colors"
                                                >
                                                    <td className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 border-r border-slate-100 text-center whitespace-nowrap sticky left-0 z-10 bg-white group-hover:bg-[#f4f8ff] shadow-[1px_0_0_0_#f1f5f9]">
                                                        {enr.student.name}
                                                    </td>
                                                    <td className="px-2 py-1.5 text-center text-xs border-r border-slate-100 whitespace-nowrap">
                                                        {remaining === null ? (
                                                            baselineEditable ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setOwnerEditTarget({
                                                                            enrollmentId: enr.id,
                                                                            studentName: enr.student.name,
                                                                            subjectName: enr.subjectName,
                                                                            startDate:
                                                                                enr.startDateStr ||
                                                                                toYmd(new Date()),
                                                                            remainingSessions: "8"
                                                                        })
                                                                    }
                                                                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                                                                >
                                                                    + 기준입력
                                                                </button>
                                                            ) : (
                                                                <span className="text-slate-400">-</span>
                                                            )
                                                        ) : baselineEditable ? (
                                                            <div className="flex flex-col items-center gap-0.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setOwnerEditTarget({
                                                                            enrollmentId: enr.id,
                                                                            studentName: enr.student.name,
                                                                            subjectName: enr.subjectName,
                                                                            startDate:
                                                                                enr.startDateStr ||
                                                                                toYmd(new Date()),
                                                                            remainingSessions: String(remaining)
                                                                        })
                                                                    }
                                                                    title="클릭하여 강의 시작일 및 잔여 회차 수동 입력 (새로 시작)"
                                                                    className={`px-2 py-0.5 rounded-full font-bold border hover:ring-2 hover:ring-indigo-300 transition-all ${
                                                                        remaining >= 2
                                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                                            : remaining === 1
                                                                            ? "bg-amber-50 text-amber-700 border-amber-200"
                                                                            : "bg-red-50 text-red-700 border-red-200"
                                                                    }`}
                                                                >
                                                                    잔여 {remaining}회
                                                                </button>
                                                                {enr.startDateStr && (
                                                                    <span className="text-[10px] text-slate-400 font-mono leading-none">
                                                                        시작 {enr.startDateStr.slice(5)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div className="flex flex-col items-center gap-0.5">
                                                                <span
                                                                    title={
                                                                        enr.startDateStr
                                                                            ? `강의 시작일: ${enr.startDateStr}`
                                                                            : undefined
                                                                    }
                                                                    className={`inline-block px-2 py-0.5 rounded-full font-bold border ${
                                                                        remaining >= 2
                                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                                            : remaining === 1
                                                                            ? "bg-amber-50 text-amber-700 border-amber-200"
                                                                            : "bg-red-50 text-red-700 border-red-200"
                                                                    }`}
                                                                >
                                                                    잔여 {remaining}회
                                                                </span>
                                                                {enr.startDateStr && (
                                                                    <span className="text-[10px] text-slate-400 font-mono leading-none">
                                                                        시작 {enr.startDateStr.slice(5)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>

                                                    {displayDays.map((day) => {
                                                        const ymd = format(day, "yyyy-MM-dd");
                                                        const status = getDayStatus(enr.id, ymd);
                                                        const isSaving = !!pendingKeys[`${enr.id}|${ymd}`];
                                                        const isWeekend =
                                                            getDay(day) === 0 || getDay(day) === 6;
                                                        const isStartDate = enr.startDateStr === ymd;

                                                        return (
                                                            <td
                                                                key={ymd}
                                                                onClick={() => handleCellClick(enr, ymd)}
                                                                title={`${enr.student.name} · ${ymd}${isStartDate ? " [강의 시작일]" : ""} (${
                                                                    status === "PRESENT"
                                                                        ? "출석"
                                                                        : status === "ABSENT"
                                                                        ? "결석"
                                                                        : status === "EXCUSED"
                                                                        ? "공결"
                                                                        : "미체크"
                                                                })${editable ? " - 클릭하여 변경" : ""}`}
                                                                className={`relative px-0.5 py-1.5 text-center border-r border-slate-100 select-none transition-colors ${
                                                                    editable
                                                                        ? "cursor-pointer hover:bg-blue-50/70"
                                                                        : ""
                                                                } ${
                                                                    isStartDate
                                                                        ? "bg-indigo-50/60 ring-1 ring-inset ring-indigo-300"
                                                                        : isWeekend
                                                                        ? "bg-slate-50/40"
                                                                        : ""
                                                                } ${
                                                                    isSaving ? "opacity-50" : ""
                                                                }`}
                                                            >
                                                                {isStartDate && (
                                                                    <span className="block text-[9px] font-extrabold text-indigo-600 leading-none mb-0.5">
                                                                        시작
                                                                    </span>
                                                                )}
                                                                {status === "PRESENT" ? (
                                                                    <span className="inline-flex w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 items-center justify-center text-xs font-bold border border-emerald-300">
                                                                        ◯
                                                                    </span>
                                                                ) : status === "ABSENT" ? (
                                                                    <span className="inline-flex w-6 h-6 rounded-full bg-red-100 text-red-600 items-center justify-center text-[11px] font-bold border border-red-300">
                                                                        ✕
                                                                    </span>
                                                                ) : status === "EXCUSED" ? (
                                                                    <span className="inline-flex w-6 h-6 rounded-full bg-amber-100 text-amber-700 items-center justify-center text-xs font-bold border border-amber-300">
                                                                        △
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-slate-300 text-xs">
                                                                        ·
                                                                    </span>
                                                                )}
                                                            </td>
                                                        );
                                                    })}

                                                    <td className="px-2 py-2 text-center text-xs font-bold text-emerald-700 border-l border-slate-100 bg-emerald-50/20">
                                                        {periodPresent}
                                                    </td>
                                                    <td className="px-2 py-2 text-center text-xs font-bold text-red-600 border-l border-slate-100 bg-red-50/10">
                                                        {periodAbsent}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {ownerEditTarget && (role === "OWNER" || role === "INSTRUCTOR") && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
                    <form
                        onSubmit={handleSaveOwnerBase}
                        className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-md w-full overflow-hidden"
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-indigo-50/60">
                            <div className="flex items-center gap-2">
                                <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                                <h3 className="text-base font-bold text-slate-900">
                                    강의 시작일 · 잔여 회차 수동 설정 (새로 시작)
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setOwnerEditTarget(null)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-5 space-y-4">
                            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600">
                                <div className="font-bold text-slate-900 text-sm">
                                    {ownerEditTarget.studentName} 학생
                                </div>
                                <div className="mt-0.5">{ownerEditTarget.subjectName}</div>
                            </div>
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="block text-xs font-semibold text-slate-700">
                                        강의 시작일 (기준 재시작일)
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setOwnerEditTarget({
                                                ...ownerEditTarget,
                                                startDate: toYmd(new Date())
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
                                    value={ownerEditTarget.startDate}
                                    onChange={(e) =>
                                        setOwnerEditTarget({
                                            ...ownerEditTarget,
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
                                    value={ownerEditTarget.remainingSessions}
                                    onChange={(e) =>
                                        setOwnerEditTarget({
                                            ...ownerEditTarget,
                                            remainingSessions: e.target.value
                                        })
                                    }
                                    className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-bold bg-white text-black"
                                />
                                <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                                    지정한 <strong>강의 시작일</strong>부터 입력한 잔여 회차로 새롭게 다시 시작됩니다. 시작일 이전 출결은 차감되지 않으며, 시작일 당일 및 이후 출석 체크 시 1회씩 자동 차감됩니다.
                                </p>
                            </div>
                        </div>
                        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setOwnerEditTarget(null)}
                                className="px-3.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 bg-white hover:bg-slate-50"
                            >
                                취소
                            </button>
                            <button
                                type="submit"
                                disabled={savingOwnerBase}
                                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-md text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
                            >
                                <Save className="w-3.5 h-3.5" />
                                {savingOwnerBase ? "저장 중..." : "기준 저장 (새로 시작)"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
