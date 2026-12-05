"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
    format,
    startOfMonth,
    endOfMonth,
    eachDayOfInterval,
    getDay,
    addMonths,
    subMonths,
    isSameDay
} from "date-fns";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Check } from "lucide-react";

type AttendanceRecord = {
    id: string;
    enrollmentId?: string;
    date: Date | string;
    status: "PRESENT" | "ABSENT" | "EXCUSED" | string;
    enrollment: {
        id?: string;
        subjectName: string;
        instructorId?: string;
        startDate?: string | Date | null;
        instructor: { id?: string; name: string };
    };
};

export type CalendarEnrollmentSummary = {
    id: string;
    subjectName: string;
    instructorName: string;
    startDate: string | null;
    remainingSessions: number;
};

type ClickTool = "CYCLE" | "PRESENT" | "ABSENT" | "EXCUSED" | "NONE";

function toYmd(d: Date | string): string {
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) return d.trim();
    const dt = typeof d === "string" ? new Date(d) : d;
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

export default function StudentAttendanceCalendar({
    studentId,
    enrollments = [],
    canEdit = false
}: {
    studentId: string;
    enrollments?: CalendarEnrollmentSummary[];
    canEdit?: boolean;
}) {
    const router = useRouter();
    const [currentMonth, setCurrentMonth] = useState(new Date());
    const [attendances, setAttendances] = useState<AttendanceRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [savingKey, setSavingKey] = useState<string | null>(null);

    const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>(
        enrollments[0]?.id || ""
    );
    const [clickTool, setClickTool] = useState<ClickTool>("CYCLE");

    useEffect(() => {
        if (
            enrollments.length > 0 &&
            (!selectedEnrollmentId || !enrollments.some((e) => e.id === selectedEnrollmentId))
        ) {
            setSelectedEnrollmentId(enrollments[0].id);
        }
    }, [enrollments, selectedEnrollmentId]);

    const fetchAttendance = useCallback(async () => {
        setLoading(true);
        try {
            const year = currentMonth.getFullYear();
            const month = currentMonth.getMonth() + 1;
            const res = await fetch(
                `/api/students/${studentId}/attendance?year=${year}&month=${month}`,
                { cache: "no-store" }
            );
            if (res.ok) {
                const data = await res.json();
                setAttendances(data);
            }
        } catch (error) {
            console.error("Failed to fetch calendar attendance:", error);
        } finally {
            setLoading(false);
        }
    }, [studentId, currentMonth]);

    useEffect(() => {
        fetchAttendance();
    }, [fetchAttendance]);

    const handlePrevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
    const handleNextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));

    const handleDayCellClick = async (cellYmd: string) => {
        if (!canEdit || !selectedEnrollmentId || savingKey) return;

        const targetEnr = enrollments.find((e) => e.id === selectedEnrollmentId);
        if (!targetEnr) return;

        const existing = attendances.find((att) => {
            const attEnrId = att.enrollmentId || att.enrollment?.id;
            return attEnrId === selectedEnrollmentId && toYmd(att.date) === cellYmd;
        });

        const currentStatus = existing
            ? existing.status === "SICK"
                ? "EXCUSED"
                : existing.status
            : "NONE";

        const nextStatus =
            clickTool === "CYCLE"
                ? nextCycleStatus(currentStatus)
                : clickTool === currentStatus
                ? "NONE"
                : clickTool;

        const key = `${selectedEnrollmentId}|${cellYmd}`;
        setSavingKey(key);

        try {
            const res = await fetch("/api/admin/attendance/day-check", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    enrollmentId: selectedEnrollmentId,
                    date: cellYmd,
                    status: nextStatus
                })
            });

            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || "출결 저장 실패");
            }

            await fetchAttendance();
            router.refresh();
        } catch (err: any) {
            alert(err.message || "달력 출결 저장 중 오류가 발생했습니다.");
        } finally {
            setSavingKey(null);
        }
    };

    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

    const startDayOfWeek = getDay(monthStart);
    const blanks = Array.from({ length: startDayOfWeek }).map(() => null);

    const endDayOfWeek = getDay(monthEnd);
    const endBlanks = Array.from({ length: 6 - endDayOfWeek }).map(() => null);

    const allDays = [...blanks, ...daysInMonth, ...endBlanks];

    const getStatusStyle = (status: string) => {
        switch (status) {
            case "PRESENT":
                return {
                    bg: "bg-emerald-100",
                    text: "text-emerald-800",
                    border: "border-emerald-300"
                };
            case "ABSENT":
                return { bg: "bg-red-100", text: "text-red-700", border: "border-red-300" };
            case "EXCUSED":
            case "SICK":
                return { bg: "bg-amber-100", text: "text-amber-800", border: "border-amber-300" };
            default:
                return { bg: "bg-slate-100", text: "text-slate-700", border: "border-slate-200" };
        }
    };

    const getStatusLabel = (status: string) => {
        switch (status) {
            case "PRESENT":
                return "◯ 출석";
            case "ABSENT":
                return "✕ 결석";
            case "EXCUSED":
            case "SICK":
                return "△ 공결";
            default:
                return status;
        }
    };

    return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            {/* Header */}
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2">
                        <CalendarIcon className="w-5 h-5 text-indigo-600" />
                        <h2 className="font-bold text-slate-800 text-lg">
                            일별 출결 달력 (출결 대시보드 · 잔여회차 연동)
                        </h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                        {canEdit
                            ? "날짜 칸을 클릭하면 출결 대시보드 및 좌측 잔여 회차에 즉시 함께 반영됩니다."
                            : "출결 대시보드 및 잔여 회차와 실시간 연동된 월별 출결 기록입니다."}
                    </p>
                </div>

                <div className="flex items-center space-x-2 bg-white border border-slate-300 rounded-lg p-1 shadow-xs self-start sm:self-auto">
                    <button
                        type="button"
                        onClick={handlePrevMonth}
                        className="p-1.5 hover:bg-slate-100 rounded text-slate-600 transition-colors"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="text-sm font-bold text-slate-800 px-3 select-none min-w-[105px] text-center">
                        {format(currentMonth, "yyyy년 MM월")}
                    </div>
                    <button
                        type="button"
                        onClick={handleNextMonth}
                        className="p-1.5 hover:bg-slate-100 rounded text-slate-600 transition-colors"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </div>
            </div>

            <div className="p-4 sm:p-5 space-y-3">
                {/* 과목별 시작일 · 잔여회차 요약 & 체크 대상 과목 선택 */}
                {enrollments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-xs font-bold text-slate-600 mr-1">
                            {canEdit && enrollments.length > 1 ? "체크할 과목 선택:" : "수강 과목:"}
                        </span>
                        {enrollments.map((enr) => {
                            const isSelected = selectedEnrollmentId === enr.id;
                            return (
                                <button
                                    key={enr.id}
                                    type="button"
                                    onClick={() => setSelectedEnrollmentId(enr.id)}
                                    className={`inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                                        isSelected
                                            ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                                    }`}
                                >
                                    <span>{enr.subjectName}</span>
                                    <span
                                        className={`text-[11px] ${
                                            isSelected ? "text-indigo-200" : "text-slate-400"
                                        }`}
                                    >
                                        ({enr.instructorName})
                                    </span>
                                    {enr.startDate && (
                                        <span
                                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                                isSelected
                                                    ? "bg-indigo-700 text-indigo-100"
                                                    : "bg-slate-100 text-slate-600"
                                            }`}
                                        >
                                            시작 {enr.startDate}
                                        </span>
                                    )}
                                    <span
                                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                                            enr.remainingSessions >= 2
                                                ? "bg-emerald-100 text-emerald-800"
                                                : enr.remainingSessions === 1
                                                ? "bg-amber-100 text-amber-800"
                                                : "bg-red-100 text-red-700"
                                        }`}
                                    >
                                        잔여 {enr.remainingSessions}회
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* 클릭 도구 및 범례 */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    {canEdit && enrollments.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-600 mr-0.5">
                                클릭 도구:
                            </span>
                            {(
                                [
                                    { id: "CYCLE", label: "순환" },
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
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border transition-colors ${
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
                        <div />
                    )}

                    <div className="flex items-center justify-end gap-3 text-xs font-medium text-slate-600">
                        <div className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>출석
                        </div>
                        <div className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-full bg-red-400"></span>결석
                        </div>
                        <div className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>공결
                        </div>
                    </div>
                </div>

                {/* Calendar Grid */}
                <div className="grid grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                    {["일", "월", "화", "수", "목", "금", "토"].map((day, i) => (
                        <div
                            key={day}
                            className={`bg-slate-50 text-center py-2 text-xs font-semibold ${
                                i === 0
                                    ? "text-red-500"
                                    : i === 6
                                    ? "text-blue-500"
                                    : "text-slate-600"
                            }`}
                        >
                            {day}
                        </div>
                    ))}

                    {allDays.map((date, i) => {
                        if (!date) {
                            return (
                                <div
                                    key={`blank-${i}`}
                                    className="bg-slate-50/50 min-h-[90px] p-2"
                                />
                            );
                        }

                        const cellYmd = format(date, "yyyy-MM-dd");
                        const dayAttendances = attendances.filter(
                            (att) => toYmd(att.date) === cellYmd
                        );
                        const isToday = isSameDay(date, new Date());
                        const isWeekend = getDay(date) === 0 || getDay(date) === 6;
                        const isSavingCell = savingKey === `${selectedEnrollmentId}|${cellYmd}`;
                        const matchingStarts = enrollments.filter(
                            (e) => e.startDate === cellYmd
                        );

                        return (
                            <div
                                key={cellYmd}
                                onClick={() => handleDayCellClick(cellYmd)}
                                title={
                                    canEdit && selectedEnrollmentId
                                        ? `${cellYmd} 클릭하여 출결 체크/변경`
                                        : cellYmd
                                }
                                className={`bg-white min-h-[90px] p-1.5 sm:p-2 flex flex-col transition-colors relative select-none ${
                                    canEdit && selectedEnrollmentId
                                        ? "cursor-pointer hover:bg-blue-50/60"
                                        : "hover:bg-slate-50"
                                } ${isWeekend ? "bg-slate-50/20" : ""} ${
                                    matchingStarts.length > 0 ? "ring-1 ring-inset ring-indigo-300 bg-indigo-50/20" : ""
                                } ${isSavingCell ? "opacity-50" : ""}`}
                            >
                                <div className="flex justify-between items-start gap-1">
                                    <span
                                        className={`text-xs sm:text-sm font-semibold w-6 h-6 flex items-center justify-center rounded-full shrink-0 ${
                                            isToday
                                                ? "bg-indigo-600 text-white shadow-xs"
                                                : getDay(date) === 0
                                                ? "text-red-500"
                                                : getDay(date) === 6
                                                ? "text-blue-500"
                                                : "text-slate-700"
                                        }`}
                                    >
                                        {format(date, "d")}
                                    </span>

                                    {matchingStarts.length > 0 && (
                                        <span
                                            className="px-1 py-0.5 rounded text-[9px] font-extrabold bg-indigo-600 text-white leading-none truncate"
                                            title={matchingStarts
                                                .map((m) => `${m.subjectName} 강의 시작일`)
                                                .join(", ")}
                                        >
                                            시작일
                                        </span>
                                    )}
                                </div>

                                <div className="mt-1 flex-1 flex flex-col gap-1 overflow-y-auto custom-scrollbar">
                                    {loading
                                        ? null
                                        : dayAttendances.map((att) => {
                                              const style = getStatusStyle(att.status);
                                              return (
                                                  <div
                                                      key={att.id}
                                                      className={`text-[10px] leading-tight px-1.5 py-1 rounded border ${style.bg} ${style.border} ${style.text} flex flex-col gap-0.5`}
                                                  >
                                                      <div className="font-bold whitespace-nowrap overflow-hidden text-ellipsis">
                                                          {att.enrollment.subjectName}
                                                      </div>
                                                      <div className="text-[9px] opacity-90 flex justify-between items-center gap-1">
                                                          <span className="truncate">
                                                              {att.enrollment.instructor?.name || ""}
                                                          </span>
                                                          <span className="font-bold shrink-0">
                                                              {getStatusLabel(att.status)}
                                                          </span>
                                                      </div>
                                                  </div>
                                              );
                                          })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
