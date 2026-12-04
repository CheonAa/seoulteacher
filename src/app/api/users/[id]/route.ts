import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { checkServerMenuEditAccess } from "@/lib/menuConfigServer";
import bcrypt from "bcryptjs";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const session = await getServerSession(authOptions);
        const canEdit = await checkServerMenuEditAccess("users", session?.user?.role);

        if (!session || !canEdit) {
            return NextResponse.json({ error: "사용자 수정 권한이 없습니다. (보기 전용)" }, { status: 403 });
        }

        const { id } = await params;
        const { email, password, name, role, color } = await req.json();

        if (!id) {
            return NextResponse.json({ error: "사용자 ID가 누락되었습니다." }, { status: 400 });
        }

        const existingTarget = await prisma.user.findUnique({
            where: { id },
            select: { role: true }
        });
        if (
            session.user.role !== "OWNER" &&
            (existingTarget?.role === "OWNER" || role === "OWNER")
        ) {
            return NextResponse.json(
                { error: "대표원장 계정의 변경은 대표원장만 가능합니다." },
                { status: 403 }
            );
        }

        // Prepare update data
        const updateData: any = {};
        if (email) updateData.email = email;
        if (name) updateData.name = name;
        if (role) updateData.role = role;
        if (color !== undefined) updateData.color = color;

        // Hash password if provided (for password resets/changes)
        if (password) {
            updateData.password = await bcrypt.hash(password, 10);
        }

        // Update user
        const updatedUser = await prisma.user.update({
            where: { id },
            data: updateData,
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                color: true,
            }
        });

        if (updateData.role === "INSTRUCTOR") {
            const profile = await prisma.instructorProfile.findUnique({ where: { userId: id } });
            if (!profile) {
                await prisma.instructorProfile.create({ data: { userId: id } });
            }
        }

        if (color) {
            await prisma.shuttleSchedule.updateMany({
                where: { instructorId: id },
                data: { color }
            });
        }

        return NextResponse.json({ message: "사용자 정보가 업데이트되었습니다.", user: updatedUser }, { status: 200 });
    } catch (error) {
        console.error("PUT User Error:", error);
        return NextResponse.json({ error: "사용자 정보 업데이트에 실패했습니다." }, { status: 500 });
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const session = await getServerSession(authOptions);
        const canEdit = await checkServerMenuEditAccess("users", session?.user?.role);

        if (!session || !canEdit) {
            return NextResponse.json({ error: "사용자 삭제 권한이 없습니다. (보기 전용)" }, { status: 403 });
        }

        const { id } = await params;

        if (!id) {
            return NextResponse.json({ error: "사용자 ID가 누락되었습니다." }, { status: 400 });
        }

        if (session.user.id === id) {
            return NextResponse.json({ error: "자신의 계정은 삭제할 수 없습니다." }, { status: 400 });
        }

        const targetUser = await prisma.user.findUnique({
            where: { id },
            select: { role: true }
        });
        if (targetUser?.role === "OWNER") {
            return NextResponse.json({ error: "대표원장 계정은 삭제할 수 없습니다." }, { status: 403 });
        }

        const fallbackOwner = await prisma.user.findFirst({
            where: { role: "OWNER" },
            select: { id: true }
        });
        const ownerId = fallbackOwner?.id || session.user.id;

        await prisma.$transaction(async (tx) => {
            // 1. Reassign Enrollments
            await tx.enrollment.updateMany({
                where: { instructorId: id },
                data: { instructorId: ownerId }
            });

            // 2. Reassign ShuttleSchedules
            await tx.shuttleSchedule.updateMany({
                where: { instructorId: id },
                data: { instructorId: ownerId }
            });

            // 3. Reassign Notices
            await tx.notice.updateMany({
                where: { authorId: id },
                data: { authorId: ownerId }
            });

            // 4. Reassign creatorId for Students, Attendances, Users
            await tx.student.updateMany({
                where: { creatorId: id },
                data: { creatorId: ownerId }
            });
            await tx.attendance.updateMany({
                where: { creatorId: id },
                data: { creatorId: ownerId }
            });
            await tx.user.updateMany({
                where: { creatorId: id },
                data: { creatorId: ownerId }
            });

            // Now safe to delete
            await tx.user.delete({
                where: { id },
            });
        });

        return NextResponse.json({ message: "사용자의 데이터가 원장님께 인계된 후 삭제되었습니다." }, { status: 200 });
    } catch (error: any) {
        console.error("DELETE User Error:", error);
        return NextResponse.json({ error: "사용자 삭제에 실패했습니다." }, { status: 500 });
    }
}
