import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { v4 as uuidv4 } from "uuid";

const EXT_TO_MIME: Record<string, string> = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xls": "application/vnd.ms-excel",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".doc": "application/msword",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".ppt": "application/vnd.ms-powerpoint",
    ".txt": "text/plain",
    ".zip": "application/zip"
};

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);

        if (
            !session ||
            (session.user.role !== "OWNER" &&
                session.user.role !== "ADMIN" &&
                session.user.role !== "INSTRUCTOR")
        ) {
            return NextResponse.json({ error: "업로드 권한이 없습니다." }, { status: 403 });
        }

        const formData = await req.formData();
        const files = formData.getAll("files") as File[];
        const requestedFolder = String(formData.get("folder") || "notices").trim().toLowerCase();
        const ALLOWED_FOLDERS = new Set(["notices", "courses"]);
        const targetFolder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : "notices";

        if (!files || files.length === 0) {
            return NextResponse.json({ error: "파일이 없습니다." }, { status: 400 });
        }

        if (files.length > 2) {
            return NextResponse.json(
                { error: "파일은 최대 2개까지만 업로드 가능합니다." },
                { status: 400 }
            );
        }

        const uploadDir = path.join(process.cwd(), "public", "uploads", targetFolder);
        const uploadedFiles: { name: string; url: string }[] = [];

        const ALLOWED_EXTENSIONS = new Set(Object.keys(EXT_TO_MIME));
        const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB

        for (const file of files) {
            if (file.size > MAX_FILE_SIZE) {
                return NextResponse.json(
                    { error: `파일 크기는 15MB 이하만 가능합니다. (${file.name})` },
                    { status: 400 }
                );
            }

            const ext = path.extname(file.name).toLowerCase();
            if (!ALLOWED_EXTENSIONS.has(ext)) {
                return NextResponse.json(
                    {
                        error: `허용되지 않은 파일 형식입니다. (pdf, 이미지, 문서, 압축파일만 가능합니다: ${file.name})`
                    },
                    { status: 400 }
                );
            }

            const bytes = await file.arrayBuffer();
            const buffer = Buffer.from(bytes);

            const safeBaseName = path
                .basename(file.name, ext)
                .replace(/[^a-zA-Z0-9가-힣._-]/g, "_");
            const uniqueFilename = `${uuidv4()}-${safeBaseName}${ext}`;
            const filePath = path.join(uploadDir, uniqueFilename);

            try {
                // 로컬/전용 서버 환경: public/uploads/<targetFolder> 에 직접 저장
                await mkdir(uploadDir, { recursive: true });
                await writeFile(filePath, buffer);
                uploadedFiles.push({
                    name: file.name,
                    url: `/uploads/${targetFolder}/${uniqueFilename}`
                });
            } catch {
                // Vercel 서버리스 등 읽기 전용 파일시스템(EROFS) 환경 폴백: DB 안전 저장용 Data URL 반환
                const mimeType = file.type || EXT_TO_MIME[ext] || "application/octet-stream";
                const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;
                uploadedFiles.push({
                    name: file.name,
                    url: dataUrl
                });
            }
        }

        return NextResponse.json({ files: uploadedFiles }, { status: 201 });
    } catch (error) {
        console.error("POST Upload Error:", error);
        return NextResponse.json({ error: "파일 업로드를 실패했습니다." }, { status: 500 });
    }
}
