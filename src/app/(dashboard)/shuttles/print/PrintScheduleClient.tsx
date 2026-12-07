"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import { ArrowLeft, Bus, FileText, Layers, Printer } from "lucide-react";
import {
    getReadableTextColor,
    getRoundByTime,
    getRoundLabels,
    groupShuttleStops,
    TARGET_ROUNDS,
    VEHICLE_PHONES
} from "@/lib/shuttleUtils";

type ScheduleItem = {
    id: string;
    vehicleName: string;
    dayOfWeek: string;
    roundIndex: number;
    runType: "PICKUP" | "DROPOFF";
    time: string;
    locationName: string;
    students: string | null;
    instructorId?: string | null;
    color: string | null;
    instructor: {
        name: string;
        color: string | null;
    } | null;
};

type InstructorMeta = {
    id: string;
    name: string;
    color: string;
};

type StudentColorEntry = {
    instructorId: string;
    instructorName: string;
    color: string;
    allInstructorIds: string[];
};

type PrintMode =
    | "day_landscape"
    | "vehicle_portrait"
    | "all_vehicles_portrait"
    | "all_days_landscape"
    | "all_days_vehicle_portrait";

const DAYS_MAP = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const DAY_BUTTONS: { code: string; short: string; fullKor: string; jsDay: number }[] = [
    { code: "MON", short: "월", fullKor: "월요일", jsDay: 1 },
    { code: "TUE", short: "화", fullKor: "화요일", jsDay: 2 },
    { code: "WED", short: "수", fullKor: "수요일", jsDay: 3 },
    { code: "THU", short: "목", fullKor: "목요일", jsDay: 4 },
    { code: "FRI", short: "금", fullKor: "금요일", jsDay: 5 },
    { code: "SAT", short: "토", fullKor: "토요일", jsDay: 6 },
    { code: "SUN", short: "일", fullKor: "일요일", jsDay: 0 }
];

const KOR_DAYS: Record<string, string> = {
    MON: "월",
    TUE: "화",
    WED: "수",
    THU: "목",
    FRI: "금",
    SAT: "토",
    SUN: "일"
};

const FULL_KOR_DAYS: Record<string, string> = {
    MON: "월요일",
    TUE: "화요일",
    WED: "수요일",
    THU: "목요일",
    FRI: "금요일",
    SAT: "토요일",
    SUN: "일요일"
};

const MAIN_VEHICLES = ["1호 차량", "3호 차량", "5호 차량"];
const ALL_VEHICLE_OPTIONS = ["1호 차량", "3호 차량", "5호 차량", "기타 차량"];
const BASE_ACTIVE_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];

function parseValidMode(raw: string | null): PrintMode {
    if (
        raw === "day_landscape" ||
        raw === "vehicle_portrait" ||
        raw === "all_vehicles_portrait" ||
        raw === "all_days_landscape" ||
        raw === "all_days_vehicle_portrait"
    ) {
        return raw;
    }
    return "day_landscape";
}

export default function PrintScheduleClient() {
    const searchParams = useSearchParams();
    const dateQuery = searchParams.get("date");
    const modeQuery = searchParams.get("mode");
    const vehicleQuery = searchParams.get("vehicle");

    const today = new Date();
    const tzOffset = today.getTimezoneOffset() * 60000;
    const localISOTime = new Date(today.getTime() - tzOffset).toISOString().split("T")[0];

    const [selectedDate, setSelectedDate] = useState<string>(dateQuery || localISOTime);
    const [printMode, setPrintMode] = useState<PrintMode>(() => parseValidMode(modeQuery));
    const [selectedVehicle, setSelectedVehicle] = useState<string>(() => {
        if (vehicleQuery && ALL_VEHICLE_OPTIONS.includes(vehicleQuery)) {
            return vehicleQuery;
        }
        return "1호 차량";
    });
    const [allDaysVehicleFilter, setAllDaysVehicleFilter] = useState<string>(() => {
        if (vehicleQuery && ALL_VEHICLE_OPTIONS.includes(vehicleQuery)) {
            return vehicleQuery;
        }
        return "ALL";
    });

    const [allSchedules, setAllSchedules] = useState<ScheduleItem[]>([]);
    const [instructors, setInstructors] = useState<InstructorMeta[]>([]);
    const [studentColorMap, setStudentColorMap] = useState<Record<string, StudentColorEntry>>({});
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchAllSchedules = async () => {
            setLoading(true);
            try {
                const res = await fetch("/api/shuttles?withMeta=1");
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data)) {
                        setAllSchedules(data);
                    } else {
                        setAllSchedules(data.schedules || []);
                        if (Array.isArray(data.instructors)) setInstructors(data.instructors);
                        if (data.studentColorMap) setStudentColorMap(data.studentColorMap);
                    }
                }
            } catch (err) {
                console.error("Failed to load shuttle schedules for print", err);
            } finally {
                setLoading(false);
            }
        };
        fetchAllSchedules();
    }, []);

    const parseLocalDate = (dateStr: string) => {
        const [y, m, d] = dateStr.split("-").map(Number);
        if (y && m && d) return new Date(y, m - 1, d);
        return new Date(dateStr);
    };

    const dObj = parseLocalDate(selectedDate);
    const targetDay = Number.isNaN(dObj.getTime()) ? "MON" : DAYS_MAP[dObj.getDay()];

    const handleDayButtonClick = (targetJsDay: number) => {
        const base = Number.isNaN(dObj.getTime()) ? new Date() : dObj;
        const curJsDay = base.getDay();
        const normCur = curJsDay === 0 ? 7 : curJsDay;
        const normTarget = targetJsDay === 0 ? 7 : targetJsDay;
        const next = new Date(base);
        next.setDate(base.getDate() + (normTarget - normCur));
        const ny = next.getFullYear();
        const nm = String(next.getMonth() + 1).padStart(2, "0");
        const nd = String(next.getDate()).padStart(2, "0");
        setSelectedDate(`${ny}-${nm}-${nd}`);
    };

    const formatDateHeaderForDay = (dayCode: string) => {
        if (Number.isNaN(dObj.getTime())) return selectedDate;
        const months = [
            "Jan",
            "Feb",
            "Mar",
            "Apr",
            "May",
            "Jun",
            "Jul",
            "Aug",
            "Sep",
            "Oct",
            "Nov",
            "Dec"
        ];
        const curJsDay = dObj.getDay();
        const targetBtn = DAY_BUTTONS.find((b) => b.code === dayCode);
        const targetJsDay = targetBtn ? targetBtn.jsDay : curJsDay;
        const normCur = curJsDay === 0 ? 7 : curJsDay;
        const normTarget = targetJsDay === 0 ? 7 : targetJsDay;
        const shifted = new Date(dObj);
        shifted.setDate(dObj.getDate() + (normTarget - normCur));
        return `${shifted.getDate()} ${months[shifted.getMonth()]} ${shifted.getFullYear()}`;
    };

    // 요일 -> 차량 -> 라운드 -> { pickUps, dropOffs } 구조화
    const structuredByDayAndVehicle = useMemo(() => {
        const map: Record<
            string,
            Record<string, Record<number, { pickUps: ScheduleItem[]; dropOffs: ScheduleItem[] }>>
        > = {};

        for (const day of DAYS_MAP) {
            map[day] = {};
            for (const v of ALL_VEHICLE_OPTIONS) {
                map[day][v] = {
                    1: { pickUps: [], dropOffs: [] },
                    2: { pickUps: [], dropOffs: [] },
                    3: { pickUps: [], dropOffs: [] },
                    4: { pickUps: [], dropOffs: [] }
                };
            }
        }

        for (const item of allSchedules) {
            const day = (item.dayOfWeek || "MON").toUpperCase();
            const v = item.vehicleName || "기타 차량";
            if (!map[day]) {
                map[day] = {};
            }
            if (!map[day][v]) {
                map[day][v] = {
                    1: { pickUps: [], dropOffs: [] },
                    2: { pickUps: [], dropOffs: [] },
                    3: { pickUps: [], dropOffs: [] },
                    4: { pickUps: [], dropOffs: [] }
                };
            }
            const r = getRoundByTime(item.time, item.runType, day, item.roundIndex);
            if (item.runType === "PICKUP") {
                map[day][v][r].pickUps.push(item);
            } else {
                map[day][v][r].dropOffs.push(item);
            }
        }

        return map;
    }, [allSchedules]);

    // 전체 요일 인쇄 시 사용할 요일 목록 (기본 월~토, 일요일에 등록된 일정이 있으면 일요일도 자동 포함)
    const activeDaysForFullPrint = useMemo(() => {
        const hasSunday = allSchedules.some((s) => s.dayOfWeek === "SUN");
        return hasSunday ? [...BASE_ACTIVE_DAYS, "SUN"] : BASE_ACTIVE_DAYS;
    }, [allSchedules]);

    // 특정 요일에 기타 차량 일정이 있는지 확인
    const getVehiclesForDayPortrait = (dayCode: string) => {
        const hasExtra = allSchedules.some(
            (s) => s.dayOfWeek === dayCode && s.vehicleName === "기타 차량"
        );
        return hasExtra ? [...MAIN_VEHICLES, "기타 차량"] : MAIN_VEHICLES;
    };

    const isPortraitMode =
        printMode === "vehicle_portrait" ||
        printMode === "all_vehicles_portrait" ||
        printMode === "all_days_vehicle_portrait";

    const isSingleDayMode =
        printMode === "day_landscape" ||
        printMode === "vehicle_portrait" ||
        printMode === "all_vehicles_portrait";

    // 인쇄될 페이지 시트 목록 계산
    const sheets = useMemo(() => {
        if (printMode === "day_landscape") {
            return [{ type: "landscape" as const, day: targetDay }];
        }
        if (printMode === "all_days_landscape") {
            return activeDaysForFullPrint.map((day) => ({
                type: "landscape" as const,
                day
            }));
        }
        if (printMode === "vehicle_portrait") {
            return [
                {
                    type: "portrait" as const,
                    day: targetDay,
                    vehicle: selectedVehicle
                }
            ];
        }
        if (printMode === "all_vehicles_portrait") {
            const vehicles = getVehiclesForDayPortrait(targetDay);
            return vehicles.map((vehicle) => ({
                type: "portrait" as const,
                day: targetDay,
                vehicle
            }));
        }
        // all_days_vehicle_portrait
        const targetVehicles =
            allDaysVehicleFilter === "ALL"
                ? MAIN_VEHICLES
                : [allDaysVehicleFilter];
        const result: { type: "portrait"; day: string; vehicle: string }[] = [];
        for (const vehicle of targetVehicles) {
            for (const day of activeDaysForFullPrint) {
                result.push({
                    type: "portrait",
                    day,
                    vehicle
                });
            }
        }
        return result;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        printMode,
        targetDay,
        selectedVehicle,
        allDaysVehicleFilter,
        activeDaysForFullPrint,
        allSchedules
    ]);

    if (loading) {
        return (
            <div className="p-12 text-center text-slate-500 bg-white min-h-screen">
                차량 시간표 인쇄 데이터를 불러오는 중입니다...
            </div>
        );
    }

    const renderInstructorLegend = (compact = false) => {
        if (instructors.length === 0) return null;
        return (
            <div className="flex flex-wrap items-center gap-1">
                <span
                    className={clsx(
                        "font-bold text-slate-600 mr-0.5",
                        compact ? "text-[9px]" : "text-[10.5px]"
                    )}
                >
                    강사 색상:
                </span>
                {instructors.map((inst) => (
                    <span
                        key={inst.id}
                        className={clsx(
                            "font-bold rounded-[2px] border border-black/15 leading-tight",
                            compact ? "px-1.5 py-[1px] text-[8.5px]" : "px-2 py-0.5 text-[10px]"
                        )}
                        style={{
                            backgroundColor: inst.color,
                            color: getReadableTextColor(inst.color)
                        }}
                    >
                        {inst.name}
                    </span>
                ))}
            </div>
        );
    };

    const renderLandscapeSheet = (dayCode: string, isLastSheet: boolean) => {
        const dayMap = structuredByDayAndVehicle[dayCode] || {};
        const roundLabels = getRoundLabels(dayCode);
        const korDay = KOR_DAYS[dayCode] || dayCode;
        const dateHeader = formatDateHeaderForDay(dayCode);

        return (
            <div
                key={`landscape-${dayCode}`}
                className={clsx(
                    "mx-auto w-[297mm] bg-white p-[8mm] relative box-border shadow-md border border-slate-200 mb-8",
                    "print:w-full print:min-h-0 print:p-0 print:m-0 print:shadow-none print:border-0",
                    !isLastSheet && "print-sheet-break"
                )}
            >
                {/* 상단 메타 바 (강사 범례 및 기준일) */}
                <div className="flex items-center justify-between border-b border-slate-300 pb-1.5 mb-2">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-900">
                            서울학원 차량 운행 시간표 ({FULL_KOR_DAYS[dayCode] || dayCode})
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500">
                            {dateHeader}
                        </span>
                    </div>
                    {renderInstructorLegend(true)}
                </div>

                <div className="grid grid-cols-3 gap-x-5">
                    {/* Row 1: Vehicle Headers */}
                    {MAIN_VEHICLES.map((vehicle) => {
                        const vNum = vehicle.charAt(0);
                        const phoneInfo = VEHICLE_PHONES[vehicle]
                            ? `/ ${VEHICLE_PHONES[vehicle]}`
                            : "";

                        return (
                            <div
                                key={`header-${dayCode}-${vehicle}`}
                                className="border-r-[3px] border-yellow-400 last:border-r-0 pr-3 last:pr-0"
                            >
                                <div className="text-center mb-1">
                                    <h2 className="text-[14px] font-extrabold text-[#1a5b8e]">
                                        {vNum}호 차량 / Xe số {vNum} {phoneInfo}
                                    </h2>
                                    <h3 className="text-[11px] font-bold text-black">
                                        {korDay} <span className="ml-3 uppercase">{dayCode}</span>
                                    </h3>
                                </div>
                            </div>
                        );
                    })}

                    {/* Row 2: Title Bars */}
                    {MAIN_VEHICLES.map((vehicle) => (
                        <div
                            key={`title-${dayCode}-${vehicle}`}
                            className="border-r-[3px] border-yellow-400 last:border-r-0 pr-3 last:pr-0"
                        >
                            <div className="flex text-[10.5px] font-bold text-black text-center mb-1 bg-gray-100 border-y border-black py-0.5">
                                <div className="flex-1 border-r border-black">등원 (Pick-Up)</div>
                                <div className="flex-1">하원 (Drop-Off)</div>
                            </div>
                        </div>
                    ))}

                    {/* Rows 3-6: Rounds */}
                    {TARGET_ROUNDS.map((round, rIdx) => {
                        const isLastRound = rIdx === TARGET_ROUNDS.length - 1;
                        const label = roundLabels[round];

                        return MAIN_VEHICLES.map((vehicle) => {
                            const rData = dayMap[vehicle]?.[round] || {
                                pickUps: [],
                                dropOffs: []
                            };
                            const groupedPickups = groupShuttleStops(
                                rData.pickUps,
                                "transparent",
                                studentColorMap
                            );
                            const groupedDropoffs = groupShuttleStops(
                                rData.dropOffs,
                                "transparent",
                                studentColorMap
                            );

                            return (
                                <div
                                    key={`round-${dayCode}-${round}-${vehicle}`}
                                    className={clsx(
                                        "border-r-[3px] border-yellow-400 last:border-r-0 pr-3 last:pr-0 flex border-black pt-1",
                                        !isLastRound && "border-b pb-1.5 mb-1"
                                    )}
                                >
                                    {/* Pick-Up Side */}
                                    <div className="w-1/2 pr-1.5 border-r border-black flex flex-col gap-1">
                                        <div className="text-[9.5px] font-extrabold text-blue-800 mb-0.5 border-b border-dashed border-gray-300 pb-0.5 flex items-center justify-between">
                                            <span>{round}R 등원</span>
                                            <span>{label?.pickUp ? `${label.pickUp}~` : ""}</span>
                                        </div>
                                        {groupedPickups.map((group) => (
                                            <div
                                                key={group.key}
                                                className="flex items-start text-[9.5px] gap-1"
                                            >
                                                <div className="w-7 font-extrabold shrink-0 text-black tabular-nums">
                                                    {group.time}
                                                </div>
                                                <div className="flex-1 font-bold leading-tight break-words text-black">
                                                    {group.locationName}
                                                </div>
                                                <div className="shrink-0 flex flex-col items-end gap-[1.5px]">
                                                    {group.students.map((st, sIdx) => (
                                                        <span
                                                            key={`pu-stu-${sIdx}`}
                                                            className="px-1.5 py-[0.5px] rounded-[2px] text-[9px] font-bold leading-snug whitespace-nowrap min-w-[36px] text-center"
                                                            style={{
                                                                backgroundColor:
                                                                    st.color !== "transparent"
                                                                        ? st.color
                                                                        : undefined,
                                                                color:
                                                                    st.color !== "transparent"
                                                                        ? st.textColor
                                                                        : "#0F172A"
                                                            }}
                                                        >
                                                            {st.name}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Drop-Off Side */}
                                    <div className="w-1/2 pl-1.5 flex flex-col gap-1">
                                        <div className="text-[9.5px] font-extrabold text-red-800 mb-0.5 border-b border-dashed border-gray-300 pb-0.5 flex items-center justify-between">
                                            <span>{round}R 하원</span>
                                            <span>{label?.dropOff ? `${label.dropOff}~` : ""}</span>
                                        </div>
                                        {groupedDropoffs.map((group) => (
                                            <div
                                                key={group.key}
                                                className="flex items-start text-[9.5px] gap-1"
                                            >
                                                <div className="w-7 font-extrabold shrink-0 text-black tabular-nums">
                                                    {group.time}
                                                </div>
                                                <div className="flex-1 font-bold leading-tight break-words text-black">
                                                    {group.locationName}
                                                </div>
                                                <div className="shrink-0 flex flex-col items-end gap-[1.5px]">
                                                    {group.students.map((st, sIdx) => (
                                                        <span
                                                            key={`do-stu-${sIdx}`}
                                                            className="px-1.5 py-[0.5px] rounded-[2px] text-[9px] font-bold leading-snug whitespace-nowrap min-w-[36px] text-center"
                                                            style={{
                                                                backgroundColor:
                                                                    st.color !== "transparent"
                                                                        ? st.color
                                                                        : undefined,
                                                                color:
                                                                    st.color !== "transparent"
                                                                        ? st.textColor
                                                                        : "#0F172A"
                                                            }}
                                                        >
                                                            {st.name}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        });
                    })}
                </div>
            </div>
        );
    };

    const renderPortraitVehicleSheet = (
        dayCode: string,
        vehicleName: string,
        isLastSheet: boolean
    ) => {
        const vehicleRounds = structuredByDayAndVehicle[dayCode]?.[vehicleName] || {};
        const roundLabels = getRoundLabels(dayCode);
        const fullKorDay = FULL_KOR_DAYS[dayCode] || dayCode;
        const dateHeader = formatDateHeaderForDay(dayCode);
        const vNum = vehicleName.charAt(0);
        const isNumberedVehicle = /^[0-9]/.test(vehicleName);
        const phone = VEHICLE_PHONES[vehicleName];

        return (
            <div
                key={`portrait-${vehicleName}-${dayCode}`}
                className={clsx(
                    "mx-auto w-[210mm] bg-white p-[10mm] relative box-border shadow-md border border-slate-200 mb-8",
                    "print:w-full print:min-h-0 print:p-0 print:m-0 print:shadow-none print:border-0",
                    !isLastSheet && "print-sheet-break"
                )}
            >
                {/* 호차별 A4 세로 전용 헤더 */}
                <div className="border-b-2 border-slate-900 pb-2.5 mb-3 flex flex-col gap-2">
                    <div className="flex items-end justify-between gap-4">
                        <div>
                            <div className="text-[11px] font-bold text-slate-500 tracking-tight">
                                서울학원 호차별 운행 시간표 (A4 세로)
                            </div>
                            <h1 className="text-xl font-extrabold text-[#1a5b8e] leading-tight mt-0.5">
                                {isNumberedVehicle
                                    ? `${vehicleName} / Xe số ${vNum}`
                                    : vehicleName}
                                {phone && (
                                    <span className="text-sm font-bold text-slate-700 ml-2">
                                        ({phone})
                                    </span>
                                )}
                            </h1>
                        </div>

                        <div className="text-right">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-slate-900 text-white font-extrabold text-sm">
                                <span>{fullKorDay}</span>
                                <span className="text-xs font-semibold text-amber-300 uppercase">
                                    {dayCode}
                                </span>
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                                {dateHeader}
                            </div>
                        </div>
                    </div>

                    {renderInstructorLegend(false)}
                </div>

                {/* 등원 / 하원 메인 컬럼 타이틀 */}
                <div className="grid grid-cols-2 text-xs font-extrabold text-slate-900 text-center bg-slate-100 border-y-2 border-slate-900 py-1.5 mb-2">
                    <div className="border-r border-slate-400">등원 (Pick-Up)</div>
                    <div>하원 (Drop-Off)</div>
                </div>

                {/* 1~4라운드 본문 */}
                <div className="divide-y divide-slate-400 border-b-2 border-slate-900">
                    {TARGET_ROUNDS.map((round) => {
                        const label = roundLabels[round];
                        const rData = vehicleRounds[round] || { pickUps: [], dropOffs: [] };
                        const groupedPickups = groupShuttleStops(
                            rData.pickUps,
                            "transparent",
                            studentColorMap
                        );
                        const groupedDropoffs = groupShuttleStops(
                            rData.dropOffs,
                            "transparent",
                            studentColorMap
                        );

                        return (
                            <div key={`p-round-${round}`} className="py-2.5">
                                {/* 라운드 구분 헤더 (겹침 없는 일반 플로우 배치) */}
                                <div className="grid grid-cols-2 gap-4 mb-2">
                                    <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded px-2.5 py-1">
                                        <span className="text-xs font-extrabold text-blue-900">
                                            {round}라운드 등원
                                        </span>
                                        <span className="text-[11px] font-bold text-blue-700 tabular-nums">
                                            {label?.pickUp ? `${label.pickUp}~` : ""}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between bg-orange-50 border border-orange-200 rounded px-2.5 py-1">
                                        <span className="text-xs font-extrabold text-orange-900">
                                            {round}라운드 하원
                                        </span>
                                        <span className="text-[11px] font-bold text-orange-800 tabular-nums">
                                            {label?.dropOff ? `${label.dropOff}~` : ""}
                                        </span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 divide-x divide-slate-300 min-h-[38px]">
                                    {/* 등원 목록 */}
                                    <div className="pr-3 space-y-1.5">
                                        {groupedPickups.length === 0 ? (
                                            <div className="text-[11px] text-slate-400 italic py-1 px-1">
                                                승차 일정 없음
                                            </div>
                                        ) : (
                                            groupedPickups.map((group) => (
                                                <div
                                                    key={group.key}
                                                    className="flex items-start gap-2 text-xs py-0.5 border-b border-dashed border-slate-200 last:border-b-0"
                                                >
                                                    <div className="w-11 font-extrabold text-slate-950 shrink-0 tabular-nums">
                                                        {group.time}
                                                    </div>
                                                    <div className="flex-1 font-bold text-slate-900 leading-snug break-words">
                                                        {group.locationName}
                                                    </div>
                                                    <div className="shrink-0 flex flex-wrap justify-end gap-1 max-w-[115px]">
                                                        {group.students.map((st, sIdx) => (
                                                            <span
                                                                key={`p-pu-${sIdx}`}
                                                                className="px-2 py-0.5 rounded-[3px] text-[11px] font-bold leading-tight whitespace-nowrap min-w-[46px] text-center border border-black/10"
                                                                style={{
                                                                    backgroundColor:
                                                                        st.color !== "transparent"
                                                                            ? st.color
                                                                            : "#F1F5F9",
                                                                    color:
                                                                        st.color !== "transparent"
                                                                            ? st.textColor
                                                                            : "#0F172A"
                                                                }}
                                                            >
                                                                {st.name}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>

                                    {/* 하원 목록 */}
                                    <div className="pl-3 space-y-1.5">
                                        {groupedDropoffs.length === 0 ? (
                                            <div className="text-[11px] text-slate-400 italic py-1 px-1">
                                                하차 일정 없음
                                            </div>
                                        ) : (
                                            groupedDropoffs.map((group) => (
                                                <div
                                                    key={group.key}
                                                    className="flex items-start gap-2 text-xs py-0.5 border-b border-dashed border-slate-200 last:border-b-0"
                                                >
                                                    <div className="w-11 font-extrabold text-slate-950 shrink-0 tabular-nums">
                                                        {group.time}
                                                    </div>
                                                    <div className="flex-1 font-bold text-slate-900 leading-snug break-words">
                                                        {group.locationName}
                                                    </div>
                                                    <div className="shrink-0 flex flex-wrap justify-end gap-1 max-w-[115px]">
                                                        {group.students.map((st, sIdx) => (
                                                            <span
                                                                key={`p-do-${sIdx}`}
                                                                className="px-2 py-0.5 rounded-[3px] text-[11px] font-bold leading-tight whitespace-nowrap min-w-[46px] text-center border border-black/10"
                                                                style={{
                                                                    backgroundColor:
                                                                        st.color !== "transparent"
                                                                            ? st.color
                                                                            : "#F1F5F9",
                                                                    color:
                                                                        st.color !== "transparent"
                                                                            ? st.textColor
                                                                            : "#0F172A"
                                                                }}
                                                            >
                                                                {st.name}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    const modeOptions: {
        id: PrintMode;
        title: string;
        desc: string;
        orientation: "A4 가로" | "A4 세로";
    }[] = [
        {
            id: "day_landscape",
            title: "요일 통합 (A4 가로)",
            desc: "선택 요일 1·3·5호차 한눈에 비교",
            orientation: "A4 가로"
        },
        {
            id: "vehicle_portrait",
            title: "단일 호차 (A4 세로)",
            desc: "선택한 호차 1대를 A4 세로 1장에 출력",
            orientation: "A4 세로"
        },
        {
            id: "all_vehicles_portrait",
            title: "전 호차 개별 (A4 세로)",
            desc: "선택 요일의 모든 호차를 호차별 A4 세로 출력",
            orientation: "A4 세로"
        },
        {
            id: "all_days_landscape",
            title: "전체 요일 통합 (A4 가로)",
            desc: "월~토 전체 요일 통합표를 일괄 연속 출력",
            orientation: "A4 가로"
        },
        {
            id: "all_days_vehicle_portrait",
            title: "호차별 전체 요일 (A4 세로)",
            desc: "호차별 월~토 전체 시간표를 A4 세로 일괄 출력",
            orientation: "A4 세로"
        }
    ];

    return (
        <div className="bg-slate-100 print:bg-white text-black min-h-screen pb-12 print:pb-0">
            {/* 상단 인쇄 옵션 컨트롤 패널 (인쇄 시 숨김) */}
            <div className="print:hidden bg-white border-b border-slate-200 shadow-xs sticky top-0 z-20 mb-6">
                <div className="max-w-7xl mx-auto px-4 py-4 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <Link
                                href="/shuttles"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
                            >
                                <ArrowLeft className="w-3.5 h-3.5" />
                                차량 시간표로 돌아가기
                            </Link>
                            <div>
                                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                                    <Printer className="w-5 h-5 text-indigo-600" />
                                    차량 시간표 인쇄 미리보기
                                </h1>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            <div className="text-right hidden md:block">
                                <div className="text-xs font-bold text-slate-800">
                                    용지 방향:{" "}
                                    <span className="text-indigo-700">
                                        {isPortraitMode ? "A4 세로 (Portrait)" : "A4 가로 (Landscape)"}
                                    </span>{" "}
                                    자동 적용 · 총{" "}
                                    <span className="text-blue-700">{sheets.length}페이지</span>
                                </div>
                                <div className="text-[11px] text-red-600 font-semibold">
                                    * 인쇄 설정에서 &quot;배경 그래픽(Background graphics)&quot;을 꼭 켜주세요.
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-lg shadow-sm font-extrabold text-sm transition cursor-pointer"
                            >
                                <Printer className="w-4 h-4" />
                                인쇄하기 ({sheets.length}장)
                            </button>
                        </div>
                    </div>

                    {/* 5가지 인쇄 모드 선택 탭 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                        {modeOptions.map((opt) => {
                            const active = printMode === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setPrintMode(opt.id)}
                                    className={clsx(
                                        "text-left p-2.5 rounded-lg border transition-all flex flex-col justify-between gap-1 cursor-pointer",
                                        active
                                            ? "bg-indigo-50 border-indigo-600 ring-1 ring-indigo-600"
                                            : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span
                                            className={clsx(
                                                "text-xs font-extrabold",
                                                active ? "text-indigo-900" : "text-slate-800"
                                            )}
                                        >
                                            {opt.title}
                                        </span>
                                        <span
                                            className={clsx(
                                                "px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0",
                                                opt.orientation === "A4 세로"
                                                    ? "bg-blue-100 text-blue-800"
                                                    : "bg-amber-100 text-amber-900"
                                            )}
                                        >
                                            {opt.orientation}
                                        </span>
                                    </div>
                                    <span className="text-[11px] text-slate-500 leading-snug">
                                        {opt.desc}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* 세부 필터: 요일/날짜 선택 및 호차 선택 */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-3">
                            {isSingleDayMode ? (
                                <>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold text-slate-600">
                                            출력 일자/요일:
                                        </span>
                                        <input
                                            type="date"
                                            value={selectedDate}
                                            onChange={(e) => setSelectedDate(e.target.value)}
                                            className="border border-slate-300 rounded px-2.5 py-1 text-xs bg-white text-black font-semibold"
                                        />
                                    </div>
                                    <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5">
                                        {DAY_BUTTONS.map((btn) => (
                                            <button
                                                key={btn.code}
                                                type="button"
                                                onClick={() => handleDayButtonClick(btn.jsDay)}
                                                className={clsx(
                                                    "px-2.5 py-1 text-xs font-bold rounded transition-colors cursor-pointer",
                                                    targetDay === btn.code
                                                        ? "bg-blue-600 text-white"
                                                        : "text-slate-600 hover:bg-white hover:text-slate-900"
                                                )}
                                            >
                                                {btn.short}
                                            </button>
                                        ))}
                                    </div>
                                </>
                            ) : (
                                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-md">
                                    <Layers className="w-3.5 h-3.5" />
                                    전체 요일 일괄 출력 모드 ({activeDaysForFullPrint.map((d) => KOR_DAYS[d]).join(" · ")})
                                </div>
                            )}

                            {/* 단일 호차 세로 모드: 호차 선택 */}
                            {printMode === "vehicle_portrait" && (
                                <div className="flex flex-wrap items-center gap-1.5 pl-0 sm:pl-3 sm:border-l border-slate-200">
                                    <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                                        <Bus className="w-3.5 h-3.5 text-blue-600" />
                                        출력 호차:
                                    </span>
                                    {ALL_VEHICLE_OPTIONS.map((v) => (
                                        <button
                                            key={v}
                                            type="button"
                                            onClick={() => setSelectedVehicle(v)}
                                            className={clsx(
                                                "px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer",
                                                selectedVehicle === v
                                                    ? "bg-blue-600 text-white"
                                                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                            )}
                                        >
                                            {v}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {/* 호차별 전체 요일 세로 모드: 전체 호차 vs 개별 호차 선택 */}
                            {printMode === "all_days_vehicle_portrait" && (
                                <div className="flex flex-wrap items-center gap-1.5 pl-0 sm:pl-3 sm:border-l border-slate-200">
                                    <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                                        <FileText className="w-3.5 h-3.5 text-blue-600" />
                                        대상 호차:
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setAllDaysVehicleFilter("ALL")}
                                        className={clsx(
                                            "px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer",
                                            allDaysVehicleFilter === "ALL"
                                                ? "bg-blue-600 text-white"
                                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                        )}
                                    >
                                        전체 호차 (1·3·5호)
                                    </button>
                                    {ALL_VEHICLE_OPTIONS.map((v) => (
                                        <button
                                            key={v}
                                            type="button"
                                            onClick={() => setAllDaysVehicleFilter(v)}
                                            className={clsx(
                                                "px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer",
                                                allDaysVehicleFilter === v
                                                    ? "bg-blue-600 text-white"
                                                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                            )}
                                        >
                                            {v}만 (월~토)
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="text-xs text-slate-500 md:hidden">
                            용지:{" "}
                            <strong className="text-slate-800">
                                {isPortraitMode ? "A4 세로" : "A4 가로"}
                            </strong>{" "}
                            · 배경 그래픽 켜기 필수
                        </div>
                    </div>
                </div>
            </div>

            {/* 실제 인쇄 시트 영역 */}
            <div className="print:m-0 print:p-0">
                {sheets.map((sheet, idx) => {
                    const isLast = idx === sheets.length - 1;
                    if (sheet.type === "landscape") {
                        return renderLandscapeSheet(sheet.day, isLast);
                    }
                    return renderPortraitVehicleSheet(sheet.day, sheet.vehicle, isLast);
                })}
            </div>

            <style>{`
                @page {
                    size: A4 ${isPortraitMode ? "portrait" : "landscape"};
                    margin: ${isPortraitMode ? "10mm" : "8mm"};
                }
                @media print {
                    html, body {
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                        background: white !important;
                        margin: 0 !important;
                        padding: 0 !important;
                    }
                    .print-sheet-break {
                        break-after: page;
                        page-break-after: always;
                    }
                }
            `}</style>
        </div>
    );
}
