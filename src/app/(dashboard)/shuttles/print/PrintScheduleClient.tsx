"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import {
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
    color: string | null;
    instructor: {
        name: string;
        color: string | null;
    } | null;
};

const DAYS_MAP = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const KOR_DAYS: Record<string, string> = {
    MON: "월",
    TUE: "화",
    WED: "수",
    THU: "목",
    FRI: "금",
    SAT: "토",
    SUN: "일"
};

const VEHICLES_ORDER = ["1호 차량", "3호 차량", "5호 차량"];

export default function PrintScheduleClient() {
    const searchParams = useSearchParams();
    const dateQuery = searchParams.get("date");

    const today = new Date();
    const tzOffset = today.getTimezoneOffset() * 60000;
    const localISOTime = new Date(today.getTime() - tzOffset).toISOString().split("T")[0];
    const displayDate = dateQuery || localISOTime;

    const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
    const [loading, setLoading] = useState(true);

    const parseLocalDate = (dateStr: string) => {
        const [y, m, d] = dateStr.split("-").map(Number);
        if (y && m && d) return new Date(y, m - 1, d);
        return new Date(dateStr);
    };

    const dObj = parseLocalDate(displayDate);
    const targetDay = Number.isNaN(dObj.getTime()) ? "TUE" : DAYS_MAP[dObj.getDay()];
    const targetKorDay = KOR_DAYS[targetDay] || "";
    const roundLabels = getRoundLabels(targetDay);

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const formattedDateHeader = Number.isNaN(dObj.getTime())
        ? displayDate
        : `${dObj.getDate()} ${months[dObj.getMonth()]} ${dObj.getFullYear()}`;

    useEffect(() => {
        const fetchAllForDay = async () => {
            setLoading(true);
            try {
                const res = await fetch(`/api/shuttles?dayOfWeek=${targetDay}`);
                if (res.ok) {
                    const data = await res.json();
                    setSchedules(data);
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchAllForDay();
    }, [targetDay]);

    if (loading) {
        return <div className="p-12 text-center text-slate-500">시간표 데이터를 불러오는 중입니다...</div>;
    }

    const groupedData: Record<
        string,
        Record<number, { pickUps: ScheduleItem[]; dropOffs: ScheduleItem[] }>
    > = {};

    VEHICLES_ORDER.forEach((v) => {
        groupedData[v] = {};
        TARGET_ROUNDS.forEach((r) => {
            groupedData[v][r] = { pickUps: [], dropOffs: [] };
        });
    });

    schedules.forEach((item) => {
        const v = item.vehicleName;
        if (!groupedData[v]) {
            groupedData[v] = {
                1: { pickUps: [], dropOffs: [] },
                2: { pickUps: [], dropOffs: [] },
                3: { pickUps: [], dropOffs: [] },
                4: { pickUps: [], dropOffs: [] }
            };
        }

        const r = getRoundByTime(item.time, item.runType, targetDay, item.roundIndex);
        if (item.runType === "PICKUP") {
            groupedData[v][r].pickUps.push(item);
        } else {
            groupedData[v][r].dropOffs.push(item);
        }
    });

    return (
        <div className="bg-white text-black min-h-screen">
            <div className="print:hidden bg-slate-100 p-4 border-b flex justify-between items-center mb-4">
                <div className="text-sm text-slate-600">
                    A4 가로 방향으로 설정하여 인쇄해주세요. <br />
                    <span className="text-xs text-red-500 font-bold">
                        * 브라우저 인쇄 설정에서 &quot;배경 그래픽(Background graphics)&quot;을 반드시 켜주세요.
                    </span>
                </div>
                <button
                    onClick={() => window.print()}
                    className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-md shadow font-bold transition"
                >
                    <Printer className="w-5 h-5" />
                    인쇄하기
                </button>
            </div>

            <div className="mx-auto w-[297mm] min-h-[209mm] bg-white p-[8mm] relative box-border print:w-full print:min-h-0 print:p-0 print:m-0">
                <div className="grid grid-cols-3 gap-x-6 grid-rows-[auto_auto_auto_auto_auto_auto]">
                    {/* Row 1: Vehicle Headers */}
                    {VEHICLES_ORDER.map((vehicle, vIdx) => {
                        const vNum = vehicle.charAt(0);
                        const phoneInfo = VEHICLE_PHONES[vehicle]
                            ? `/ ${VEHICLE_PHONES[vehicle]}`
                            : "";

                        return (
                            <div
                                key={`header-${vehicle}`}
                                className="border-r-[3px] border-yellow-400 last:border-r-0 pr-3 last:pr-0"
                            >
                                <div className="text-center mb-1.5 relative">
                                    {vIdx === 2 && (
                                        <div className="absolute -top-2 right-0 text-[10px] text-gray-500 uppercase">
                                            {formattedDateHeader}
                                        </div>
                                    )}
                                    <h2 className="text-[15px] font-bold text-[#1a5b8e]">
                                        {vNum}호 차량 / Xe số {vNum} {phoneInfo}
                                    </h2>
                                    <h3 className="text-xs font-bold mt-0.5 text-black">
                                        {targetKorDay} <span className="ml-4 uppercase">{targetDay}</span>
                                    </h3>
                                </div>
                            </div>
                        );
                    })}

                    {/* Row 2: Title Bars */}
                    {VEHICLES_ORDER.map((vehicle) => (
                        <div
                            key={`title-${vehicle}`}
                            className="border-r-[3px] border-yellow-400 last:border-r-0 pr-3 last:pr-0"
                        >
                            <div className="flex text-[11px] font-bold text-black text-center mb-1 bg-gray-100 border-y border-black py-0.5">
                                <div className="flex-1 border-r border-black">등원 (Pick-Up)</div>
                                <div className="flex-1">하원 (Drop-Off)</div>
                            </div>
                        </div>
                    ))}

                    {/* Rows 3-6: Rounds */}
                    {TARGET_ROUNDS.map((round, rIdx) => {
                        const isLast = rIdx === TARGET_ROUNDS.length - 1;
                        const label = roundLabels[round];

                        return VEHICLES_ORDER.map((vehicle) => {
                            const rData = groupedData[vehicle]?.[round] || {
                                pickUps: [],
                                dropOffs: []
                            };
                            const groupedPickups = groupShuttleStops(rData.pickUps, "transparent");
                            const groupedDropoffs = groupShuttleStops(rData.dropOffs, "transparent");

                            return (
                                <div
                                    key={`round-${round}-${vehicle}`}
                                    className={`border-r-[3px] border-yellow-400 last:border-r-0 pr-3 last:pr-0 flex border-black ${
                                        !isLast ? "border-b pb-1.5 mb-1" : ""
                                    } pt-1`}
                                >
                                    {/* Pick-Up Side */}
                                    <div className="w-1/2 pr-1 border-r border-black flex flex-col gap-1 relative">
                                        <div className="text-[9.5px] font-bold text-blue-800 mb-0.5 border-b border-dashed border-gray-300 pb-0.5 shrink-0">
                                            {round}R - {label?.pickUp || ""}
                                        </div>
                                        {groupedPickups.map((group) => (
                                            <div key={group.key} className="flex items-start text-[9.5px]">
                                                <div className="w-8 font-bold shrink-0 text-black">
                                                    {group.time}
                                                </div>
                                                <div className="flex-1 font-bold leading-tight pr-1 break-words">
                                                    {group.locationName}
                                                </div>
                                                <div className="w-13 shrink-0 flex flex-col items-end gap-[1px]">
                                                    {group.students.map((st, sIdx) => (
                                                        <span
                                                            key={`pu-stu-${sIdx}`}
                                                            className="px-1 text-[9px] font-bold leading-snug whitespace-nowrap min-w-[34px] text-center"
                                                            style={{
                                                                backgroundColor:
                                                                    st.color !== "transparent"
                                                                        ? st.color
                                                                        : undefined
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
                                    <div className="w-1/2 pl-1.5 flex flex-col gap-1 relative">
                                        <div className="text-[9.5px] font-bold text-red-800 mb-0.5 border-b border-dashed border-gray-300 pb-0.5 shrink-0">
                                            {round}R - {label?.dropOff || ""}
                                        </div>
                                        {groupedDropoffs.map((group) => (
                                            <div key={group.key} className="flex items-start text-[9.5px]">
                                                <div className="w-8 font-bold shrink-0 text-black">
                                                    {group.time}
                                                </div>
                                                <div className="flex-1 font-bold leading-tight pr-1 break-words">
                                                    {group.locationName}
                                                </div>
                                                <div className="w-13 shrink-0 flex flex-col items-end gap-[1px]">
                                                    {group.students.map((st, sIdx) => (
                                                        <span
                                                            key={`do-stu-${sIdx}`}
                                                            className="px-1 text-[9px] font-bold leading-snug whitespace-nowrap min-w-[34px] text-center"
                                                            style={{
                                                                backgroundColor:
                                                                    st.color !== "transparent"
                                                                        ? st.color
                                                                        : undefined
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

            <style jsx global>{`
                @page {
                    size: A4 landscape;
                    margin: 8mm;
                }
                @media print {
                    body {
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                        background: white;
                    }
                }
            `}</style>
        </div>
    );
}
