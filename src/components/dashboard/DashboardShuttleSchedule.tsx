"use client";

import { useState, useEffect } from "react";
import { Bus, Printer, Layers } from "lucide-react";
import clsx from "clsx";
import Link from "next/link";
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
    instructorId: string | null;
    color: string | null;
    instructor: {
        name: string;
        color: string | null;
    } | null;
};

type InstructorLegend = {
    id: string;
    name: string;
    color: string;
};

type StudentColorEntry = {
    instructorId: string;
    instructorName: string;
    color: string;
    allInstructorIds?: string[];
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

export default function DashboardShuttleSchedule() {
    const [selectedDay, setSelectedDay] = useState("");
    const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
    const [instructors, setInstructors] = useState<InstructorLegend[]>([]);
    const [studentColorMap, setStudentColorMap] = useState<Record<string, StudentColorEntry>>({});
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const todayIdx = new Date().getDay();
        const mapping = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
        setSelectedDay(mapping[todayIdx]);
    }, []);

    const fetchSchedules = async () => {
        if (!selectedDay) return;
        setLoading(true);
        try {
            const res = await fetch(`/api/shuttles?dayOfWeek=${selectedDay}&withMeta=1`);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data)) {
                    setSchedules(data);
                } else {
                    setSchedules(data.schedules || []);
                    if (Array.isArray(data.instructors)) setInstructors(data.instructors);
                    if (data.studentColorMap) setStudentColorMap(data.studentColorMap);
                }
            }
        } catch (error) {
            console.error("Failed to fetch schedules", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (selectedDay) {
            fetchSchedules();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedDay]);

    const vehiclesData = schedules.reduce(
        (acc, curr) => {
            if (!acc[curr.vehicleName]) {
                acc[curr.vehicleName] = {
                    1: { pickUps: [], dropOffs: [] },
                    2: { pickUps: [], dropOffs: [] },
                    3: { pickUps: [], dropOffs: [] },
                    4: { pickUps: [], dropOffs: [] }
                };
            }

            const rIndex = getRoundByTime(
                curr.time,
                curr.runType,
                selectedDay,
                curr.roundIndex
            );

            if (curr.runType === "PICKUP") acc[curr.vehicleName][rIndex].pickUps.push(curr);
            else acc[curr.vehicleName][rIndex].dropOffs.push(curr);

            return acc;
        },
        {} as Record<string, Record<number, { pickUps: ScheduleItem[]; dropOffs: ScheduleItem[] }>>
    );

    const vehicleKeys = Object.keys(vehiclesData).sort((a, b) => a.localeCompare(b));

    const getTargetDateParam = () => {
        if (!selectedDay) return "";
        const today = new Date();
        const mapping = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
        const todayIdx = today.getDay();
        const selectedIdx = mapping.indexOf(selectedDay);
        const diff = selectedIdx - todayIdx;
        const targetDate = new Date(today);
        targetDate.setDate(today.getDate() + diff);
        const tzOffset = targetDate.getTimezoneOffset() * 60000;
        return new Date(targetDate.getTime() - tzOffset).toISOString().split("T")[0];
    };

    if (!selectedDay) return null;

    const targetDateParam = getTargetDateParam();
    const roundLabels = getRoundLabels(selectedDay);

    return (
        <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden flex flex-col h-full">
            {/* Header controls */}
            <div className="px-4 py-4 sm:px-6 border-b border-slate-200 flex flex-col gap-3 bg-slate-50">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <Bus className="h-5 w-5 text-blue-600" />
                        <h3 className="text-lg leading-6 font-bold text-slate-900">
                            오늘의 운행 시간표
                        </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href={`/shuttles/print?date=${targetDateParam}&mode=day_landscape`}
                            target="_blank"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-2xs"
                        >
                            <Printer className="w-3.5 h-3.5" />
                            A4 가로 인쇄
                        </Link>
                        <Link
                            href={`/shuttles/print?date=${targetDateParam}&mode=all_vehicles_portrait`}
                            target="_blank"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition shadow-2xs"
                        >
                            <Layers className="w-3.5 h-3.5 text-blue-600" />
                            호차별 세로·전체 인쇄
                        </Link>

                        {/* Days Tab */}
                        <div className="flex overflow-x-auto pb-1 -mx-1 px-1 sm:pb-0 sm:mx-0 sm:px-0">
                            <div className="flex space-x-1">
                                {DAYS.map((d) => (
                                    <button
                                        key={d.value}
                                        type="button"
                                        onClick={() => setSelectedDay(d.value)}
                                        className={clsx(
                                            "px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors border",
                                            selectedDay === d.value
                                                ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                        )}
                                    >
                                        {d.label.split(" ")[0]}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 강사별 색상 범례 */}
                {instructors.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80">
                        <span className="text-[11px] font-semibold text-slate-500 mr-1">
                            강사 시간표 색상:
                        </span>
                        {instructors.map((inst) => (
                            <span
                                key={inst.id}
                                className="px-2 py-0.5 rounded text-[11px] font-bold border border-black/10"
                                style={{
                                    backgroundColor: inst.color,
                                    color: getReadableTextColor(inst.color)
                                }}
                            >
                                {inst.name}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            <div className="p-4 sm:p-6 flex-1 overflow-y-auto">
                {loading ? (
                    <div className="flex flex-col items-center justify-center space-y-4 py-12 text-slate-500">
                        <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
                        <p>차량 시간표를 불러오는 중입니다...</p>
                    </div>
                ) : vehicleKeys.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                        <Bus className="h-10 w-10 text-slate-400 mb-3" />
                        <p className="font-medium text-slate-700">등록된 차량 운행 일정이 없습니다.</p>
                        <p className="text-sm mt-1">
                            다른 요일을 선택하거나 차량 시간표 메뉴에서 일정을 등록해주세요.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-8 w-full">
                        {vehicleKeys.map((vehicle) => {
                            const roundsData = vehiclesData[vehicle];
                            const phone = VEHICLE_PHONES[vehicle];

                            return (
                                <div
                                    key={vehicle}
                                    className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs bg-white"
                                >
                                    <div className="bg-slate-100/80 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                                        <h4 className="text-base font-bold text-blue-900">
                                            {vehicle}
                                            {phone && (
                                                <span className="text-xs font-medium text-slate-500 ml-2">
                                                    ({phone})
                                                </span>
                                            )}
                                        </h4>
                                        <Link
                                            href={`/shuttles/print?date=${targetDateParam}&mode=vehicle_portrait&vehicle=${encodeURIComponent(
                                                vehicle
                                            )}`}
                                            target="_blank"
                                            className="text-xs font-semibold text-blue-700 hover:underline"
                                        >
                                            {vehicle} 세로 인쇄 →
                                        </Link>
                                    </div>

                                    <div className="divide-y divide-slate-200">
                                        {TARGET_ROUNDS.map((roundIdx) => {
                                            const round = roundsData[roundIdx] || {
                                                pickUps: [],
                                                dropOffs: []
                                            };
                                            const label = roundLabels[roundIdx];
                                            const groupedPickups = groupShuttleStops(
                                                round.pickUps,
                                                "#E2E8F0",
                                                studentColorMap
                                            );
                                            const groupedDropoffs = groupShuttleStops(
                                                round.dropOffs,
                                                "#E2E8F0",
                                                studentColorMap
                                            );

                                            return (
                                                <div
                                                    key={roundIdx}
                                                    className="grid grid-cols-1 md:grid-cols-2"
                                                >
                                                    {/* Pick Up Column (절대 위치 1R 배지 제거 -> 시간과 절대 겹치지 않음) */}
                                                    <div className="p-3.5 md:border-r border-slate-200 bg-white">
                                                        <div className="text-xs font-bold text-blue-700 mb-2.5 border-b border-slate-100 pb-1.5 flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200">
                                                                    {roundIdx}R
                                                                </span>
                                                                <span>승차 (Pick-Up)</span>
                                                            </div>
                                                            <span className="text-blue-600 font-semibold bg-blue-50 px-2 py-0.5 rounded">
                                                                {label.pickUp}~
                                                            </span>
                                                        </div>
                                                        {groupedPickups.length === 0 ? (
                                                            <div className="text-xs text-slate-400 italic py-1">
                                                                승차 일정 없음
                                                            </div>
                                                        ) : (
                                                            <div className="space-y-2.5">
                                                                {groupedPickups.map((group) => (
                                                                    <div
                                                                        key={group.key}
                                                                        className="flex gap-2.5 items-start text-sm"
                                                                    >
                                                                        <div className="w-11 font-bold text-slate-800 shrink-0">
                                                                            {group.time}
                                                                        </div>
                                                                        <div className="flex-1 min-w-0">
                                                                            <div className="font-medium text-slate-900 break-words leading-snug">
                                                                                {group.locationName}
                                                                            </div>
                                                                            <div className="flex flex-wrap gap-1 mt-1">
                                                                                {group.students.map(
                                                                                    (st, sIdx) => (
                                                                                        <span
                                                                                            key={sIdx}
                                                                                            title={
                                                                                                st.instructorName
                                                                                                    ? `${st.name} (${st.instructorName} 강사)`
                                                                                                    : st.name
                                                                                            }
                                                                                            className="px-1.5 py-0.5 text-[11px] font-bold rounded shadow-2xs border border-black/10"
                                                                                            style={{
                                                                                                backgroundColor:
                                                                                                    st.color,
                                                                                                color: st.textColor
                                                                                            }}
                                                                                        >
                                                                                            {st.name}
                                                                                        </span>
                                                                                    )
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Drop Off Column */}
                                                    <div className="p-3.5 bg-slate-50/50 border-t md:border-t-0 border-slate-100">
                                                        <div className="text-xs font-bold text-orange-700 mb-2.5 border-b border-slate-200/70 pb-1.5 flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-orange-100 text-orange-800 border border-orange-200">
                                                                    {roundIdx}R
                                                                </span>
                                                                <span>하차 (Drop-Off)</span>
                                                            </div>
                                                            <span className="text-orange-700 font-semibold bg-orange-50 px-2 py-0.5 rounded">
                                                                {label.dropOff}~
                                                            </span>
                                                        </div>
                                                        {groupedDropoffs.length === 0 ? (
                                                            <div className="text-xs text-slate-400 italic py-1">
                                                                하차 일정 없음
                                                            </div>
                                                        ) : (
                                                            <div className="space-y-2.5">
                                                                {groupedDropoffs.map((group) => (
                                                                    <div
                                                                        key={group.key}
                                                                        className="flex gap-2.5 items-start text-sm"
                                                                    >
                                                                        <div className="w-11 font-bold text-slate-800 shrink-0">
                                                                            {group.time}
                                                                        </div>
                                                                        <div className="flex-1 min-w-0">
                                                                            <div className="font-medium text-slate-900 break-words leading-snug">
                                                                                {group.locationName}
                                                                            </div>
                                                                            <div className="flex flex-wrap gap-1 mt-1">
                                                                                {group.students.map(
                                                                                    (st, sIdx) => (
                                                                                        <span
                                                                                            key={sIdx}
                                                                                            title={
                                                                                                st.instructorName
                                                                                                    ? `${st.name} (${st.instructorName} 강사)`
                                                                                                    : st.name
                                                                                            }
                                                                                            className="px-1.5 py-0.5 text-[11px] font-bold rounded shadow-2xs border border-black/10"
                                                                                            style={{
                                                                                                backgroundColor:
                                                                                                    st.color,
                                                                                                color: st.textColor
                                                                                            }}
                                                                                        >
                                                                                            {st.name}
                                                                                        </span>
                                                                                    )
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
