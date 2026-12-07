"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Save, Plus, Trash2, ArrowLeft, Bus, Upload, Download, Loader2 } from "lucide-react";
import Link from "next/link";
import clsx from "clsx";
import * as xlsx from "xlsx";
import {
    getReadableTextColor,
    getRoundByTime,
    getRoundLabels,
    normalizeShuttleStudentKey,
    TARGET_ROUNDS
} from "@/lib/shuttleUtils";
import { useMenuPermission } from "@/lib/MenuPermissionContext";

type ScheduleItem = {
    id?: string;
    vehicleName: string;
    dayOfWeek: string;
    roundIndex: number;
    runType: "PICKUP" | "DROPOFF";
    time: string;
    locationName: string;
    students: string;
    instructorId: string | null;
    color: string;
};

const DAYS = [
    { value: "MON", label: "월 (MON)" },
    { value: "TUE", label: "화 (TUE)" },
    { value: "WED", label: "수 (WED)" },
    { value: "THU", label: "목 (THU)" },
    { value: "FRI", label: "금 (FRI)" },
    { value: "SAT", label: "토 (SAT)" },
    { value: "SUN", label: "일 (SUN)" }
];

const VEHICLES = ["1호 차량", "3호 차량", "5호 차량", "기타 차량"];

// 서울학원 원본 엑셀 색상 팔레트 우선 배치
const PRESET_COLORS = [
    "#E2F0D9",
    "#FFD966",
    "#8FAADC",
    "#E78DCB",
    "#B4C7E7",
    "#FBE5D6",
    "#E2E8F0",
    "#FECACA",
    "#FEF08A",
    "#BBF7D0",
    "#BFDBFE",
    "#E9D5FF",
    "#FBCFE8",
    "#A7F3D0"
];

export default function AdminShuttlePage() {
    const { canEdit } = useMenuPermission();
    const editable = canEdit("shuttles");
    const [selectedDay, setSelectedDay] = useState("MON");
    const [selectedVehicle, setSelectedVehicle] = useState("1호 차량");

    const [instructors, setInstructors] = useState<
        { id: string; name: string; color: string | null }[]
    >([]);
    const [studentColorMap, setStudentColorMap] = useState<
        Record<string, { instructorId: string; color: string }>
    >({});
    const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
    const [isDirty, setIsDirty] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(
        null
    );
    const fileInputRef = useRef<HTMLInputElement>(null);

    const fetchInstructors = async () => {
        try {
            const res = await fetch("/api/admin/instructors");
            if (res.ok) {
                const data = await res.json();
                setInstructors(data);
            }
        } catch (e) {
            console.error("Failed to load instructors", e);
        }
    };

    const fetchSchedules = async () => {
        setLoading(true);
        try {
            const res = await fetch(
                `/api/shuttles?dayOfWeek=${selectedDay}&vehicleName=${encodeURIComponent(selectedVehicle)}&withMeta=1`
            );
            if (res.ok) {
                const payload = await res.json();
                const list = Array.isArray(payload) ? payload : payload.schedules || [];
                if (!Array.isArray(payload) && payload.studentColorMap) {
                    setStudentColorMap(payload.studentColorMap);
                }
                const mapped = list.map(
                    (d: ScheduleItem & { instructor?: { color: string | null } }) => ({
                        ...d,
                        students: d.students || "",
                        color: d.instructor?.color || d.color || "#E2E8F0"
                    })
                );
                setSchedules(mapped);
                setIsDirty(false);
            }
        } catch (error) {
            console.error("Failed to fetch schedules", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchInstructors();
    }, []);

    useEffect(() => {
        fetchSchedules();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedDay, selectedVehicle]);

    const handleSwitchVehicle = (nextVehicle: string) => {
        if (nextVehicle === selectedVehicle) return;
        if (
            isDirty &&
            !confirm(
                "저장하지 않은 수동 입력 변경사항이 있습니다. 저장하지 않고 다른 차량으로 이동하시겠습니까?"
            )
        ) {
            return;
        }
        setMessage(null);
        setSelectedVehicle(nextVehicle);
    };

    const handleSwitchDay = (nextDay: string) => {
        if (nextDay === selectedDay) return;
        if (
            isDirty &&
            !confirm(
                "저장하지 않은 수동 입력 변경사항이 있습니다. 저장하지 않고 다른 요일로 이동하시겠습니까?"
            )
        ) {
            return;
        }
        setMessage(null);
        setSelectedDay(nextDay);
    };

    const handleSave = async () => {
        setSaving(true);
        setMessage(null);
        try {
            const cleanSchedules = schedules
                .filter(
                    (s: ScheduleItem) =>
                        s.time.trim() || s.locationName.trim() || s.students.trim()
                )
                .map((s: ScheduleItem) => ({
                    ...s,
                    roundIndex: getRoundByTime(
                        s.time,
                        s.runType,
                        selectedDay,
                        s.roundIndex || 1
                    ),
                    students: s.students.trim() || null
                }));

            const res = await fetch("/api/shuttles", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    dayOfWeek: selectedDay,
                    vehicleName: selectedVehicle,
                    schedules: cleanSchedules
                })
            });

            if (res.ok) {
                setMessage({
                    type: "success",
                    text: `${selectedVehicle} (${selectedDay}) 시간표가 성공적으로 저장되었습니다.`
                });
                await fetchSchedules();
            } else {
                const data = await res.json().catch(() => ({}));
                setMessage({ type: "error", text: data.error || "저장에 실패했습니다." });
            }
        } catch {
            setMessage({ type: "error", text: "저장 중 오류가 발생했습니다." });
        } finally {
            setSaving(false);
        }
    };

    const handleDownloadTemplate = () => {
        const templateData = [
            {
                요일: "MON",
                차량명: "1호 차량",
                회차: 1,
                구분: "PICKUP",
                시간: "15:40",
                장소: "KGS (06)",
                학생명: "임현준, 박준영",
                강사명: "",
                색상: "#FFD966"
            },
            {
                요일: "MON",
                차량명: "1호 차량",
                회차: 1,
                구분: "DROPOFF",
                시간: "17:35",
                장소: "InterContinental",
                학생명: "임주영",
                강사명: "",
                색상: "#E2F0D9"
            }
        ];

        const worksheet = xlsx.utils.json_to_sheet(templateData);
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, worksheet, "시간표 양식");

        worksheet["!cols"] = [
            { wch: 10 },
            { wch: 15 },
            { wch: 8 },
            { wch: 12 },
            { wch: 10 },
            { wch: 26 },
            { wch: 28 },
            { wch: 16 },
            { wch: 12 }
        ];

        xlsx.writeFile(workbook, "차량시간표_양식.xlsx");
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (
            !confirm(
                `"${file.name}" 엑셀 파일을 자동 분석하여 차량 시간표 양식에 맞춰 반영하시겠습니까?\n(서울학원 원본 다중 시트 시간표 및 표준 양식 모두 자동 인식됩니다.)`
            )
        ) {
            e.target.value = "";
            return;
        }

        setUploading(true);
        setMessage(null);

        try {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("replaceMode", "auto");

            const res = await fetch("/api/shuttles/upload", {
                method: "POST",
                body: formData
            });

            const data = await res.json();

            if (res.ok) {
                setMessage({ type: "success", text: data.message || "업로드 성공" });
                await fetchSchedules();
            } else {
                setMessage({ type: "error", text: data.error || "업로드 실패" });
            }
        } catch {
            setMessage({ type: "error", text: "파일 업로드 중 오류가 발생했습니다." });
        } finally {
            setUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    };

    const roundLabels = useMemo(() => getRoundLabels(selectedDay), [selectedDay]);

    const addStop = (roundIdx: number, type: "PICKUP" | "DROPOFF") => {
        const labelStr = roundLabels[roundIdx];
        const defaultTime =
            type === "PICKUP" ? labelStr?.pickUp || "" : labelStr?.dropOff || "";

        setSchedules((prev: ScheduleItem[]) => [
            ...prev,
            {
                vehicleName: selectedVehicle,
                dayOfWeek: selectedDay,
                roundIndex: roundIdx,
                runType: type,
                time: defaultTime,
                locationName: "",
                students: "",
                instructorId: null,
                color: "#E2F0D9"
            }
        ]);
        setIsDirty(true);
    };

    const removeStop = (idx: number) => {
        setSchedules((prev: ScheduleItem[]) =>
            prev.filter((_: ScheduleItem, i: number) => i !== idx)
        );
        setIsDirty(true);
    };

    const updateStop = (idx: number, field: keyof ScheduleItem, value: string | null) => {
        setSchedules((prev: ScheduleItem[]) => {
            const next = [...prev];
            const updated: ScheduleItem = { ...next[idx], [field]: value } as ScheduleItem;

            if (field === "time" && typeof value === "string" && value.trim()) {
                updated.roundIndex = getRoundByTime(
                    value,
                    updated.runType,
                    selectedDay,
                    updated.roundIndex
                );
            }

            if (field === "students" && typeof value === "string" && !updated.instructorId) {
                const firstName = value.split(",")[0]?.trim() || "";
                const matched =
                    studentColorMap[normalizeShuttleStudentKey(firstName)] ||
                    studentColorMap[normalizeShuttleStudentKey(firstName.replace(/\s*\d+$/, ""))];
                if (matched) {
                    updated.instructorId = matched.instructorId;
                    updated.color = matched.color;
                }
            }

            if (field === "instructorId" && value) {
                const inst = instructors.find((i) => i.id === value);
                if (inst && inst.color) {
                    updated.color = inst.color;
                }
            }

            updated.vehicleName = selectedVehicle;
            updated.dayOfWeek = selectedDay;
            next[idx] = updated;
            return next;
        });
        setIsDirty(true);
    };

    const roundGroups = useMemo(() => {
        const acc: Record<
            number,
            {
                pickUps: { item: ScheduleItem; globalIdx: number }[];
                dropOffs: { item: ScheduleItem; globalIdx: number }[];
            }
        > = {};

        schedules.forEach((curr, globalIdx) => {
            const rIndex = curr.time.trim()
                ? getRoundByTime(curr.time, curr.runType, selectedDay, curr.roundIndex)
                : curr.roundIndex || 1;
            if (!acc[rIndex]) {
                acc[rIndex] = { pickUps: [], dropOffs: [] };
            }
            if (curr.runType === "PICKUP") acc[rIndex].pickUps.push({ item: curr, globalIdx });
            else acc[rIndex].dropOffs.push({ item: curr, globalIdx });
        });

        TARGET_ROUNDS.forEach((r) => {
            if (acc[r]) {
                acc[r].pickUps.sort((a, b) => a.item.time.localeCompare(b.item.time));
                acc[r].dropOffs.sort((a, b) => a.item.time.localeCompare(b.item.time));
            }
        });
        return acc;
    }, [schedules, selectedDay]);

    const renderStopInputs = (
        runType: "PICKUP" | "DROPOFF",
        stops: { item: ScheduleItem; globalIdx: number }[],
        roundIdx: number
    ) => (
        <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3">
                <h4 className="font-semibold text-slate-700">
                    {runType === "PICKUP" ? "승차 (Pick-Up)" : "하차 (Drop-Off)"}
                </h4>
                {editable && (
                    <button
                        type="button"
                        onClick={() => addStop(roundIdx, runType)}
                        className="text-xs font-semibold bg-white text-blue-700 hover:bg-blue-50 px-2.5 py-1 rounded border border-blue-200 flex items-center gap-1 shadow-2xs"
                    >
                        <Plus className="w-3 h-3" /> 정류장 추가
                    </button>
                )}
            </div>

            {stops.length === 0 ? (
                <div className="text-sm text-slate-400 italic">등록된 일정이 없습니다.</div>
            ) : (
                stops.map(({ item, globalIdx }) => (
                    <div
                        key={globalIdx}
                        className="bg-white border text-sm border-slate-200 rounded-lg p-3 shadow-2xs flex flex-col gap-2 relative group hover:border-blue-300 transition-colors"
                    >
                        {editable && (
                            <button
                                type="button"
                                onClick={() => removeStop(globalIdx)}
                                className="absolute -top-2 -right-2 bg-red-100 text-red-600 p-1 rounded-full opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow-xs"
                                title="이 항목 삭제"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                            </button>
                        )}

                        <div className="flex gap-2">
                            <input
                                type="time"
                                disabled={!editable}
                                value={item.time}
                                onChange={(e) => updateStop(globalIdx, "time", e.target.value)}
                                className="w-28 border border-slate-300 rounded px-2 py-1.5 bg-white text-black font-semibold focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                            <input
                                type="text"
                                disabled={!editable}
                                placeholder="정류장 / 장소 (예: Royal City R5)"
                                value={item.locationName}
                                onChange={(e) =>
                                    updateStop(globalIdx, "locationName", e.target.value)
                                }
                                className="flex-1 border border-slate-300 rounded px-2.5 py-1.5 bg-white text-black focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                        </div>

                        <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                            <input
                                type="text"
                                disabled={!editable}
                                placeholder="탑승 학생명 (예: 진소율, 윤재희)"
                                value={item.students}
                                onChange={(e) => updateStop(globalIdx, "students", e.target.value)}
                                className="flex-1 min-w-[140px] border border-slate-300 rounded px-2.5 py-1.5 font-semibold focus:ring-1 focus:ring-blue-500 outline-none placeholder:opacity-75"
                                style={{
                                    backgroundColor: item.color,
                                    color: getReadableTextColor(item.color)
                                }}
                            />

                            {editable && (
                                <>
                                    <select
                                        value={item.instructorId || ""}
                                        onChange={(e) =>
                                            updateStop(
                                                globalIdx,
                                                "instructorId",
                                                e.target.value || null
                                            )
                                        }
                                        className="w-28 border border-slate-300 rounded px-1.5 py-1.5 text-xs bg-white text-black"
                                    >
                                        <option value="">강사 색상</option>
                                        {instructors.map((inst) => (
                                            <option key={inst.id} value={inst.id}>
                                                {inst.name}
                                            </option>
                                        ))}
                                    </select>

                                    <div className="relative group/picker cursor-pointer">
                                        <div
                                            className="w-7 h-7 rounded border border-slate-400"
                                            style={{ backgroundColor: item.color }}
                                            title="배경색 변경"
                                        />
                                        <div className="absolute right-0 bottom-full mb-1 hidden group-hover/picker:grid grid-cols-5 gap-1 bg-white border border-slate-200 shadow-xl rounded p-2 z-20 w-44">
                                            {PRESET_COLORS.map((color) => (
                                                <div
                                                    key={color}
                                                    className="w-6 h-6 rounded cursor-pointer border border-slate-300 hover:scale-110 transition-transform"
                                                    style={{ backgroundColor: color }}
                                                    onClick={() =>
                                                        updateStop(globalIdx, "color", color)
                                                    }
                                                />
                                            ))}
                                            <input
                                                type="color"
                                                value={item.color}
                                                onChange={(e) =>
                                                    updateStop(globalIdx, "color", e.target.value)
                                                }
                                                className="col-span-5 w-full h-6 mt-1 cursor-pointer bg-white"
                                            />
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                ))
            )}
        </div>
    );

    return (
        <div className="max-w-7xl mx-auto space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <Link
                            href="/shuttles"
                            className="text-slate-500 hover:text-slate-900 p-1.5 bg-slate-100 rounded-full hover:bg-slate-200 transition"
                        >
                            <ArrowLeft className="w-4 h-4" />
                        </Link>
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                            <Bus className="w-6 h-6 text-indigo-600" />
                            차량 시간표 일괄 편집 · 엑셀 반영
                        </h1>
                    </div>
                    <p className="text-sm text-slate-500 ml-9">
                        서울학원 원본 차량 시간표 엑셀을 업로드해 자동 구성하거나, 관리자·대표원장이 라운드별 운행 일정을 수동으로 입력·저장합니다.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {editable ? (
                        <>
                            <button
                                type="button"
                                onClick={handleDownloadTemplate}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition shadow-2xs"
                            >
                                <Download className="w-4 h-4 text-slate-500" />
                                기본 양식 다운로드
                            </button>

                            <input
                                type="file"
                                accept=".xlsx,.xls"
                                className="hidden"
                                ref={fileInputRef}
                                onChange={handleFileUpload}
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={uploading}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-xs disabled:opacity-50"
                            >
                                {uploading ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <Upload className="w-4 h-4" />
                                )}
                                {uploading ? "엑셀 분석 중..." : "시간표 엑셀 업로드"}
                            </button>

                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving}
                                className={clsx(
                                    "inline-flex items-center px-5 py-2 text-xs sm:text-sm font-bold rounded-md text-white transition disabled:opacity-50 shadow-xs",
                                    isDirty
                                        ? "bg-indigo-600 hover:bg-indigo-700 ring-2 ring-indigo-300"
                                        : "bg-indigo-600 hover:bg-indigo-700"
                                )}
                            >
                                <Save className="w-4 h-4 mr-1.5" />
                                {saving ? "저장 중..." : "현재 탭 변경사항 저장"}
                            </button>
                        </>
                    ) : (
                        <span className="text-xs font-semibold px-3 py-1.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200">
                            차량 시간표 보기 전용 상태입니다.
                        </span>
                    )}
                </div>
            </div>

            {message && (
                <div
                    className={clsx(
                        "p-4 rounded-lg border text-sm font-medium",
                        message.type === "success"
                            ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                            : "bg-red-50 border-red-300 text-red-800"
                    )}
                >
                    {message.text}
                </div>
            )}

            {/* 호차 및 요일 선택 바 */}
            <div className="bg-white p-4 shadow-xs border border-slate-200 rounded-lg flex flex-col md:flex-row justify-between items-center gap-4">
                <div className="flex flex-wrap gap-2 w-full md:w-auto">
                    {VEHICLES.map((v) => (
                        <button
                            key={v}
                            type="button"
                            onClick={() => handleSwitchVehicle(v)}
                            className={clsx(
                                "px-4 py-2 text-sm font-semibold rounded-full transition-colors flex-1 md:flex-none",
                                selectedVehicle === v
                                    ? "bg-indigo-600 text-white"
                                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            )}
                        >
                            {v}
                        </button>
                    ))}
                </div>

                <div className="flex overflow-x-auto pb-2 -mx-2 px-2 sm:pb-0 sm:mx-0 sm:px-0 w-full md:w-auto">
                    <div className="flex space-x-1 sm:space-x-2 w-full">
                        {DAYS.map((d) => (
                            <button
                                key={d.value}
                                type="button"
                                onClick={() => handleSwitchDay(d.value)}
                                className={clsx(
                                    "px-3.5 py-2 text-sm font-semibold rounded-md whitespace-nowrap transition-colors border flex-1 md:flex-none",
                                    selectedDay === d.value
                                        ? "bg-indigo-50 text-indigo-700 border-indigo-300"
                                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                )}
                            >
                                {d.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* 라운드별 수동 편집 영역 */}
            {loading ? (
                <div className="p-12 text-center text-slate-500 bg-white rounded-lg border border-slate-200 shadow-xs">
                    데이터를 불러오는 중입니다...
                </div>
            ) : (
                <div className="space-y-6">
                    {TARGET_ROUNDS.map((roundIdx) => {
                        const round = roundGroups[roundIdx] || { pickUps: [], dropOffs: [] };
                        const labelInfo = roundLabels[roundIdx];

                        return (
                            <div
                                key={roundIdx}
                                className="bg-slate-50 shadow-xs border border-slate-200 rounded-lg overflow-hidden"
                            >
                                <div className="bg-slate-200 text-slate-800 px-4 py-3 flex justify-between items-center border-b border-slate-300">
                                    <h3 className="font-bold text-base flex items-center gap-2">
                                        <span className="bg-slate-800 text-white w-6 h-6 rounded-full inline-flex items-center justify-center text-xs shadow-2xs">
                                            {roundIdx}
                                        </span>
                                        {roundIdx}라운드{" "}
                                        <span className="text-sm font-medium text-slate-600 block sm:inline mt-1 sm:mt-0 ml-1">
                                            (등원 {labelInfo?.pickUp}~ / 하원 {labelInfo?.dropOff}~)
                                        </span>
                                    </h3>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 relative">
                                    <div className="p-4 bg-white/60">
                                        {renderStopInputs("PICKUP", round.pickUps, roundIdx)}
                                    </div>
                                    <div className="p-4 bg-slate-100/50">
                                        {renderStopInputs("DROPOFF", round.dropOffs, roundIdx)}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
