import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { SIDEBAR_CONFIG_SETTING_KEY } from "@/lib/menuConfig";
import { INSTRUCTOR_MANUAL_SETTING_KEY } from "@/lib/instructorManual";
import { checkServerMenuEditAccess } from "@/lib/menuConfigServer";

export async function GET() {
    try {
        const settings = await prisma.systemSettings.findMany();

        // Convert array of {key, value} to a dictionary object
        const settingsMap = settings.reduce((acc, current) => {
            acc[current.key] = current.value;
            return acc;
        }, {} as Record<string, string>);

        return NextResponse.json(settingsMap);
    } catch (error) {
        console.error("GET Settings Error:", error);
        return NextResponse.json({ error: "설정을 불러오는데 실패했습니다." }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.role) {
            return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
        }

        const rawBody = await req.json();
        const role = session.user.role;

        // 레거시 { key: "SHUTTLE_MAP_IMAGE", value: "..." } 형태도 호환 처리
        const entries: [string, string][] =
            rawBody &&
            typeof rawBody === "object" &&
            typeof rawBody.key === "string" &&
            rawBody.value !== undefined &&
            Object.keys(rawBody).length === 2
                ? [[rawBody.key, String(rawBody.value)]]
                : Object.entries(rawBody || {}).map(([k, v]) => [k, String(v)]);

        if (entries.length === 0) {
            return NextResponse.json({ error: "저장할 설정 항목이 없습니다." }, { status: 400 });
        }

        // 1. 메뉴·역할별 권한 설정(SIDEBAR_MENU_CONFIG) 및 강사 매뉴얼(INSTRUCTOR_MANUAL_CONFIG) 변경은 무조건 대표원장(OWNER) 전용
        const touchesOwnerOnlyConfig = entries.some(
            ([k]) => k === SIDEBAR_CONFIG_SETTING_KEY || k === INSTRUCTOR_MANUAL_SETTING_KEY
        );
        if (touchesOwnerOnlyConfig && role !== "OWNER") {
            return NextResponse.json(
                { error: "권한 설정 및 매뉴얼 편집은 대표원장만 변경할 수 있습니다." },
                { status: 403 }
            );
        }

        // 2. 차량 노선도 이미지(SHUTTLE_MAP_IMAGE) 단독 변경은 차량 시간표 편집 권한으로 허용
        const isOnlyShuttleMap =
            entries.length === 1 && entries[0][0] === "SHUTTLE_MAP_IMAGE";
        if (isOnlyShuttleMap) {
            const canEditShuttles = await checkServerMenuEditAccess("shuttles", role);
            if (!canEditShuttles) {
                return NextResponse.json(
                    { error: "차량 노선도 변경 권한이 없습니다. (보기 전용)" },
                    { status: 403 }
                );
            }
        } else if (role !== "OWNER") {
            // 그 외 시스템 설정 변경은 시스템 설정(settings) 편집 권한 확인
            const canEditSettings = await checkServerMenuEditAccess("settings", role);
            if (!canEditSettings) {
                return NextResponse.json(
                    { error: "시스템 설정 수정 권한이 없습니다. (보기 전용)" },
                    { status: 403 }
                );
            }
        }

        const updates = entries.map(([key, value]) =>
            prisma.systemSettings.upsert({
                where: { key },
                update: { value },
                create: { key, value }
            })
        );

        await Promise.all(updates);

        return NextResponse.json({ message: "성공적으로 저장되었습니다." });
    } catch (error) {
        console.error("POST Settings Error:", error);
        return NextResponse.json({ error: "설정 저장에 실패했습니다." }, { status: 500 });
    }
}
