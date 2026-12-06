import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

/**
 * POST /api/users/me/password
 * 로그인한 본인(강사, 관리자, 대표원장 등)이 현재 비밀번호 확인 후 본인의 비밀번호를 직접 변경하는 전용 API
 */
export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
        }

        const body = await req.json();
        const currentPassword = String(body.currentPassword || "");
        const newPassword = String(body.newPassword || "");

        if (!currentPassword || !newPassword) {
            return NextResponse.json(
                { error: "현재 비밀번호와 새 비밀번호를 모두 입력해주세요." },
                { status: 400 }
            );
        }

        if (newPassword.length < 6) {
            return NextResponse.json(
                { error: "새 비밀번호는 최소 6자 이상으로 설정해주세요." },
                { status: 400 }
            );
        }

        if (currentPassword === newPassword) {
            return NextResponse.json(
                { error: "새 비밀번호는 현재 사용 중인 비밀번호와 다르게 입력해주세요." },
                { status: 400 }
            );
        }

        const user = session.user.id
            ? await prisma.user.findUnique({
                  where: { id: session.user.id },
                  select: { id: true, password: true }
              })
            : await prisma.user.findFirst({
                  where: {
                      email: {
                          equals: session.user.email.trim(),
                          mode: "insensitive"
                      }
                  },
                  select: { id: true, password: true }
              });

        if (!user) {
            return NextResponse.json({ error: "계정 정보를 찾을 수 없습니다." }, { status: 404 });
        }

        const isCurrentValid = await bcrypt.compare(currentPassword, user.password);
        if (!isCurrentValid) {
            return NextResponse.json(
                { error: "현재 비밀번호가 일치하지 않습니다. 다시 확인해주세요." },
                { status: 400 }
            );
        }

        const hashedNewPassword = await bcrypt.hash(newPassword, 10);

        await prisma.user.update({
            where: { id: user.id },
            data: { password: hashedNewPassword }
        });

        return NextResponse.json({
            message: "비밀번호가 성공적으로 변경되었습니다."
        });
    } catch (error) {
        console.error("Change Self Password Error:", error);
        return NextResponse.json(
            { error: "비밀번호 변경 처리 중 오류가 발생했습니다." },
            { status: 500 }
        );
    }
}
