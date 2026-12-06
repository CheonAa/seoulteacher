"use client";

import { useState } from "react";
import { KeyRound, X, Eye, EyeOff, CheckCircle2, AlertCircle, Save } from "lucide-react";

interface ChangePasswordModalProps {
    isOpen: boolean;
    onClose: () => void;
    userName?: string | null;
    userEmail?: string | null;
    userRole?: string | null;
}

function getRoleKoreanLabel(role?: string | null): string {
    if (role === "OWNER") return "대표원장";
    if (role === "ADMIN") return "관리자";
    if (role === "INSTRUCTOR") return "강사";
    if (role === "STUDENT") return "학생";
    return role || "";
}

export default function ChangePasswordModal({
    isOpen,
    onClose,
    userName,
    userEmail,
    userRole
}: ChangePasswordModalProps) {
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

    const [showCurrent, setShowCurrent] = useState(false);
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    if (!isOpen) return null;

    const resetAndClose = () => {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setShowCurrent(false);
        setShowNew(false);
        setShowConfirm(false);
        setError(null);
        setSuccess(false);
        onClose();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!currentPassword) {
            setError("현재 비밀번호를 입력해주세요.");
            return;
        }
        if (newPassword.length < 6) {
            setError("새 비밀번호는 최소 6자 이상 입력해주세요.");
            return;
        }
        if (newPassword !== confirmPassword) {
            setError("새 비밀번호와 비밀번호 확인이 일치하지 않습니다.");
            return;
        }
        if (currentPassword === newPassword) {
            setError("새 비밀번호는 현재 비밀번호와 다르게 입력해주세요.");
            return;
        }

        setSaving(true);
        try {
            const res = await fetch("/api/users/me/password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    currentPassword,
                    newPassword
                })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "비밀번호 변경에 실패했습니다.");
            }
            setSuccess(true);
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
        } catch (err: any) {
            setError(err.message || "비밀번호 변경 중 오류가 발생했습니다.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
            <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-md w-full overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
                    <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-blue-600" />
                        <h3 className="text-base font-bold text-slate-900">내 비밀번호 변경</h3>
                    </div>
                    <button
                        type="button"
                        onClick={resetAndClose}
                        className="p-1 text-slate-400 hover:text-slate-600 rounded"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {success ? (
                    <div className="p-6 text-center space-y-4">
                        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                            <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <div>
                            <h4 className="text-base font-bold text-slate-900">
                                비밀번호 변경이 완료되었습니다
                            </h4>
                            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                다음 로그인부터 변경하신 새 비밀번호로 접속하실 수 있습니다.
                            </p>
                        </div>
                        <div className="pt-2">
                            <button
                                type="button"
                                onClick={resetAndClose}
                                className="w-full py-2.5 px-4 rounded-md text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 transition-colors"
                            >
                                확인
                            </button>
                        </div>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit}>
                        <div className="p-5 space-y-4">
                            {/* 계정 요약 */}
                            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between text-xs">
                                <div className="truncate pr-2">
                                    <span className="font-bold text-slate-900 text-sm">
                                        {userName || "사용자"}
                                    </span>
                                    {userEmail && (
                                        <span className="text-slate-500 ml-1.5 font-mono">
                                            ({userEmail})
                                        </span>
                                    )}
                                </div>
                                {userRole && (
                                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold border border-blue-200">
                                        {getRoleKoreanLabel(userRole)}
                                    </span>
                                )}
                            </div>

                            {error && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span>{error}</span>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    현재 비밀번호 <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <input
                                        type={showCurrent ? "text" : "password"}
                                        required
                                        autoComplete="current-password"
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        placeholder="현재 비밀번호 입력"
                                        className="block w-full pr-10 px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() => setShowCurrent((v) => !v)}
                                        className="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-600 flex items-center"
                                    >
                                        {showCurrent ? (
                                            <EyeOff className="w-4 h-4" />
                                        ) : (
                                            <Eye className="w-4 h-4" />
                                        )}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    새 비밀번호 (6자 이상) <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <input
                                        type={showNew ? "text" : "password"}
                                        required
                                        minLength={6}
                                        autoComplete="new-password"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        placeholder="새 비밀번호 입력 (최소 6자)"
                                        className="block w-full pr-10 px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() => setShowNew((v) => !v)}
                                        className="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-600 flex items-center"
                                    >
                                        {showNew ? (
                                            <EyeOff className="w-4 h-4" />
                                        ) : (
                                            <Eye className="w-4 h-4" />
                                        )}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    새 비밀번호 확인 <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <input
                                        type={showConfirm ? "text" : "password"}
                                        required
                                        minLength={6}
                                        autoComplete="new-password"
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        placeholder="새 비밀번호 한 번 더 입력"
                                        className="block w-full pr-10 px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() => setShowConfirm((v) => !v)}
                                        className="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-600 flex items-center"
                                    >
                                        {showConfirm ? (
                                            <EyeOff className="w-4 h-4" />
                                        ) : (
                                            <Eye className="w-4 h-4" />
                                        )}
                                    </button>
                                </div>
                                {confirmPassword.length > 0 && (
                                    <p
                                        className={`mt-1 text-[11px] font-medium ${
                                            newPassword === confirmPassword
                                                ? "text-emerald-600"
                                                : "text-red-600"
                                        }`}
                                    >
                                        {newPassword === confirmPassword
                                            ? "✓ 새 비밀번호가 일치합니다."
                                            : "✕ 새 비밀번호가 일치하지 않습니다."}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={resetAndClose}
                                className="px-3.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 bg-white hover:bg-slate-50"
                            >
                                취소
                            </button>
                            <button
                                type="submit"
                                disabled={saving}
                                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-md text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                            >
                                <Save className="w-3.5 h-3.5" />
                                {saving ? "변경 중..." : "비밀번호 변경"}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
