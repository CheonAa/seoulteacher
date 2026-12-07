"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
    Bus,
    Settings2,
    UploadCloud,
    Loader2,
    CheckCircle2,
    Printer,
    Upload,
    Plus,
    Edit2,
    Trash2,
    X,
    Save,
    AlertCircle
} from "lucide-react";
import clsx from "clsx";
import {
    getRoundByTime,
    getRoundLabels,
    groupShuttleStops,
    TARGET_ROUNDS,
    VEHICLE_PHONES
} from "@/lib/shuttleUtils";
import { useMenuPermission } from "@/lib/MenuPermissionContext";
import ManualHelpButton from "@/components/manual/ManualHelpButton";

type ScheduleItem = {
    id: string;
    vehicleName: string;
    dayOfWeek: string;
    roundIndex: number;
    runType: "PICKUP" | "DROPOFF";
    time: string;
    locationName: string;
    students: string | null;
    instructorId: string | null;
    color: string | null;
    instructor: {
        name: string;
        color: string | null;
    } | null;
};

type InstructorOption = {
    id: string;
    name: string;
    color: string | null;
};

const DAYS_MAP = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DAY_TABS = [
    { code: "MON", short: "월", full: "월요일", jsDay: 1 },
    { code: "TUE", short: "화", full: "화요일", jsDay: 2 },
    { code: "WED", short: "수", full: "수요일", jsDay: 3 },
    { code: "THU", short: "목", full: "목요일", jsDay: 4 },
    { code: "FRI", short: "금", full: "금요일", jsDay: 5 },
    { code: "SAT", short: "토", full: "토요일", jsDay: 6 },
    { code: "SUN", short: "일", full: "일요일", jsDay: 0 }
];
const KOR_DAYS: Record<string, string> = {
    MON: "월요일",
    TUE: "화요일",
    WED: "수요일",
    THU: "목요일",
    FRI: "금요일",
    SAT: "토요일",
    SUN: "일요일"
};

const VEHICLES = ["1호 차량", "3호 차량", "5호 차량", "기타 차량"];

// 서울학원 원본 엑셀 색상 팔레트 우선 포함
const SHUTTLE_COLOR_PALETTE = [
    { hex: "#E2F0D9", label: "연두" },
    { hex: "#FFD966", label: "노랑" },
    { hex: "#8FAADC", label: "파랑" },
    { hex: "#E78DCB", label: "핑크" },
    { hex: "#B4C7E7", label: "하늘" },
    { hex: "#FBE5D6", label: "살구" },
    { hex: "#E2E8F0", label: "기본" },
    { hex: "#FECACA", label: "연빨강" },
    { hex: "#E9D5FF", label: "연보라" },
    { hex: "#A7F3D0", label: "민트" }
];

export default function ShuttlesViewerPage() {
    const { data: session } = useSession();
    const { canEdit } = useMenuPermission();
    const role = session?.user?.role || "";
    const canManage = Boolean(
        session && (role === "OWNER" || role === "ADMIN" || canEdit("shuttles")) && canEdit("shuttles")
    );

    const today = new Date();
    const tzOffset = today.getTimezoneOffset() * 60000;
    const localISOTime = new Date(today.getTime() - tzOffset).toISOString().split("T")[0];
    const [selectedDate, setSelectedDate] = useState(localISOTime);

    const getDerivedDay = (dateStr: string) => {
        const [y, m, d] = dateStr.split("-").map(Number);
        if (!y || !m || !d) return "TUE";
        const dt = new Date(y, m - 1, d);
        if (Number.isNaN(dt.getTime())) return "TUE";
        return DAYS_MAP[dt.getDay()];
    };
    const selectedDay = getDerivedDay(selectedDate);

    const handleDayTabClick = (targetJsDay: number) => {
        const [y, m, d] = selectedDate.split("-").map(Number);
        const base = y && m && d ? new Date(y, m - 1, d) : new Date();
        const curJsDay = base.getDay();
        // 월(1)~일(0) 같은 주 기준 날짜 이동
        const normCur = curJsDay === 0 ? 7 : curJsDay;
        const normTarget = targetJsDay === 0 ? 7 : targetJsDay;
        const next = new Date(base);
        next.setDate(base.getDate() + (normTarget - normCur));
        const ny = next.getFullYear();
        const nm = String(next.getMonth() + 1).padStart(2, "0");
        const nd = String(next.getDate()).padStart(2, "0");
        setSelectedDate(`${ny}-${nm}-${nd}`);
    };

    const [selectedVehicle, setSelectedVehicle] = useState("1호 차량");
    const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
    const [instructors, setInstructors] = useState<InstructorOption[]>([]);
    const [loading, setLoading] = useState(true);

    // Excel Upload State
    const excelInputRef = useRef<HTMLInputElement>(null);
    const [uploadingExcel, setUploadingExcel] = useState(false);
    const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

    // Manual Stop Modal State (생성 및 수정 겸용)
    const [manualModal, setManualModal] = useState<{
        mode: "create" | "edit";
        id?: string;
        vehicleName: string;
        dayOfWeek: string;
        runType: "PICKUP" | "DROPOFF";
        time: string;
        locationName: string;
        students: string;
        instructorId: string;
        color: string;
    } | null>(null);
    const [savingManual, setSavingManual] = useState(false);

    // Map Image Upload State
    const [uploadingMap, setUploadingMap] = useState(false);
    const [uploadMapSuccess, setUploadMapSuccess] = useState(false);
    const [uploadMapError, setUploadMapError] = useState<string | null>(null);

    const fetchSchedules = async () => {
        setLoading(true);
        try {
            const res = await fetch(
                `/api/shuttles?dayOfWeek=${selectedDay}&vehicleName=${encodeURIComponent(selectedVehicle)}`
            );
            if (res.ok) {
                const data = await res.json();
                setSchedules(data);
            }
        } catch (error) {
            console.error("Failed to fetch schedules", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSchedules();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedDay, selectedVehicle]);

    useEffect(() => {
        if (!canManage) return;
        fetch("/api/admin/instructors")
            .then((r) => (r.ok ? r.json() : []))
            .then((data) => {
                if (Array.isArray(data)) setInstructors(data);
            })
            .catch(() => {});
    }, [canManage]);

    const roundLabels = useMemo(() => getRoundLabels(selectedDay), [selectedDay]);

    // 라운드별 그룹핑
    const roundGroups = useMemo(() => {
        const acc: Record<number, { pickUps: ScheduleItem[]; dropOffs: ScheduleItem[] }> = {};
        for (const curr of schedules) {
            const rIndex = getRoundByTime(curr.time, curr.runType, selectedDay, curr.roundIndex);
            if (!acc[rIndex]) {
                acc[rIndex] = { pickUps: [], dropOffs: [] };
            }
            if (curr.runType === "PICKUP") acc[rIndex].pickUps.push(curr);
            else acc[rIndex].dropOffs.push(curr);
        }
        for (const r of TARGET_ROUNDS) {
            if (acc[r]) {
                acc[r].pickUps.sort((a, b) => a.time.localeCompare(b.time));
                acc[r].dropOffs.sort((a, b) => a.time.localeCompare(b.time));
            }
        }
        return acc;
    }, [schedules, selectedDay]);

    // 자동완성용 기존 정류장 목록
    const knownLocations = useMemo(() => {
        const set = new Set<string>();
        schedules.forEach((s) => {
            if (s.locationName?.trim()) set.add(s.locationName.trim());
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
    }, [schedules]);

    const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (
            !confirm(
                `"${file.name}" 차량 시간표 파일을 자동 분석하여 현재 양식에 맞춰 반영하시겠습니까?\n(파일에 포함된 요일·차량 시간표가 최신 내용으로 갱신됩니다.)`
            )
        ) {
            e.target.value = "";
            return;
        }

        setUploadingExcel(true);
        setBanner(null);
        try {
            const fd = new FormData();
            fd.append("file", file);
            fd.append("replaceMode", "auto");

            const res = await fetch("/api/shuttles/upload", {
                method: "POST",
                body: fd
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "차량 시간표 파일 업로드에 실패했습니다.");
            }

            setBanner({
                type: "success",
                text: data.message || "차량 시간표 엑셀 파일이 분석되어 반영되었습니다."
            });
            await fetchSchedules();
        } catch (err: any) {
            setBanner({
                type: "error",
                text: err.message || "차량 시간표 엑셀 파일 분석 중 오류가 발생했습니다."
            });
        } finally {
            setUploadingExcel(false);
            if (excelInputRef.current) excelInputRef.current.value = "";
        }
    };

    const openCreateModal = (defaultRunType: "PICKUP" | "DROPOFF" = "PICKUP", roundIdx = 1) => {
        const rl = getRoundLabels(selectedDay)[roundIdx];
        const defaultTime =
            defaultRunType === "PICKUP" ? rl?.pickUp || "15:40" : rl?.dropOff || "17:35";
        setManualModal({
            mode: "create",
            vehicleName: selectedVehicle,
            dayOfWeek: selectedDay,
            runType: defaultRunType,
            time: defaultTime,
            locationName: "",
            students: "",
            instructorId: "",
            color: "#E2F0D9"
        });
    };

    const openEditModal = (item: ScheduleItem) => {
        setManualModal({
            mode: "edit",
            id: item.id,
            vehicleName: item.vehicleName,
            dayOfWeek: item.dayOfWeek,
            runType: item.runType,
            time: item.time,
            locationName: item.locationName,
            students: item.students || "",
            instructorId: item.instructorId || "",
            color: item.color || item.instructor?.color || "#E2E8F0"
        });
    };

    const handleSaveManual = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!manualModal) return;

        setSavingManual(true);
        setBanner(null);
        try {
            const isEdit = manualModal.mode === "edit" && manualModal.id;
            const url = isEdit ? `/api/shuttles/${manualModal.id}` : "/api/shuttles";
            const method = isEdit ? "PATCH" : "PUT";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    vehicleName: manualModal.vehicleName,
                    dayOfWeek: manualModal.dayOfWeek,
                    runType: manualModal.runType,
                    time: manualModal.time,
                    locationName: manualModal.locationName,
                    students: manualModal.students,
                    instructorId: manualModal.instructorId || null,
                    color: manualModal.color
                })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "일정 저장에 실패했습니다.");
            }

            const targetVeh = manualModal.vehicleName;
            const targetDayCode = manualModal.dayOfWeek;
            setManualModal(null);

            if (targetVeh !== selectedVehicle) {
                setSelectedVehicle(targetVeh);
            }
            if (targetDayCode !== selectedDay) {
                const tab = DAY_TABS.find((t) => t.code === targetDayCode);
                if (tab) handleDayTabClick(tab.jsDay);
            }
            await fetchSchedules();
            setBanner({
                type: "success",
                text: isEdit
                    ? "차량 운행 일정이 수정되었습니다."
                    : "새 차량 운행 일정이 수동으로 추가되었습니다."
            });
        } catch (err: any) {
            alert(err.message || "일정 저장 중 오류가 발생했습니다.");
        } finally {
            setSavingManual(false);
        }
    };

    const handleDeleteItem = async (item: ScheduleItem) => {
        const label = `${item.time} ${item.locationName}${item.students ? ` (${item.students})` : ""}`;
        if (!confirm(`[${label}] 운행 일정을 삭제하시겠습니까?`)) return;

        try {
            const res = await fetch(`/api/shuttles/${item.id}`, {
                method: "DELETE"
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "삭제 실패");
            }
            await fetchSchedules();
        } catch (err: any) {
            alert(err.message || "삭제 중 오류가 발생했습니다.");
        }
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            setUploadMapError("이미지 파일만 업로드 가능합니다.");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setUploadMapError("이미지 크기는 최대 5MB까지만 지원됩니다.");
            return;
        }

        setUploadingMap(true);
        setUploadMapError(null);
        setUploadMapSuccess(false);

        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = async () => {
            const base64String = reader.result as string;
            try {
                const res = await fetch("/api/settings", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ SHUTTLE_MAP_IMAGE: base64String })
                });
                if (!res.ok) throw new Error("업로드 실패");
                setUploadMapSuccess(true);
                setTimeout(() => setUploadMapSuccess(false), 3000);
            } catch (err: any) {
                setUploadMapError(err.message);
            } finally {
                setUploadingMap(false);
            }
        };
        reader.onerror = () => {
            setUploadMapError("파일을 읽는 도중 오류가 발생했습니다.");
            setUploadingMap(false);
        };
    };

    const phoneStr = VEHICLE_PHONES[selectedVehicle]
        ? ` / ${VEHICLE_PHONES[selectedVehicle]}`
        : "";

    return (
        <div className="max-w-7xl mx-auto space-y-6">
            {/* 상단 헤더 및 관리자·대표원장 액션 버튼 */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                        <Bus className="w-6 h-6 text-blue-600" />
                        차량 시간표 조회 · 관리
                        <ManualHelpButton sectionId="shuttles" label="도움말" />
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        요일별·호차별 등원(Pick-Up) 및 하원(Drop-Off) 운행 일정과 탑승 학생을 확인합니다.
                    </p>
                </div>

                {canManage && (
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            ref={excelInputRef}
                            type="file"
                            accept=".xlsx,.xls"
                            onChange={handleExcelUpload}
                            className="hidden"
                        />
                        <button
                            type="button"
                            disabled={uploadingExcel}
                            onClick={() => excelInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-md shadow-sm transition disabled:opacity-50"
                        >
                            {uploadingExcel ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Upload className="w-4 h-4" />
                            )}
                            {uploadingExcel ? "엑셀 분석 중..." : "시간표 엑셀 업로드"}
                        </button>

                        <button
                            type="button"
                            onClick={() => openCreateModal("PICKUP", 1)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-md shadow-sm transition"
                        >
                            <Plus className="w-4 h-4" />
                            수동 일정 추가
                        </button>

                        <Link
                            href="/admin/shuttles"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 text-white text-sm font-medium rounded-md hover:bg-slate-700 transition shadow-sm"
                        >
                            <Settings2 className="w-4 h-4" />
                            전체 일괄 편집
                        </Link>
                    </div>
                )}
            </div>

            {banner && (
                <div
                    className={clsx(
                        "p-4 rounded-lg border text-sm font-medium flex items-start justify-between gap-3",
                        banner.type === "success"
                            ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                            : "bg-red-50 border-red-300 text-red-800"
                    )}
                >
                    <div className="flex items-start gap-2">
                        {banner.type === "success" ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <span>{banner.text}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setBanner(null)}
                        className="text-slate-400 hover:text-slate-600"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* 필터 바: 호차 선택 + 요일 빠른 탭 + 날짜 선택 + A4 인쇄 */}
            <div className="bg-white p-4 shadow-sm border border-slate-200 rounded-lg space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2">
                        {VEHICLES.map((v) => (
                            <button
                                key={v}
                                type="button"
                                onClick={() => setSelectedVehicle(v)}
                                className={clsx(
                                    "px-4 py-2 text-sm font-semibold rounded-full transition-colors",
                                    selectedVehicle === v
                                        ? "bg-blue-600 text-white shadow-xs"
                                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                )}
                            >
                                {v}
                            </button>
                        ))}
                    </div>

                    {/* 요일 원클릭 탭 */}
                    <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                        {DAY_TABS.map((d) => (
                            <button
                                key={d.code}
                                type="button"
                                onClick={() => handleDayTabClick(d.jsDay)}
                                className={clsx(
                                    "px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-bold rounded-md transition-colors",
                                    selectedDay === d.code
                                        ? "bg-blue-600 text-white shadow-xs"
                                        : "text-slate-600 hover:bg-white hover:text-slate-900"
                                )}
                            >
                                {d.short}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700 text-sm whitespace-nowrap">
                            조회 일자:
                        </span>
                        <input
                            type="date"
                            name="datePicker"
                            value={selectedDate}
                            onChange={(e) => setSelectedDate(e.target.value)}
                            className="border border-slate-300 rounded px-3 py-1.5 text-sm bg-white text-black focus:ring-2 focus:ring-blue-500 focus:outline-none shadow-xs"
                        />
                    </div>

                    <Link
                        href={`/shuttles/print?date=${selectedDate}`}
                        target="_blank"
                        className="inline-flex justify-center items-center px-4 py-2 bg-indigo-50 border border-indigo-200 text-indigo-700 text-sm font-bold rounded hover:bg-indigo-100 hover:text-indigo-800 transition shadow-xs"
                    >
                        <Printer className="w-4 h-4 mr-2" />
                        A4 가로 인쇄형 보기 ({KOR_DAYS[selectedDay]})
                    </Link>
                </div>
            </div>

            {/* 시간표 본문 */}
            <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex flex-col sm:flex-row justify-between items-center text-center sm:text-left gap-2">
                    <h2 className="text-xl font-bold text-blue-900">
                        {selectedVehicle}
                        {selectedVehicle !== "기타 차량" && ` / Xe số ${selectedVehicle.charAt(0)}`}
                        <span className="text-sm font-semibold text-slate-500">{phoneStr}</span>
                    </h2>
                    <div className="text-slate-600 font-medium">
                        <span className="text-lg text-slate-800 mr-2">{selectedDate}</span>
                        <span className="bg-slate-200 px-2.5 py-1 rounded text-sm text-slate-700 font-bold">
                            {KOR_DAYS[selectedDay]} / {selectedDay}
                        </span>
                    </div>
                </div>

                {loading ? (
                    <div className="p-12 text-center text-slate-500">시간표를 불러오는 중...</div>
                ) : (
                    <div className="p-0">
                        <div className="hidden md:grid grid-cols-2 bg-slate-100 border-b border-slate-300">
                            <div className="p-3 text-center font-bold text-slate-700 border-r border-slate-300">
                                등원 (Pick-Up)
                            </div>
                            <div className="p-3 text-center font-bold text-slate-700">
                                하원 (Drop-Off)
                            </div>
                        </div>

                        {TARGET_ROUNDS.map((roundIdx, i) => {
                            const round = roundGroups[roundIdx] || { pickUps: [], dropOffs: [] };
                            const label = roundLabels[roundIdx] || { pickUp: "", dropOff: "" };
                            const groupedPickups = groupShuttleStops(round.pickUps);
                            const groupedDropoffs = groupShuttleStops(round.dropOffs);

                            return (
                                <div
                                    key={roundIdx}
                                    className={clsx(
                                        "grid grid-cols-1 md:grid-cols-2 relative",
                                        i !== TARGET_ROUNDS.length - 1
                                            ? "border-b border-solid border-slate-300"
                                            : ""
                                    )}
                                >
                                    {/* Round Label Tag */}
                                    <div className="absolute left-1/2 -translate-x-1/2 top-4 bg-blue-100 text-blue-800 text-xs font-bold px-3 py-1 rounded-full z-10 hidden md:block border border-blue-200 shadow-xs">
                                        {roundIdx}라운드
                                    </div>

                                    {/* Pick Up Column */}
                                    <div className="p-5 sm:p-6 md:border-r border-slate-300 relative pt-12">
                                        <div className="absolute top-3.5 left-6 right-16 hidden md:flex items-center justify-between">
                                            <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded border border-blue-100">
                                                등원 ({label.pickUp}~)
                                            </span>
                                            {canManage && (
                                                <button
                                                    type="button"
                                                    onClick={() => openCreateModal("PICKUP", roundIdx)}
                                                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 px-2 py-0.5 rounded border border-blue-200 transition-colors"
                                                >
                                                    <Plus className="w-3 h-3" /> 등원 추가
                                                </button>
                                            )}
                                        </div>
                                        <div className="md:hidden flex items-center justify-between font-bold text-blue-700 mb-3 border-b border-slate-200 pb-2 bg-blue-50 px-3 py-1.5 rounded">
                                            <span>
                                                {roundIdx}라운드 등원 ({label.pickUp}~)
                                            </span>
                                            {canManage && (
                                                <button
                                                    type="button"
                                                    onClick={() => openCreateModal("PICKUP", roundIdx)}
                                                    className="inline-flex items-center gap-0.5 text-xs font-semibold bg-white text-blue-700 px-2 py-0.5 rounded border border-blue-200"
                                                >
                                                    <Plus className="w-3 h-3" /> 추가
                                                </button>
                                            )}
                                        </div>

                                        <div className="space-y-3.5">
                                            {groupedPickups.length === 0 ? (
                                                <div className="text-sm text-slate-400 italic py-2">
                                                    승차 일정 없음
                                                </div>
                                            ) : (
                                                groupedPickups.map((group) => (
                                                    <div
                                                        key={group.key}
                                                        className="group/row flex gap-3 items-start text-sm rounded-md px-1.5 py-1 hover:bg-slate-50 transition-colors"
                                                    >
                                                        <div className="w-12 font-bold text-slate-900 shrink-0 pt-0.5">
                                                            {group.time}
                                                        </div>
                                                        <div className="flex-1 font-medium text-slate-800 pt-0.5 break-words">
                                                            {group.locationName}
                                                        </div>
                                                        <div className="w-24 shrink-0 flex flex-col gap-1">
                                                            {group.students.map((st, sIdx) => (
                                                                <span
                                                                    key={`${st.name}-${sIdx}`}
                                                                    className="px-2 py-1 text-xs font-bold text-slate-900 rounded text-center border border-black/5"
                                                                    style={{ backgroundColor: st.color }}
                                                                >
                                                                    {st.name}
                                                                </span>
                                                            ))}
                                                        </div>
                                                        {canManage && (
                                                            <div className="flex flex-col gap-1 shrink-0 opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 transition-opacity">
                                                                {group.items.map((rawItem) => (
                                                                    <div
                                                                        key={rawItem.id}
                                                                        className="flex items-center gap-0.5"
                                                                    >
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => openEditModal(rawItem)}
                                                                            title={`수정 (${rawItem.students || rawItem.locationName})`}
                                                                            className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"
                                                                        >
                                                                            <Edit2 className="w-3.5 h-3.5" />
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleDeleteItem(rawItem)}
                                                                            title={`삭제 (${rawItem.students || rawItem.locationName})`}
                                                                            className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                                        >
                                                                            <Trash2 className="w-3.5 h-3.5" />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>

                                    {/* Drop Off Column */}
                                    <div className="p-5 sm:p-6 relative bg-slate-50/50 pt-12">
                                        <div className="absolute top-3.5 left-16 right-6 hidden md:flex items-center justify-between">
                                            <span className="text-xs font-bold text-orange-700 bg-orange-50 px-2.5 py-1 rounded border border-orange-100">
                                                하원 ({label.dropOff}~)
                                            </span>
                                            {canManage && (
                                                <button
                                                    type="button"
                                                    onClick={() => openCreateModal("DROPOFF", roundIdx)}
                                                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-orange-700 hover:bg-orange-50 px-2 py-0.5 rounded border border-orange-200 bg-white transition-colors"
                                                >
                                                    <Plus className="w-3 h-3" /> 하원 추가
                                                </button>
                                            )}
                                        </div>
                                        <div className="md:hidden flex items-center justify-between font-bold text-orange-700 mb-3 border-b border-slate-200 pb-2 mt-2 bg-orange-50 px-3 py-1.5 rounded">
                                            <span>
                                                {roundIdx}라운드 하원 ({label.dropOff}~)
                                            </span>
                                            {canManage && (
                                                <button
                                                    type="button"
                                                    onClick={() => openCreateModal("DROPOFF", roundIdx)}
                                                    className="inline-flex items-center gap-0.5 text-xs font-semibold bg-white text-orange-700 px-2 py-0.5 rounded border border-orange-200"
                                                >
                                                    <Plus className="w-3 h-3" /> 추가
                                                </button>
                                            )}
                                        </div>

                                        <div className="space-y-3.5">
                                            {groupedDropoffs.length === 0 ? (
                                                <div className="text-sm text-slate-400 italic py-2">
                                                    하차 일정 없음
                                                </div>
                                            ) : (
                                                groupedDropoffs.map((group) => (
                                                    <div
                                                        key={group.key}
                                                        className="group/row flex gap-3 items-start text-sm rounded-md px-1.5 py-1 hover:bg-white transition-colors"
                                                    >
                                                        <div className="w-12 font-bold text-slate-900 shrink-0 pt-0.5">
                                                            {group.time}
                                                        </div>
                                                        <div className="flex-1 font-medium text-slate-800 pt-0.5 break-words">
                                                            {group.locationName}
                                                        </div>
                                                        <div className="w-24 shrink-0 flex flex-col gap-1">
                                                            {group.students.map((st, sIdx) => (
                                                                <span
                                                                    key={`${st.name}-${sIdx}`}
                                                                    className="px-2 py-1 text-xs font-bold text-slate-900 rounded text-center border border-black/5"
                                                                    style={{ backgroundColor: st.color }}
                                                                >
                                                                    {st.name}
                                                                </span>
                                                            ))}
                                                        </div>
                                                        {canManage && (
                                                            <div className="flex flex-col gap-1 shrink-0 opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 transition-opacity">
                                                                {group.items.map((rawItem) => (
                                                                    <div
                                                                        key={rawItem.id}
                                                                        className="flex items-center gap-0.5"
                                                                    >
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => openEditModal(rawItem)}
                                                                            title={`수정 (${rawItem.students || rawItem.locationName})`}
                                                                            className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"
                                                                        >
                                                                            <Edit2 className="w-3.5 h-3.5" />
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleDeleteItem(rawItem)}
                                                                            title={`삭제 (${rawItem.students || rawItem.locationName})`}
                                                                            className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                                        >
                                                                            <Trash2 className="w-3.5 h-3.5" />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* 노선도 이미지 변경 (관리자 / 대표원장) */}
            {canManage && (
                <div className="bg-white p-6 shadow-sm border border-slate-200 rounded-lg mt-8 mb-8">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                        <div>
                            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                노선도 이미지 변경
                            </h3>
                            <p className="text-sm text-slate-500 mt-1">
                                메인 화면(랜딩 페이지)의 하단 차량 노선도 이미지를 최신으로 교체합니다. (최대 5MB)
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-4">
                        <div className="relative">
                            <input
                                type="file"
                                id="map-upload"
                                accept="image/*"
                                className="hidden"
                                onChange={handleImageUpload}
                                disabled={uploadingMap}
                            />
                            <label
                                htmlFor="map-upload"
                                className={clsx(
                                    "inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-md shadow-xs text-sm font-medium bg-white text-slate-700 hover:bg-slate-50 cursor-pointer transition",
                                    uploadingMap ? "opacity-50 cursor-not-allowed" : ""
                                )}
                            >
                                {uploadingMap ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        업로드 중...
                                    </>
                                ) : (
                                    <>
                                        <UploadCloud className="w-4 h-4 text-blue-600" />
                                        새 이미지 업로드
                                    </>
                                )}
                            </label>
                        </div>

                        {uploadMapSuccess && (
                            <span className="flex items-center text-sm font-medium text-green-600 bg-green-50 px-3 py-1.5 rounded-full">
                                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                                방금 업로드되었습니다! (메인 화면에서 확인 가능)
                            </span>
                        )}

                        {uploadMapError && (
                            <span className="text-sm text-red-600 font-medium">{uploadMapError}</span>
                        )}
                    </div>
                </div>
            )}

            {/* 수동 일정 추가 / 수정 모달 (관리자 · 대표원장 전용) */}
            {manualModal && canManage && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
                    <form
                        onSubmit={handleSaveManual}
                        className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-lg w-full overflow-hidden"
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
                            <div className="flex items-center gap-2">
                                <Bus className="w-4 h-4 text-blue-600" />
                                <h3 className="text-base font-bold text-slate-900">
                                    {manualModal.mode === "edit"
                                        ? "차량 운행 일정 수정"
                                        : "차량 운행 일정 수동 추가"}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setManualModal(null)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        차량 선택 *
                                    </label>
                                    <select
                                        value={manualModal.vehicleName}
                                        onChange={(e) =>
                                            setManualModal({
                                                ...manualModal,
                                                vehicleName: e.target.value
                                            })
                                        }
                                        className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black font-medium"
                                    >
                                        {VEHICLES.map((v) => (
                                            <option key={v} value={v}>
                                                {v}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        운행 요일 *
                                    </label>
                                    <select
                                        value={manualModal.dayOfWeek}
                                        onChange={(e) =>
                                            setManualModal({
                                                ...manualModal,
                                                dayOfWeek: e.target.value
                                            })
                                        }
                                        className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black font-medium"
                                    >
                                        {DAY_TABS.map((d) => (
                                            <option key={d.code} value={d.code}>
                                                {d.full} ({d.code})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        등원 / 하원 구분 *
                                    </label>
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setManualModal({ ...manualModal, runType: "PICKUP" })
                                            }
                                            className={clsx(
                                                "py-2 px-3 rounded-md text-xs font-bold border transition-colors",
                                                manualModal.runType === "PICKUP"
                                                    ? "bg-blue-600 text-white border-blue-600"
                                                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                                            )}
                                        >
                                            등원 (Pick-Up)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setManualModal({ ...manualModal, runType: "DROPOFF" })
                                            }
                                            className={clsx(
                                                "py-2 px-3 rounded-md text-xs font-bold border transition-colors",
                                                manualModal.runType === "DROPOFF"
                                                    ? "bg-orange-600 text-white border-orange-600"
                                                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                                            )}
                                        >
                                            하원 (Drop-Off)
                                        </button>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        운행 시간 *
                                    </label>
                                    <input
                                        type="time"
                                        required
                                        value={manualModal.time}
                                        onChange={(e) =>
                                            setManualModal({ ...manualModal, time: e.target.value })
                                        }
                                        className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black font-bold"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    정류장 / 장소명 *
                                </label>
                                <input
                                    type="text"
                                    required
                                    list="shuttle-locations-list"
                                    value={manualModal.locationName}
                                    onChange={(e) =>
                                        setManualModal({
                                            ...manualModal,
                                            locationName: e.target.value
                                        })
                                    }
                                    placeholder="예: Splendora, Keangnam, Golden Place 목향 식당 앞"
                                    className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black"
                                />
                                <datalist id="shuttle-locations-list">
                                    {knownLocations.map((loc) => (
                                        <option key={loc} value={loc} />
                                    ))}
                                </datalist>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    탑승 학생명 (여러 명은 쉼표로 구분)
                                </label>
                                <input
                                    type="text"
                                    value={manualModal.students}
                                    onChange={(e) =>
                                        setManualModal({ ...manualModal, students: e.target.value })
                                    }
                                    placeholder="예: 박소윤, 이송현 (정류장만 표시할 경우 비워둘 수 있음)"
                                    className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-semibold text-black"
                                    style={{ backgroundColor: manualModal.color || "#FFFFFF" }}
                                />
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="block text-xs font-semibold text-slate-700">
                                        학생 이름표 배경 색상 (강사 구분)
                                    </label>
                                    {instructors.length > 0 && (
                                        <select
                                            value={manualModal.instructorId}
                                            onChange={(e) => {
                                                const instId = e.target.value;
                                                const inst = instructors.find((i) => i.id === instId);
                                                setManualModal({
                                                    ...manualModal,
                                                    instructorId: instId,
                                                    color: inst?.color || manualModal.color
                                                });
                                            }}
                                            className="text-xs border border-slate-300 rounded px-2 py-1 bg-white text-black"
                                        >
                                            <option value="">강사 색상 직접 선택</option>
                                            {instructors.map((inst) => (
                                                <option key={inst.id} value={inst.id}>
                                                    {inst.name} 강사
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                    {SHUTTLE_COLOR_PALETTE.map((c) => (
                                        <button
                                            key={c.hex}
                                            type="button"
                                            onClick={() =>
                                                setManualModal({ ...manualModal, color: c.hex })
                                            }
                                            className={clsx(
                                                "px-2.5 py-1 rounded text-xs font-bold text-slate-800 border transition-all",
                                                manualModal.color?.toUpperCase() === c.hex
                                                    ? "ring-2 ring-blue-600 border-blue-600 scale-105"
                                                    : "border-slate-300 hover:border-slate-400"
                                            )}
                                            style={{ backgroundColor: c.hex }}
                                        >
                                            {c.label}
                                        </button>
                                    ))}
                                    <input
                                        type="color"
                                        value={manualModal.color || "#E2E8F0"}
                                        onChange={(e) =>
                                            setManualModal({ ...manualModal, color: e.target.value })
                                        }
                                        title="사용자 지정 색상"
                                        className="w-8 h-7 rounded border border-slate-300 cursor-pointer bg-white p-0.5"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setManualModal(null)}
                                className="px-3.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 bg-white hover:bg-slate-50"
                            >
                                취소
                            </button>
                            <button
                                type="submit"
                                disabled={savingManual}
                                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-md text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                            >
                                <Save className="w-3.5 h-3.5" />
                                {savingManual
                                    ? "저장 중..."
                                    : manualModal.mode === "edit"
                                      ? "수정 저장"
                                      : "일정 추가"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
