import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { checkServerMenuEditAccess } from "@/lib/menuConfigServer";
import {
    parseShuttleWorkbookBuffer,
    StudentInstructorRef
} from "@/lib/shuttleExcelParser";

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        const canEdit = await checkServerMenuEditAccess("shuttles", session?.user?.role);
        if (!session || !canEdit) {
            return NextResponse.json(
                { error: "차량 시간표 업로드·편집 권한이 없습니다. (보기 전용)" },
                { status: 403 }
            );
        }

        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        const replaceMode = String(formData.get("replaceMode") || "auto"); // "all" | "uploaded_only" | "auto"

        if (!file) {
            return NextResponse.json({ error: "업로드할 엑셀 파일을 선택해주세요." }, { status: 400 });
        }

        const buffer = await file.arrayBuffer();

        // 강사 및 재원생 담당 강사 색상 참조 정보 로드
        const [instructors, students] = await Promise.all([
            prisma.user.findMany({
                where: { role: "INSTRUCTOR" },
                select: { id: true, name: true, color: true }
            }),
            prisma.student.findMany({
                select: {
                    name: true,
                    enrollments: {
                        where: { status: "ACTIVE" },
                        select: {
                            instructorId: true,
                            instructor: { select: { color: true } }
                        },
                        orderBy: { createdAt: "desc" }
                    }
                }
            })
        ]);

        const studentRefs: StudentInstructorRef[] = students.flatMap((s) =>
            s.enrollments.map((enr) => ({
                name: s.name,
                instructorId: enr.instructorId || null,
                instructorColor: enr.instructor?.color || null
            }))
        );

        const parsed = parseShuttleWorkbookBuffer(buffer, instructors, studentRefs);

        if (!parsed.records || parsed.records.length === 0) {
            return NextResponse.json(
                {
                    error:
                        "엑셀 파일에서 차량 시간표(Pick-Up / Drop_off 또는 표준 양식) 데이터를 찾지 못했습니다. 차량명(1호/3호/5호)과 승·하차 시간이 포함된 파일인지 확인해주세요."
                },
                { status: 400 }
            );
        }

        const uniqueDays = new Set(parsed.dayVehiclePairs.map((p) => p.dayOfWeek));
        const shouldWipeAll =
            replaceMode === "all" || (replaceMode === "auto" && uniqueDays.size >= 5);

        await prisma.$transaction(async (tx) => {
            if (shouldWipeAll) {
                await tx.shuttleSchedule.deleteMany();
            } else {
                // 업로드된 파일에 포함된 (요일, 차량) 조합만 선택적으로 교체하여 나머지 요일 보존
                for (const pair of parsed.dayVehiclePairs) {
                    await tx.shuttleSchedule.deleteMany({
                        where: {
                            dayOfWeek: pair.dayOfWeek,
                            vehicleName: pair.vehicleName
                        }
                    });
                }
            }

            await tx.shuttleSchedule.createMany({
                data: parsed.records.map((r) => ({
                    vehicleName: r.vehicleName,
                    dayOfWeek: r.dayOfWeek,
                    roundIndex: r.roundIndex,
                    runType: r.runType,
                    time: r.time,
                    locationName: r.locationName,
                    students: r.students,
                    instructorId: r.instructorId,
                    color: r.color
                }))
            });
        });

        const sheetSummary = parsed.analyzedSheets.join(", ");
        return NextResponse.json({
            message: `엑셀 분석 완료 (${sheetSummary}): 총 ${parsed.records.length}건의 차량 운행 일정이 시간표 양식에 맞춰 자동 반영되었습니다.`,
            totalCount: parsed.records.length,
            format: parsed.format,
            analyzedSheets: parsed.analyzedSheets,
            dayVehiclePairs: parsed.dayVehiclePairs
        });
    } catch (error) {
        console.error("Excel Upload parsing error:", error);
        const errorMessage = error instanceof Error ? error.message : String(error);
        return NextResponse.json(
            { error: `차량 시간표 파일 분석 중 오류가 발생했습니다: ${errorMessage}` },
            { status: 500 }
        );
    }
}
