import * as xlsx from "xlsx";
import {
    getRoundByTime,
    normalizeShuttleStudentKey,
    normalizeShuttleTime
} from "@/lib/shuttleUtils";
import { inferInstructorHintFromExcelColor } from "@/lib/shuttleStudentColor";

export interface ParsedShuttleRecord {
    vehicleName: string;
    dayOfWeek: string; // MON, TUE, WED, THU, FRI, SAT, SUN
    roundIndex: number;
    runType: "PICKUP" | "DROPOFF";
    time: string; // HH:mm
    locationName: string;
    students: string | null;
    instructorId: string | null;
    color: string;
}

export interface InstructorColorRef {
    id: string;
    name: string;
    color: string | null;
}

export interface StudentInstructorRef {
    name: string;
    instructorId: string | null;
    instructorColor: string | null;
}

export interface ShuttleParseResult {
    format: "VISUAL_TIMETABLE" | "FLAT_TEMPLATE";
    records: ParsedShuttleRecord[];
    analyzedSheets: string[];
    skippedSheets: string[];
    dayVehiclePairs: { dayOfWeek: string; vehicleName: string; count: number }[];
}

function normalizeVehicleName(raw: string): string | null {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) return null;
    if (/1\s*호\s*(차|차량)|xe\s*s[ốo]\s*1/i.test(clean)) return "1호 차량";
    if (/3\s*호\s*(차|차량)|xe\s*s[ốo]\s*3/i.test(clean)) return "3호 차량";
    if (/5\s*호\s*(차|차량)|xe\s*s[ốo]\s*5/i.test(clean)) return "5호 차량";
    if (/기타\s*차량/.test(clean)) return "기타 차량";
    return null;
}

function parseDayOfWeek(raw: string): string | null {
    const s = raw.trim();
    if (!s) return null;
    if (/\bMON\b|월요일|(?:^|\s|_)월(?:\s|$|_)/i.test(s)) return "MON";
    if (/\bTUE\b|화요일|(?:^|\s|_)화(?:\s|$|_)/i.test(s)) return "TUE";
    // 엑셀 오타 "수 WEB" 도 WED로 인식
    if (/\bWED\b|\bWEB\b|수요일|(?:^|\s|_)수(?:\s|$|_)/i.test(s)) return "WED";
    if (/\bTHU\b|목요일|(?:^|\s|_)목(?:\s|$|_)/i.test(s)) return "THU";
    if (/\bFRI\b|금요일|(?:^|\s|_)금(?:\s|$|_)/i.test(s)) return "FRI";
    if (/\bSAT\b|토요일|(?:^|\s|_)토(?:\s|$|_)/i.test(s)) return "SAT";
    if (/\bSUN\b|일요일|(?:^|\s|_)일(?:\s|$|_)/i.test(s)) return "SUN";
    return null;
}

function parseHeaderDateScore(rows: string[][], maxRow: number, colStart: number, colEnd: number): number {
    for (let r = 0; r <= Math.min(maxRow, rows.length - 1); r++) {
        const row = rows[r] || [];
        for (let c = colStart; c <= Math.min(colEnd, row.length - 1); c++) {
            const val = String(row[c] || "").trim();
            if (!val) continue;

            // e.g. "2026-12-07" or "2022.03.07"
            const ymd = val.match(/(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
            if (ymd) {
                return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])).getTime();
            }

            // e.g. "7/Dec/2026" or "5 December 2025"
            const parsed = Date.parse(val);
            if (!Number.isNaN(parsed) && parsed > new Date(2015, 0, 1).getTime()) {
                return parsed;
            }
        }
    }
    return 0;
}

function getCellHexColor(ws: xlsx.WorkSheet, r: number, c: number): string | null {
    const addr = xlsx.utils.encode_cell({ r, c });
    const cell = ws[addr] as any;
    const rawRgb: string | undefined = cell?.s?.fgColor?.rgb;
    if (!rawRgb || typeof rawRgb !== "string") return null;
    const clean = rawRgb.trim().replace(/^#/, "");
    const hex6 = clean.length === 8 ? clean.slice(2) : clean.length === 6 ? clean : null;
    if (!hex6) return null;
    const upper = hex6.toUpperCase();
    // 흰색/검정 기본 배경은 무시
    if (upper === "FFFFFF" || upper === "000000") return null;
    return `#${upper}`;
}

function cleanSingleLine(s: unknown): string {
    return String(s ?? "")
        .replace(/[\r\n]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function isMemoNoiseText(text: string): boolean {
    if (!text) return false;
    return (
        /빼주세요|차량\s*취소|결석|휴원/.test(text) ||
        /^\d{1,2}\/\d{1,2}\([월화수목금토일]\)/.test(text)
    );
}

function normalizeStudentKey(name: string): string {
    return name.replace(/\s+/g, "").toLowerCase();
}

/**
 * 서울학원 다중 시트 가로형/단일형 차량 시간표 엑셀 및 표준 양식 엑셀을 모두 자동 분석합니다.
 */
export function parseShuttleWorkbookBuffer(
    buffer: Buffer | ArrayBuffer,
    instructors: InstructorColorRef[] = [],
    studentRefs: StudentInstructorRef[] = []
): ShuttleParseResult {
    const nodeBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const workbook = xlsx.read(nodeBuf, {
        type: "buffer",
        cellStyles: true,
        cellNF: true,
        cellDates: false
    });

    const studentCandidates = new Map<string, StudentInstructorRef[]>();
    for (const st of studentRefs) {
        const fullKey = normalizeShuttleStudentKey(st.name);
        const baseKey = normalizeShuttleStudentKey(st.name.replace(/_.*$/, ""));
        const pushKey = (k: string) => {
            if (!k) return;
            const arr = studentCandidates.get(k) || [];
            if (!arr.some((x) => x.instructorId === st.instructorId)) {
                arr.push(st);
                studentCandidates.set(k, arr);
            }
        };
        pushKey(fullKey);
        if (baseKey !== fullKey) pushKey(baseKey);
    }

    const resolveStudentMeta = (
        studentName: string | null,
        cellColor: string | null
    ): { instructorId: string | null; color: string } => {
        const excelInstHint = inferInstructorHintFromExcelColor(cellColor, instructors);

        if (studentName) {
            const firstStudent = studentName.split(",")[0]?.trim() || "";
            const normKey = normalizeShuttleStudentKey(firstStudent);
            const strippedKey = normalizeShuttleStudentKey(firstStudent.replace(/\s*\d+$/, ""));
            const cands =
                studentCandidates.get(normKey) ||
                studentCandidates.get(strippedKey) ||
                [];

            if (cands.length === 1 && cands[0].instructorColor) {
                // 소속 강사가 명확한 재원생: 강사의 시간표 색상(User.color)을 최우선 적용!
                return {
                    instructorId: cands[0].instructorId,
                    color: cands[0].instructorColor
                };
            }

            if (cands.length > 1) {
                // 복수 과목 수강생(예: 영어 + 수학): 엑셀 셀 색상 힌트와 일치하는 담당 강사 우선 선택
                if (excelInstHint) {
                    const matchedCand = cands.find((c) => c.instructorId === excelInstHint.id);
                    if (matchedCand && matchedCand.instructorColor) {
                        return {
                            instructorId: matchedCand.instructorId,
                            color: matchedCand.instructorColor
                        };
                    }
                }
                if (cands[0].instructorColor) {
                    return {
                        instructorId: cands[0].instructorId,
                        color: cands[0].instructorColor
                    };
                }
            }
        }

        // 미등록 학생이어도 엑셀 셀 배경색이 특정 강사 색상 키(#FFD966 -> 강용구 등)에 해당하면 해당 강사의 시간표 색상으로 통일
        if (excelInstHint) {
            return {
                instructorId: excelInstHint.id,
                color: excelInstHint.color
            };
        }

        return {
            instructorId: null,
            color: cellColor || "#E2E8F0"
        };
    };

    // 1. 먼저 표준 테이블 양식("요일", "차량명", "구분", "시간", "장소") 시트가 있는지 확인
    for (const sheetName of workbook.SheetNames) {
        const ws = workbook.Sheets[sheetName];
        if (!ws) continue;
        const flatRows: Record<string, unknown>[] = xlsx.utils.sheet_to_json(ws, {
            defval: "",
            raw: false,
            dateNF: "HH:mm"
        });
        if (flatRows.length > 0) {
            const first = flatRows[0];
            if (
                "요일" in first &&
                "차량명" in first &&
                "구분" in first &&
                "시간" in first &&
                "장소" in first
            ) {
                const records: ParsedShuttleRecord[] = [];
                flatRows.forEach((row) => {
                    const dayRaw = cleanSingleLine(row["요일"]);
                    const day =
                        parseDayOfWeek(dayRaw) || dayRaw.toUpperCase();
                    const vehRaw = cleanSingleLine(row["차량명"]);
                    const vehicleName = normalizeVehicleName(vehRaw) || vehRaw;
                    const runRaw = cleanSingleLine(row["구분"]).toUpperCase();
                    const runType: "PICKUP" | "DROPOFF" =
                        runRaw.includes("PICK") || runRaw.includes("승차") || runRaw.includes("등원")
                            ? "PICKUP"
                            : "DROPOFF";
                    const normTime =
                        normalizeShuttleTime(row["시간"]) || cleanSingleLine(row["시간"]);
                    const locationName = cleanSingleLine(row["장소"]);
                    const students = cleanSingleLine(row["학생명"]) || null;
                    if (!day || !vehicleName || !normTime || !locationName) return;

                    const inputInstructor = cleanSingleLine(row["강사명"] || row["강사ID"]);
                    let insId: string | null = null;
                    let insColor: string | null = cleanSingleLine(row["색상"]) || null;

                    if (inputInstructor) {
                        const inst = instructors.find(
                            (i) => i.name === inputInstructor || i.id === inputInstructor
                        );
                        if (inst) {
                            insId = inst.id;
                            if (!insColor && inst.color) insColor = inst.color;
                        }
                    }

                    const fallbackMeta = resolveStudentMeta(students, insColor);
                    const explicitRound = parseInt(String(row["회차"] || ""), 10);
                    const roundIndex =
                        explicitRound >= 1 && explicitRound <= 4
                            ? explicitRound
                            : getRoundByTime(normTime, runType, day);

                    records.push({
                        dayOfWeek: day,
                        vehicleName,
                        roundIndex,
                        runType,
                        time: normTime,
                        locationName,
                        students,
                        instructorId: insId || fallbackMeta.instructorId,
                        color: insColor || fallbackMeta.color
                    });
                });

                const pairCounts = new Map<string, number>();
                for (const rec of records) {
                    const k = `${rec.dayOfWeek}|${rec.vehicleName}`;
                    pairCounts.set(k, (pairCounts.get(k) || 0) + 1);
                }

                return {
                    format: "FLAT_TEMPLATE",
                    records,
                    analyzedSheets: [sheetName],
                    skippedSheets: workbook.SheetNames.filter((n) => n !== sheetName),
                    dayVehiclePairs: Array.from(pairCounts.entries()).map(([k, count]) => {
                        const [dayOfWeek, vehicleName] = k.split("|");
                        return { dayOfWeek, vehicleName, count };
                    })
                };
            }
        }
    }

    // 2. 서울학원 시각적 차량 시간표 시트 자동 분석 (3대 가로 병렬 시트 & 단일 호차 시트 모두 지원)
    interface CandidateBlockResult {
        dayOfWeek: string;
        vehicleName: string;
        sheetName: string;
        sheetIndex: number;
        isMultiVehicleSheet: boolean;
        dateScore: number;
        records: ParsedShuttleRecord[];
    }

    const bestBlockByDayVehicle = new Map<string, CandidateBlockResult>();
    const analyzedSheetsSet = new Set<string>();
    const skippedSheets: string[] = [];

    workbook.SheetNames.forEach((sheetName, sheetIndex) => {
        const ws = workbook.Sheets[sheetName];
        if (!ws) {
            skippedSheets.push(sheetName);
            return;
        }

        const fmtRows: string[][] = xlsx.utils.sheet_to_json(ws, {
            header: 1,
            defval: "",
            raw: false,
            dateNF: "HH:mm"
        });
        const rawRows: unknown[][] = xlsx.utils.sheet_to_json(ws, {
            header: 1,
            defval: "",
            raw: true
        });

        if (fmtRows.length < 4) {
            skippedSheets.push(sheetName);
            return;
        }

        const sheetDayHint = parseDayOfWeek(sheetName);

        // 상단 12행 이내에서 차량 헤더("1호 차량", "3호차", "5호 차량..." 등)와 Pick-Up/Drop_off 헤더 탐색
        let hasPickDropHeader = false;
        let pickDropHeaderRow = -1;
        for (let r = 0; r < Math.min(12, fmtRows.length); r++) {
            const joined = (fmtRows[r] || []).join(" ");
            if (/pick[\s\-_]*up/i.test(joined) || /drop[\s\-_]*off/i.test(joined)) {
                hasPickDropHeader = true;
                pickDropHeaderRow = r;
                break;
            }
        }

        if (!hasPickDropHeader) {
            skippedSheets.push(sheetName);
            return;
        }

        // 차량 헤더 위치 탐색
        const vehicleHeaders: { row: number; col: number; vehicleName: string }[] = [];
        for (let r = 0; r <= pickDropHeaderRow; r++) {
            const row = fmtRows[r] || [];
            for (let c = 0; c < row.length; c++) {
                const vName = normalizeVehicleName(String(row[c] || ""));
                if (vName) {
                    // 근접 중복 열(병합 셀 등) 방지
                    if (!vehicleHeaders.some((vh) => Math.abs(vh.col - c) <= 3)) {
                        vehicleHeaders.push({ row: r, col: c, vehicleName: vName });
                    }
                }
            }
        }

        if (vehicleHeaders.length === 0) {
            const fromSheetVehicle = normalizeVehicleName(sheetName);
            if (fromSheetVehicle) {
                vehicleHeaders.push({ row: 0, col: 0, vehicleName: fromSheetVehicle });
            } else {
                skippedSheets.push(sheetName);
                return;
            }
        }

        vehicleHeaders.sort((a, b) => a.col - b.col);
        const maxColOnSheet = Math.max(...fmtRows.map((r) => r.length), 12);
        const isMultiVehicleSheet = vehicleHeaders.length >= 2;
        let sheetProducedRecords = false;

        for (let idx = 0; idx < vehicleHeaders.length; idx++) {
            const vh = vehicleHeaders[idx];
            const prevVh = idx > 0 ? vehicleHeaders[idx - 1] : null;
            const nextVh = idx + 1 < vehicleHeaders.length ? vehicleHeaders[idx + 1] : null;

            const blockStart =
                idx === 0 ? 0 : Math.max((prevVh?.col ?? 0) + 6, vh.col - 2);
            const blockEnd = nextVh
                ? Math.max(vh.col + 6, nextVh.col - 2) - 1
                : maxColOnSheet - 1;

            // 해당 블록의 요일 탐색
            let blockDay: string | null = null;
            for (let r = 0; r <= pickDropHeaderRow; r++) {
                const row = fmtRows[r] || [];
                for (let c = blockStart; c <= Math.min(blockEnd, row.length - 1); c++) {
                    const d = parseDayOfWeek(String(row[c] || ""));
                    if (d) {
                        blockDay = d;
                        break;
                    }
                }
                if (blockDay) break;
            }
            if (!blockDay) blockDay = sheetDayHint;
            if (!blockDay) continue;

            const dateScore = parseHeaderDateScore(
                fmtRows,
                pickDropHeaderRow,
                blockStart,
                blockEnd
            );

            // 블록 내 데이터 시작 행 (pickDropHeaderRow + 1) 이후에서 시간(HH:mm) 컬럼 2개(등원/하원) 탐지
            const dataStartRow = pickDropHeaderRow + 1;
            const timeCountByCol = new Map<number, number>();

            for (let r = dataStartRow; r < fmtRows.length; r++) {
                const fRow = fmtRows[r] || [];
                const rRow = rawRows[r] || [];
                for (let c = blockStart; c <= blockEnd; c++) {
                    const t =
                        normalizeShuttleTime(fRow[c]) || normalizeShuttleTime(rRow[c]);
                    if (t) {
                        timeCountByCol.set(c, (timeCountByCol.get(c) || 0) + 1);
                    }
                }
            }

            const timeCols = Array.from(timeCountByCol.entries())
                .filter(([, cnt]) => cnt >= 1)
                .map(([c]) => c)
                .sort((a, b) => a - b);

            if (timeCols.length === 0) continue;

            // Drop_off 헤더 열 위치 참조 (시간이 한쪽에만 있는 예외 방어)
            let dropHeaderCol = -1;
            const pdRow = fmtRows[pickDropHeaderRow] || [];
            for (let c = blockStart; c <= Math.min(blockEnd, pdRow.length - 1); c++) {
                const cellTxt = String(pdRow[c] || "");
                if (/drop[\s\-_]*off/i.test(cellTxt) && !/pick[\s\-_]*up/i.test(cellTxt)) {
                    dropHeaderCol = c;
                    break;
                }
            }

            let puTimeCol = -1;
            let doTimeCol = -1;

            if (timeCols.length >= 2) {
                puTimeCol = timeCols[0];
                // 첫 번째 시간 열과 최소 3칸 이상 떨어진 열을 하원 시간 열로 인식
                const secondCol = timeCols.find((c) => c >= puTimeCol + 3);
                if (secondCol !== undefined) {
                    doTimeCol = secondCol;
                }
            } else if (timeCols.length === 1) {
                const onlyCol = timeCols[0];
                if (dropHeaderCol !== -1 && Math.abs(onlyCol - dropHeaderCol) <= 1) {
                    doTimeCol = onlyCol;
                } else if (onlyCol - blockStart >= 4) {
                    doTimeCol = onlyCol;
                } else {
                    puTimeCol = onlyCol;
                }
            }

            if (doTimeCol === -1 && dropHeaderCol !== -1) {
                doTimeCol = dropHeaderCol;
            }

            // 특정 구간(Pick-Up 반쪽 또는 Drop-Off 반쪽)에서 장소 열과 학생 열 자동 판별
            const detectLocAndStuCols = (
                tCol: number,
                maxC: number
            ): { locCol: number; stuCol: number } => {
                const nonEmptyCounts: { col: number; count: number }[] = [];
                for (let c = tCol + 1; c <= maxC; c++) {
                    let cnt = 0;
                    for (let r = dataStartRow; r < fmtRows.length; r++) {
                        if (cleanSingleLine(fmtRows[r]?.[c])) cnt++;
                    }
                    if (cnt > 0) nonEmptyCounts.push({ col: c, count: cnt });
                }
                if (nonEmptyCounts.length >= 2) {
                    return {
                        locCol: nonEmptyCounts[0].col,
                        stuCol: nonEmptyCounts[1].col
                    };
                }
                if (nonEmptyCounts.length === 1) {
                    return {
                        locCol: nonEmptyCounts[0].col,
                        stuCol: nonEmptyCounts[0].col + 1
                    };
                }
                return { locCol: tCol + 1, stuCol: tCol + 2 };
            };

            const puMaxCol = doTimeCol !== -1 ? doTimeCol - 1 : blockEnd;
            const puCols =
                puTimeCol !== -1
                    ? { timeCol: puTimeCol, ...detectLocAndStuCols(puTimeCol, puMaxCol) }
                    : null;
            const doCols =
                doTimeCol !== -1
                    ? { timeCol: doTimeCol, ...detectLocAndStuCols(doTimeCol, blockEnd) }
                    : null;

            const blockRecords: ParsedShuttleRecord[] = [];
            const taxiOverrideRows = new Set<number>();

            // 특수 행 선탐지: 좌측에 (하원시간, 정류장, 학생)이 적히고 우측 하원란에 ("택시 이용", "하원")이 적힌 행
            if (puCols && doCols) {
                for (let r = dataStartRow; r < fmtRows.length; r++) {
                    const puT =
                        normalizeShuttleTime(fmtRows[r]?.[puCols.timeCol]) ||
                        normalizeShuttleTime(rawRows[r]?.[puCols.timeCol]);
                    const puL = cleanSingleLine(fmtRows[r]?.[puCols.locCol]);
                    const puS = cleanSingleLine(fmtRows[r]?.[puCols.stuCol]);

                    const doT =
                        normalizeShuttleTime(fmtRows[r]?.[doCols.timeCol]) ||
                        normalizeShuttleTime(rawRows[r]?.[doCols.timeCol]);
                    const doL = cleanSingleLine(fmtRows[r]?.[doCols.locCol]);
                    const doS = cleanSingleLine(fmtRows[r]?.[doCols.stuCol]);

                    if (puT && puL && !doT && /택시/.test(doL) && (!doS || doS === "하원")) {
                        taxiOverrideRows.add(r);
                        const cellColor =
                            getCellHexColor(ws, r, puCols.stuCol) ||
                            getCellHexColor(ws, r, doCols.locCol) ||
                            "#FBE5D6";
                        const meta = resolveStudentMeta(puS || null, cellColor);
                        blockRecords.push({
                            vehicleName: vh.vehicleName,
                            dayOfWeek: blockDay,
                            roundIndex: getRoundByTime(puT, "DROPOFF", blockDay),
                            runType: "DROPOFF",
                            time: puT,
                            locationName: `${puL} (${doL})`,
                            students: puS || null,
                            instructorId: meta.instructorId,
                            color: meta.color
                        });
                    }
                }
            }

            const parseHalfSide = (
                runType: "PICKUP" | "DROPOFF",
                cols: { timeCol: number; locCol: number; stuCol: number }
            ) => {
                let currentTime = "";
                let currentLoc = "";
                let consecutiveBlankRows = 0;

                // 연속된 동일 (시간, 정류장, 색상) 학생들을 묶기 위한 버퍼
                type RawEntry = {
                    time: string;
                    locationName: string;
                    student: string | null;
                    color: string;
                    instructorId: string | null;
                };
                const rawEntries: RawEntry[] = [];
                // 시간이 있고 장소가 있는데 학생이 아직 없는 정류장 추적
                let pendingEmptyStop: { time: string; locationName: string } | null = null;

                const flushPendingEmptyStop = () => {
                    if (pendingEmptyStop) {
                        rawEntries.push({
                            time: pendingEmptyStop.time,
                            locationName: pendingEmptyStop.locationName,
                            student: null,
                            color: "#E2E8F0",
                            instructorId: null
                        });
                        pendingEmptyStop = null;
                    }
                };

                for (let r = dataStartRow; r < fmtRows.length; r++) {
                    if (taxiOverrideRows.has(r)) {
                        consecutiveBlankRows = 0;
                        continue;
                    }

                    const tVal =
                        normalizeShuttleTime(fmtRows[r]?.[cols.timeCol]) ||
                        normalizeShuttleTime(rawRows[r]?.[cols.timeCol]);
                    const lVal = cleanSingleLine(fmtRows[r]?.[cols.locCol]);
                    const sVal = cleanSingleLine(fmtRows[r]?.[cols.stuCol]);

                    if (!tVal && !lVal && !sVal) {
                        consecutiveBlankRows++;
                        continue;
                    }

                    // 하단 공란 이후 나오는 메모(예: "3/2(월).3/6(금)", "정하랑 차량 빼주세요") 무시
                    if (!tVal && consecutiveBlankRows >= 3) {
                        continue;
                    }
                    if (!tVal && (isMemoNoiseText(lVal) || isMemoNoiseText(sVal))) {
                        continue;
                    }

                    consecutiveBlankRows = 0;

                    if (tVal) {
                        flushPendingEmptyStop();
                        currentTime = tVal;
                        if (lVal) {
                            currentLoc = lVal;
                        }
                    } else if (lVal) {
                        flushPendingEmptyStop();
                        currentLoc = lVal;
                    }

                    if (!currentTime || !currentLoc) {
                        continue;
                    }

                    if (sVal) {
                        pendingEmptyStop = null;
                        const cellColor = getCellHexColor(ws, r, cols.stuCol);
                        const meta = resolveStudentMeta(sVal, cellColor);
                        rawEntries.push({
                            time: currentTime,
                            locationName: currentLoc,
                            student: sVal,
                            color: meta.color,
                            instructorId: meta.instructorId
                        });
                    } else if (tVal || lVal) {
                        pendingEmptyStop = {
                            time: currentTime,
                            locationName: currentLoc
                        };
                    }
                }

                flushPendingEmptyStop();

                // 동일 (time, locationName, color) 연속 항목 병합 -> 깔끔한 DB 레코드 생성
                for (const entry of rawEntries) {
                    const last =
                        blockRecords.length > 0
                            ? blockRecords[blockRecords.length - 1]
                            : null;
                    if (
                        last &&
                        last.runType === runType &&
                        last.time === entry.time &&
                        last.locationName === entry.locationName &&
                        last.color === entry.color &&
                        last.students &&
                        entry.student
                    ) {
                        last.students = `${last.students}, ${entry.student}`;
                    } else {
                        blockRecords.push({
                            vehicleName: vh.vehicleName,
                            dayOfWeek: blockDay!,
                            roundIndex: getRoundByTime(entry.time, runType, blockDay),
                            runType,
                            time: entry.time,
                            locationName: entry.locationName,
                            students: entry.student,
                            instructorId: entry.instructorId,
                            color: entry.color
                        });
                    }
                }
            };

            if (puCols) parseHalfSide("PICKUP", puCols);
            if (doCols) parseHalfSide("DROPOFF", doCols);

            if (blockRecords.length === 0) continue;

            sheetProducedRecords = true;
            const key = `${blockDay}|${vh.vehicleName}`;
            const prevBest = bestBlockByDayVehicle.get(key);

            // 최신 날짜 시트 > 3대 통합 요일 시트 > 뒤쪽 시트 순서로 우선 채택
            const isBetter =
                !prevBest ||
                dateScore > prevBest.dateScore ||
                (dateScore === prevBest.dateScore &&
                    isMultiVehicleSheet &&
                    !prevBest.isMultiVehicleSheet) ||
                (dateScore === prevBest.dateScore &&
                    isMultiVehicleSheet === prevBest.isMultiVehicleSheet &&
                    sheetIndex >= prevBest.sheetIndex);

            if (isBetter) {
                bestBlockByDayVehicle.set(key, {
                    dayOfWeek: blockDay,
                    vehicleName: vh.vehicleName,
                    sheetName,
                    sheetIndex,
                    isMultiVehicleSheet,
                    dateScore,
                    records: blockRecords
                });
            }
        }

        if (sheetProducedRecords) {
            analyzedSheetsSet.add(sheetName);
        } else {
            skippedSheets.push(sheetName);
        }
    });

    const finalRecords: ParsedShuttleRecord[] = [];
    const usedSheetsSet = new Set<string>();
    const dayVehiclePairs: { dayOfWeek: string; vehicleName: string; count: number }[] = [];

    for (const block of bestBlockByDayVehicle.values()) {
        usedSheetsSet.add(block.sheetName);
        finalRecords.push(...block.records);
        dayVehiclePairs.push({
            dayOfWeek: block.dayOfWeek,
            vehicleName: block.vehicleName,
            count: block.records.length
        });
    }

    return {
        format: "VISUAL_TIMETABLE",
        records: finalRecords,
        analyzedSheets: Array.from(usedSheetsSet),
        skippedSheets: workbook.SheetNames.filter((n) => !usedSheetsSet.has(n)),
        dayVehiclePairs
    };
}
