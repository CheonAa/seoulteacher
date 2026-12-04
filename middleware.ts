import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
    function middleware(req) {
        const role = req.nextauth.token?.role;
        const path = req.nextUrl.pathname;

        // 공지사항 조회 및 상세조회 페이지는 로그인하지 않은 일반 사용자(GUEST)도 접근 가능하게 우회
        const isPublicNotice = path === "/admin/notices" || 
            (/^\/admin\/notices\/[^\/]+$/.test(path) && path !== "/admin/notices/new");

        const isStaff = role === "OWNER" || role === "ADMIN" || role === "INSTRUCTOR";

        // 대표원장 메인 대시보드(/owner 루트)는 OWNER 전용 유지 (관리자는 /admin, 강사는 /instructor 사용)
        if (path === "/owner" && role !== "OWNER") {
            return NextResponse.redirect(new URL(`/${String(role || "").toLowerCase() || "login"}`, req.url));
        }

        // 그 외 /owner 하위(사용자 관리, 전체 급여 정산 등) 및 /admin, /instructor 영역은
        // 대표원장이 좌측 메뉴 권한을 부여한 스태프(OWNER, ADMIN, INSTRUCTOR)가 접근 가능
        if ((path.startsWith("/owner") || path.startsWith("/instructor")) && !isStaff) {
            return NextResponse.redirect(new URL("/unauthorized", req.url));
        }

        if (!isPublicNotice && path.startsWith("/admin") && !isStaff) {
            return NextResponse.redirect(new URL("/unauthorized", req.url));
        }

        // Student 영역 (Owner, Admin도 관리용으로 접근 가능)
        if (path.startsWith("/student") && role !== "STUDENT" && role !== "OWNER" && role !== "ADMIN") {
            return NextResponse.redirect(new URL("/unauthorized", req.url));
        }

        return NextResponse.next();
    },
    {
        callbacks: {
            authorized: ({ token, req }) => {
                const path = req.nextUrl.pathname;
                const isPublicNotice = path === "/admin/notices" || 
                    (/^\/admin\/notices\/[^\/]+$/.test(path) && path !== "/admin/notices/new");
                
                if (isPublicNotice) {
                    return true;
                }
                return !!token;
            },
        },
        pages: {
            signIn: "/login",
        }
    }
);

export const config = {
    matcher: ["/admin/:path*", "/owner/:path*", "/instructor/:path*", "/dashboard/:path*", "/student/:path*"],
};
