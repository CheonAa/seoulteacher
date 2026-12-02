"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Save, Users, Plus, X, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";

type EnrollmentDetails = {
    id: string;
    subjectName: string;
    student: { name: string };
    instructor: { name: string };
};

function toYmdString(initDate?: any): string {
    if (!initDate) return format(new Date(), "yyyy-MM-dd");
    if (typeof initDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(initDate)) {
        return initDate.slice(0, 10);
    }
    const d = new Date(initDate);
    if (isNaN(d.getTime())) return format(new Date(), "yyyy-MM-dd");
    return format(d, "yyyy-MM-dd");
}

export default function AttendanceForm({
    enrollments,
    initialData,
    isEdit = false
}: {
    enrollments: EnrollmentDetails[];
    initialData?: any;
    isEdit?: boolean;
}) {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const classes = useMemo(() => {
        const classMap = new Map<string, EnrollmentDetails[]>();

        const enrollmentsToDisplay =
            isEdit && initialData
                ? enrollments.filter((e) => e.id === initialData.enrollmentId)
                : enrollments;

        enrollmentsToDisplay.forEach((enr) => {
            const className = `${enr.subjectName} (강사: ${enr.instructor.name})`;
            if (!classMap.has(className)) {
                classMap.set(className, []);
            }
            classMap.get(className)!.push(enr);
        });
        return Array.from(classMap.entries()).map(([name, students]) => ({
            name,
            students
        }));
    }, [enrollments, isEdit, initialData]);

    // 하루 단위(YYYY-MM-DD) 날짜 배열 (시간 입력 없음)
    const [dates, setDates] = useState<string[]>([toYmdString(initialData?.date)]);

    const handleAddDate = () => {
        setDates([...dates, toYmdString()]);
    };

    const handleRemoveDate = (index: number) => {
        setDates(dates.filter((_, i) => i !== index));
    };

    const handleDateChange = (index: number, value: string) => {
        const newDates = [...dates];
        newDates[index] = value;
        setDates(newDates);
    };

    const [attendanceRecords, setAttendanceRecords] = useState<Record<string, string>>(
        initialData
            ? {
                  [initialData.enrollmentId]:
                      initialData.status === "SICK" ? "EXCUSED" : initialData.status
              }
            : {}
    );

    const handleBulkStatus = (className: string, status: string) => {
        const cls = classes.find((c) => c.name === className);
        if (cls) {
            setAttendanceRecords((prev) => {
                const next = { ...prev };
                cls.students.forEach((student) => {
                    if (status === "") {
                        delete next[student.id];
                    } else {
                        next[student.id] = status;
                    }
                });
                return next;
            });
        }
    };

    const handleRecordChange = (enrollmentId: string, status: string) => {
        setAttendanceRecords((prev) => {
            const next = { ...prev };
            if (status === "") {
                delete next[enrollmentId];
            } else {
                next[enrollmentId] = status;
            }
            return next;
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const recordsPayload = Object.entries(attendanceRecords)
            .filter(([_, status]) => status !== "")
            .map(([enrollmentId, status]) => ({ enrollmentId, status }));

        if (recordsPayload.length === 0) {
            setError("출결 상태를 체크한 학생이 없습니다. 최소 1명 이상의 출결을 선택해주세요.");
            return;
        }

        const uniqueDates = [...new Set(dates.map((d) => d.trim()).filter(Boolean))];
        if (uniqueDates.length === 0 || dates.some((d) => !d)) {
            setError("출결 날짜(일 단위)를 선택해주세요.");
            return;
        }

        setLoading(true);
        setError(null);

        try {
            if (isEdit && initialData?.id) {
                const res = await fetch(`/api/admin/attendance/${initialData.id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        enrollmentId: recordsPayload[0].enrollmentId,
                        status: recordsPayload[0].status,
                        date: uniqueDates[0]
                    })
                });
                if (!res.ok) {
                    const data = await res.json();
                    throw new Error(data.error || "저장에 실패했습니다.");
                }
            } else {
                for (const ymd of uniqueDates) {
                    const res = await fetch("/api/admin/attendance", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            date: ymd,
                            records: recordsPayload
                        })
                    });
                    if (!res.ok) {
                        const data = await res.json();
                        throw new Error(`(${ymd}) ${data.error || "저장에 실패했습니다."}`);
                    }
                }
            }

            router.push("/admin/attendance");
            router.refresh();
        } catch (err: any) {
            setError(err.message);
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-8">
            {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-md text-sm">
                    {error}
                </div>
            )}

            <div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-4">
                    <div>
                        <h3 className="text-lg font-semibold text-slate-900">
                            하루 단위 출결 일괄 체크
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            시간대 구분 없이 선택한 날짜(일 단위) 기준으로 학생별 1일 출결이 기록·반영됩니다.
                        </p>
                    </div>
                    {!isEdit && (
                        <button
                            type="button"
                            onClick={handleAddDate}
                            className="inline-flex items-center px-3 py-1.5 border border-blue-200 text-xs font-medium rounded text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors"
                        >
                            <Plus className="w-4 h-4 mr-1" />
                            날짜 추가
                        </button>
                    )}
                </div>

                <div className="space-y-3">
                    {dates.map((ymd, index) => (
                        <div
                            key={index}
                            className="flex items-end gap-3 max-w-sm"
                        >
                            <div className="flex-1">
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    출결 일자 {dates.length > 1 ? `#${index + 1}` : ""}{" "}
                                    <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="date"
                                    required
                                    value={ymd}
                                    onChange={(e) => handleDateChange(index, e.target.value)}
                                    className="block w-full bg-white text-black border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                                />
                            </div>
                            {dates.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() => handleRemoveDate(index)}
                                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                    title="날짜 삭제"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            )}
                        </div>
                    ))}
                    {!isEdit && (
                        <p className="text-xs text-slate-500">
                            날짜 추가 버튼을 눌러 여러 날짜의 출결을 한 번에 체크할 수 있으며, 같은 날짜에 기존 기록이 있으면 최신 선택 상태로 덮어씁니다.
                        </p>
                    )}
                </div>
            </div>

            <div className="space-y-8">
                {classes.length === 0 ? (
                    <p className="text-slate-500 text-sm">등록 가능한 수강생이 없습니다.</p>
                ) : (
                    classes.map((cls) => (
                        <div
                            key={cls.name}
                            className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm"
                        >
                            <div className="bg-slate-50 px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <h4 className="font-semibold text-slate-800 text-base flex items-center">
                                    <Users className="w-5 h-5 mr-2 text-blue-600" />
                                    {cls.name}{" "}
                                    <span className="ml-2 text-sm font-normal text-slate-500">
                                        ({cls.students.length}명)
                                    </span>
                                </h4>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleBulkStatus(cls.name, "PRESENT")}
                                        className="inline-flex items-center px-3 py-1.5 border border-emerald-200 text-xs font-semibold rounded text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-colors"
                                    >
                                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                        이 반 전원 출석
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleBulkStatus(cls.name, "")}
                                        className="inline-flex items-center px-2.5 py-1.5 border border-slate-200 text-xs font-medium rounded text-slate-600 bg-white hover:bg-slate-100 transition-colors"
                                    >
                                        선택 초기화
                                    </button>
                                </div>
                            </div>

                            <table className="min-w-full divide-y divide-slate-200">
                                <thead className="bg-white">
                                    <tr>
                                        <th
                                            scope="col"
                                            className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider w-5/12"
                                        >
                                            학생 이름 / 수강 과목
                                        </th>
                                        <th
                                            scope="col"
                                            className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider w-7/12"
                                        >
                                            하루 출결 체크
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="bg-white divide-y divide-slate-100">
                                    {cls.students.map((student) => {
                                        const selected = attendanceRecords[student.id] || "";
                                        return (
                                            <tr
                                                key={student.id}
                                                className="hover:bg-slate-50/50 transition-colors"
                                            >
                                                <td className="px-6 py-3.5 whitespace-nowrap">
                                                    <div className="flex flex-col">
                                                        <span className="text-sm font-semibold text-slate-900">
                                                            {student.student.name}
                                                        </span>
                                                        <span className="text-xs text-slate-500 mt-0.5">
                                                            {student.subjectName}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-3.5 whitespace-nowrap">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleRecordChange(
                                                                    student.id,
                                                                    selected === "PRESENT" ? "" : "PRESENT"
                                                                )
                                                            }
                                                            className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                                                                selected === "PRESENT"
                                                                    ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                                                                    : "bg-white text-slate-700 border-slate-300 hover:bg-emerald-50 hover:border-emerald-300"
                                                            }`}
                                                        >
                                                            ◯ 출석
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleRecordChange(
                                                                    student.id,
                                                                    selected === "ABSENT" ? "" : "ABSENT"
                                                                )
                                                            }
                                                            className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                                                                selected === "ABSENT"
                                                                    ? "bg-red-600 text-white border-red-600 shadow-sm"
                                                                    : "bg-white text-slate-700 border-slate-300 hover:bg-red-50 hover:border-red-300"
                                                            }`}
                                                        >
                                                            ❌ 결석
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleRecordChange(
                                                                    student.id,
                                                                    selected === "EXCUSED" ? "" : "EXCUSED"
                                                                )
                                                            }
                                                            className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                                                                selected === "EXCUSED"
                                                                    ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                                                                    : "bg-white text-slate-700 border-slate-300 hover:bg-amber-50 hover:border-amber-300"
                                                            }`}
                                                        >
                                                            △ 공결(병결)
                                                        </button>
                                                        {!isEdit && selected && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRecordChange(student.id, "")}
                                                                className="px-2 py-1.5 rounded-md text-xs text-slate-400 hover:text-slate-700"
                                                            >
                                                                해제
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ))
                )}
                {classes.length > 0 && (
                    <p className="text-xs text-slate-500 text-right mt-2">
                        ⚠ 미선택 학생은 해당 날짜 기록이 추가되지 않으며, 출석/공결 체크 시 월별 수강 회차에 자동 연동됩니다.
                    </p>
                )}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-6 border-t border-slate-200">
                <button
                    type="button"
                    onClick={() => router.back()}
                    className="px-4 py-2 border border-slate-300 shadow-sm text-sm font-medium rounded-md text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                >
                    취소
                </button>
                <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex justify-center items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors disabled:opacity-50"
                >
                    {loading ? (
                        <>저장 중...</>
                    ) : (
                        <>
                            <Save className="w-4 h-4 mr-2" />
                            {isEdit ? "변경사항 저장" : "출결 체크 저장"}
                        </>
                    )}
                </button>
            </div>
        </form>
    );
}
