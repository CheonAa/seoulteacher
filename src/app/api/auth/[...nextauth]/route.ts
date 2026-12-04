import NextAuth, { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

const providers: any[] = [
    CredentialsProvider({
        name: "Credentials",
        credentials: {
            email: { label: "이메일", type: "email", placeholder: "admin@example.com" },
            password: { label: "비밀번호", type: "password" },
        },
        async authorize(credentials) {
            if (!credentials?.email || !credentials?.password) {
                throw new Error("Missing email or password");
            }

            const user = await prisma.user.findUnique({
                where: { email: credentials.email.trim().toLowerCase() },
            });

            if (!user) {
                throw new Error("Invalid credentials");
            }

            const isPasswordValid = await bcrypt.compare(credentials.password, user.password);

            if (!isPasswordValid) {
                throw new Error("Invalid credentials");
            }

            return {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            };
        },
    }),
];

// 구글 OAuth 환경변수가 설정되어 있을 경우 프로바이더 활성화
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.push(
        GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        })
    );
}

export const authOptions: NextAuthOptions = {
    providers,
    session: {
        strategy: "jwt",
    },
    callbacks: {
        async signIn({ user, account }) {
            // 구글 소셜 로그인 보안: 사전에 학원 시스템에 등록된 이메일만 접근 허용
            if (account?.provider === "google") {
                if (!user.email) return false;
                const existingUser = await prisma.user.findUnique({
                    where: { email: user.email.trim().toLowerCase() },
                    select: { id: true, role: true }
                });

                // 미등록 외부 계정 로그인 원천 차단 (AccessDenied)
                if (!existingUser) {
                    console.warn(`[Security] Unauthorized Google login attempt from unregistered email: ${user.email}`);
                    return false;
                }
            }
            return true;
        },
        async jwt({ token, user, account }) {
            if (user) {
                // 구글 로그인 또는 일반 로그인 시 DB 최신 권한 조회
                if (account?.provider === "google" && user.email) {
                    const dbUser = await prisma.user.findUnique({
                        where: { email: user.email.trim().toLowerCase() },
                        select: { id: true, role: true, name: true }
                    });
                    if (dbUser) {
                        token.id = dbUser.id;
                        token.role = dbUser.role;
                        token.name = dbUser.name;
                    }
                } else {
                    token.id = user.id;
                    token.role = (user as any).role;
                }
            }
            return token;
        },
        async session({ session, token }) {
            if (session.user) {
                (session.user as any).id = token.id;
                (session.user as any).role = token.role;
            }
            return session;
        },
    },
    pages: {
        signIn: "/login",
        error: "/login", // 오류 발생 시 로그인 페이지로 리다이렉트
    },
    secret: process.env.NEXTAUTH_SECRET || "seoulteacher_fallback_secure_secret_2026_xyz",
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
