import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { checkServerMenuEditAccess } from "@/lib/menuConfigServer";
import { getRoundByTime, normalizeShuttleTime } from "@/lib/shuttleUtils";
import { getShuttleColorContext } from "@/lib/shuttleStudentColor";

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const dayOfWeek = searchParams.get("dayOfWeek");
        const vehicleName = searchParams.get("vehicleName");
        const withMeta = searchParams.get("withMeta") === "1";

        const where: Record<string, string> = {};
        if (dayOfWeek) where.dayOfWeek = dayOfWeek;
        if (vehicleName) where.vehicleName = vehicleName;

        const [schedules, colorCtx] = await Promise.all([
            prisma.shuttleSchedule.findMany({
                where,
                include: {
                    instructor: {
                        select: {
                            name: true,
                            color: true
                        }
                    }
                },
                orderBy: [
                    { roundIndex: "asc" },
                    { time: "asc" },
                    { createdAt: "asc" }
                ]
            }),
            withMeta ? getShuttleColorContext() : Promise.resolve(null)
        ]);

        if (withMeta && colorCtx) {
            return NextResponse.json({
                schedules,
                instructors: colorCtx.instructors,
                studentColorMap: colorCtx.studentColorMap
            });
        }

        return NextResponse.json(schedules);
    } catch (error) {
        console.error("Shuttle GET Error:", error);
        return NextResponse.json(
            { error: "차량 시간표 데이터를 불러오는데 실패했습니다." },
            { status: 500 }
        );
    }
}

/**
 * POST /api/shuttles
 * 특정 요일 + 특정 차량의 전체 일정을 일괄 저장 (/admin/shuttles 편집 화면용)
 */
export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        const canEdit = await checkServerMenuEditAccess("shuttles", session?.user?.role);
        if (!session || !canEdit) {
            return NextResponse.json(
                { error: "차량 시간표 편집 권한이 없습니다. (보기 전용)" },
                { status: 403 }
            );
        }

        const body = await req.json();
        const { dayOfWeek, vehicleName, schedules } = body;

        if (!dayOfWeek || !vehicleName || !Array.isArray(schedules)) {
            return NextResponse.json({ error: "잘못된 데이터 형식입니다." }, { status: 400 });
        }

        await prisma.$transaction(async (tx) => {
            await tx.shuttleSchedule.deleteMany({
                where: {
                    dayOfWeek,
                    vehicleName
                }
            });

            if (schedules.length > 0) {
                const createData = schedules.map((s: any) => {
                    const targetDay = s.dayOfWeek || dayOfWeek;
                    const normTime = normalizeShuttleTime(s.time) || String(s.time || "").trim();
                    const rType = s.runType === "DROPOFF" ? "DROPOFF" : "PICKUP";
                    const computedRound = getRoundByTime(
                        normTime,
                        rType,
                        targetDay,
                        Number(s.roundIndex) || 1
                    );

                    return {
                        vehicleName: s.vehicleName || vehicleName,
                        dayOfWeek: targetDay,
                        roundIndex: computedRound,
                        runType: rType,
                        time: normTime,
                        locationName: String(s.locationName || "").trim(),
                        students: s.students ? String(s.students).trim() : null,
                        instructorId: s.instructorId || null,
                        color: s.color || null
                    };
                });

                await tx.shuttleSchedule.createMany({
                    data: createData
                });
            }
        });

        return NextResponse.json({ message: "저장되었습니다." });
    } catch (error) {
        console.error("Shuttle POST Error:", error);
        return NextResponse.json({ error: "저장하는데 실패했습니다." }, { status: 500 });
    }
}

/**
 * PUT /api/shuttles
 * 관리자·대표원장이 단일 운행 정류장 일정을 수동으로 즉시 추가 (/shuttles 화면 수동 입력 모달용)
 */
export async function PUT(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        const canEdit = await checkServerMenuEditAccess("shuttles", session?.user?.role);
        if (!session || !canEdit) {
            return NextResponse.json(
                { error: "차량 시간표 수동 등록 권한이 없습니다." },
                { status: 403 }
            );
        }

        const body = await req.json();
        const vehicleName = String(body.vehicleName || "").trim();
        const dayOfWeek = String(body.dayOfWeek || "").trim().toUpperCase();
        const runType = body.runType === "DROPOFF" ? "DROPOFF" : "PICKUP";
        const normTime = normalizeShuttleTime(body.time) || String(body.time || "").trim();
        const locationName = String(body.locationName || "").trim();
        const students = body.students ? String(body.students).trim() : null;
        let instructorId: string | null = body.instructorId || null;
        let color: string | null = body.color || null;

        if (!vehicleName || !dayOfWeek || !normTime || !locationName) {
            return NextResponse.json(
                { error: "차량, 요일, 시간, 정류장(장소)은 필수 입력 항목입니다." },
                { status: 400 }
            );
        }

        // 강사나 색상이 비어 있고 학생명이 입력된 경우 학생의 담당 강사 색상 자동 연결
        if (!instructorId && students) {
            const firstStudentName = students.split(",")[0]?.trim();
            if (firstStudentName) {
                const st = await prisma.student.findFirst({
                    where: { name: firstStudentName },
                    select: {
                        enrollments: {
                            where: { status: "ACTIVE" },
                            select: {
                                instructorId: true,
                                instructor: { select: { color: true } }
                            },
                            orderBy: { createdAt: "desc" },
                            take: 1
                        }
                    }
                });
                const enr = st?.enrollments?.[0];
                if (enr) {
                    instructorId = enr.instructorId;
                    if (!color || color.toLowerCase() === "#e2e8f0") {
                        color = enr.instructor?.color || color;
                    }
                }
            }
        }

        const roundIndex = getRoundByTime(
            normTime,
            runType,
            dayOfWeek,
            Number(body.roundIndex) || 1
        );

        const created = await prisma.shuttleSchedule.create({
            data: {
                vehicleName,
                dayOfWeek,
                roundIndex,
                runType,
                time: normTime,
                locationName,
                students,
                instructorId,
                color: color || "#E2E8F0"
            },
            include: {
                instructor: {
                    select: { name: true, color: true }
                }
            }
        });

        return NextResponse.json({
            message: "새 차량 운행 일정이 추가되었습니다.",
            schedule: created
        });
    } catch (error) {
        console.error("Shuttle PUT Error:", error);
        return NextResponse.json(
            { error: "수동 일정 추가 중 오류가 발생했습니다." },
            { status: 500 }
        );
    }
}
