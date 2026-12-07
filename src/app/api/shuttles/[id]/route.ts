import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { checkServerMenuEditAccess } from "@/lib/menuConfigServer";
import { getRoundByTime, normalizeShuttleTime } from "@/lib/shuttleUtils";

export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        const canEdit = await checkServerMenuEditAccess("shuttles", session?.user?.role);
        if (!session || !canEdit) {
            return NextResponse.json(
                { error: "차량 시간표 수정 권한이 없습니다." },
                { status: 403 }
            );
        }

        const { id } = await params;
        const existing = await prisma.shuttleSchedule.findUnique({ where: { id } });
        if (!existing) {
            return NextResponse.json({ error: "해당 일정을 찾을 수 없습니다." }, { status: 404 });
        }

        const body = await req.json();
        const vehicleName =
            body.vehicleName !== undefined ? String(body.vehicleName).trim() : existing.vehicleName;
        const dayOfWeek =
            body.dayOfWeek !== undefined
                ? String(body.dayOfWeek).trim().toUpperCase()
                : existing.dayOfWeek;
        const runType =
            body.runType !== undefined
                ? body.runType === "DROPOFF"
                    ? "DROPOFF"
                    : "PICKUP"
                : existing.runType;
        const normTime =
            body.time !== undefined
                ? normalizeShuttleTime(body.time) || String(body.time).trim()
                : existing.time;
        const locationName =
            body.locationName !== undefined
                ? String(body.locationName).trim()
                : existing.locationName;
        const students =
            body.students !== undefined
                ? String(body.students || "").trim() || null
                : existing.students;
        const instructorId =
            body.instructorId !== undefined ? body.instructorId || null : existing.instructorId;
        const color = body.color !== undefined ? body.color || "#E2E8F0" : existing.color;

        if (!vehicleName || !dayOfWeek || !normTime || !locationName) {
            return NextResponse.json(
                { error: "차량, 요일, 시간, 정류장(장소)은 필수 입력 항목입니다." },
                { status: 400 }
            );
        }

        const roundIndex = getRoundByTime(normTime, runType, dayOfWeek, existing.roundIndex);

        const updated = await prisma.shuttleSchedule.update({
            where: { id },
            data: {
                vehicleName,
                dayOfWeek,
                roundIndex,
                runType,
                time: normTime,
                locationName,
                students,
                instructorId,
                color
            },
            include: {
                instructor: {
                    select: { name: true, color: true }
                }
            }
        });

        return NextResponse.json({
            message: "차량 운행 일정이 수정되었습니다.",
            schedule: updated
        });
    } catch (error) {
        console.error("Shuttle PATCH Error:", error);
        return NextResponse.json(
            { error: "차량 일정 수정 중 오류가 발생했습니다." },
            { status: 500 }
        );
    }
}

export async function DELETE(
    _req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        const canEdit = await checkServerMenuEditAccess("shuttles", session?.user?.role);
        if (!session || !canEdit) {
            return NextResponse.json(
                { error: "차량 시간표 삭제 권한이 없습니다." },
                { status: 403 }
            );
        }

        const { id } = await params;
        await prisma.shuttleSchedule.delete({ where: { id } });

        return NextResponse.json({ message: "차량 운행 일정이 삭제되었습니다." });
    } catch (error) {
        console.error("Shuttle DELETE Error:", error);
        return NextResponse.json(
            { error: "차량 일정 삭제 중 오류가 발생했습니다." },
            { status: 500 }
        );
    }
}
